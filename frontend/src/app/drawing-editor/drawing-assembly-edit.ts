// الهدف: تجهيز التجميعات ومعرّفاتها وفحص إضافتها أو تعديلها أو استبدالها أو إزالتها.
// Purpose: Prepare assemblies and validate adding, editing, replacing, or removing them.

import { panelsOf, updatePanels } from './drawing-finish-edit';
import type { Bounds, LayoutGeometry } from '../../drawing-engine/geometry/derive-layout';
import { deriveLayout } from '../../drawing-engine/geometry/derive-layout';
import { deriveOpeningLayout } from '../../drawing-engine/geometry/derive-opening-layout';
import { centimetres } from './drawing-measure-input';
import { TICKS_PER_CM } from '../../drawing-engine/geometry/units';
import type { Assembly, HingedSash, SwingPanel } from '../../drawing-engine/model/assemblies';
import type { DesignV2, Id, Ticks } from '../../drawing-engine/model/design-v2';
import { findSection, sectionElementIds } from '../../drawing-engine/model/section-tree';
import { snapshotKey } from '../../drawing-engine/model/snapshot';
import { setAssembly } from '../../drawing-engine/operations/set-assembly';
import { prepareSlidingAssembly, readSlidingDraft, slidingAssemblyRejection, startSlidingDraft } from './drawing-sliding-edit';
import type { SlidingDraft } from './drawing-sliding-edit';
import { prepareSwingAssembly, readSwingDraft, swingAssemblyRejection } from './drawing-swing-edit';
import type { SwingDraft } from './drawing-swing-edit';

export type OpeningEdge = HingedSash['hingeEdge'];
export type OpeningDirection = HingedSash['swing'];

export type DrawingAssemblyConfiguration =
  | { readonly kind: 'empty' }
  | { readonly kind: 'fixed'; readonly glass?: number }
  | { readonly kind: 'sliding'; readonly draft: SlidingDraft }
  | { readonly kind: 'swing'; readonly draft: SwingDraft }
  | { readonly kind: 'hinged'; readonly hingeEdge: OpeningEdge; readonly swing: OpeningDirection }
  | { readonly kind: 'tilt'; readonly pivotEdge: OpeningEdge; readonly swing: OpeningDirection }
  | { readonly kind: 'tiltTurn'; readonly hingeEdge: OpeningEdge; readonly tiltPivotEdge: OpeningEdge;
    readonly turnSwing: OpeningDirection; readonly tiltSwing: OpeningDirection };

export type DrawingAssemblyPresetConfiguration =
  | Exclude<DrawingAssemblyConfiguration, { kind: 'empty' | 'sliding' | 'swing' }>
  | { readonly kind: 'sliding'; readonly count?: 2 | 3 | 4 }
  | { readonly kind: 'folding' }
  | { readonly kind: 'pair'; readonly fixedLeft: boolean };

export function prepareDrawingAssemblyPreset(
  preset: DrawingAssemblyPresetConfiguration, widthTicks: Ticks,
): DrawingAssemblyConfiguration | undefined {
  if (preset.kind === 'folding') {
    if (widthTicks < 4) return undefined;
    const panels: SwingDraft['panels'] = Array.from({length:4}, (_, i) => ({
      key: 'fold-' + i, kind: 'hinged', hingeEdge: i % 2 ? 'right' : 'left', swing: 'inward',
      length: centimetres(Math.round(widthTicks * (i + 1) / 4) - Math.round(widthTicks * i / 4), true),
    }));
    return { kind:'swing', draft:{ axis:'x', foldSide:'left', panels } };
  }
  if (preset.kind === 'pair') {
    if (widthTicks < 2) return undefined;
    const half = Math.ceil(widthTicks / 2);
    return { kind: 'swing', draft: { axis: 'x', panels: [
      { key: 'first', kind: preset.fixedLeft ? 'fixed' : 'hinged', length: centimetres(half, true), hingeEdge: 'left', swing: 'inward' },
      { key: 'second', kind: 'hinged', length: centimetres(widthTicks - half, true), hingeEdge: 'right', swing: 'inward' },
    ] } };
  }
  if (preset.kind !== 'sliding') return preset;
  const count = preset.count ?? 2;
  if (widthTicks < count) return undefined;
  if (count > 2) {
    const tracks = Array.from({ length: count }, (_, i) => ({ key: 'track-' + i }));
    const panels = tracks.map((track, i) => ({
      key: 'panel-' + i, trackKey: track.key, kind: 'sliding' as const,
      direction: i === 0 ? 'positive' as const : i === count - 1 ? 'negative' as const : 'both' as const,
      start: centimetres(Math.round(widthTicks * i / count), true),
      end: centimetres(Math.round(widthTicks * (i + 1) / count), true),
    }));
    return { kind: 'sliding', draft: { axis: 'x', tracks, panels } };
  }
  const draft = startSlidingDraft(widthTicks);
  return draft.panels.length === 2 ? { kind: 'sliding', draft } : undefined;
}

export function drawingAssemblyThumbnail(preset: DrawingAssemblyPresetConfiguration) {
  const id = 'thumbnail-frame';
  const design: DesignV2 = {
    schemaVersion: 2, unit: 'mm', kind: 'window',
    extent: { widthTicks: 160 * TICKS_PER_CM, heightTicks: 100 * TICKS_PER_CM },
    root: { kind: 'leaf', id, assembly: null }, alignmentGroups: [],
  };
  const geometry = deriveLayout(design);
  const configuration = prepareDrawingAssemblyPreset(preset, design.extent.widthTicks);
  if (!configuration) return undefined;
  const review = reviewDrawingAssembly(design, geometry, id, configuration, 'preset');
  return review.kind === 'ready' ? { geometry, openings: deriveOpeningLayout(review.commit.design.root, geometry) } : undefined;
}

export interface DrawingAssemblyCommit {
  readonly base: DesignV2;
  readonly design: DesignV2;
  readonly intent: 'add' | 'update' | 'replace' | 'remove';
}

type DrawingAssemblyReview =
  | { readonly kind: 'ready'; readonly commit: DrawingAssemblyCommit }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'rejected'; readonly message: string };

const swingNames = { hinged: 'تجميعة مفصلية', tilt: 'تجميعة قلّابة', tiltTurn: 'تجميعة فتح وميل' };

export function drawingAssemblyName(assembly: Assembly | null): string {
  if (!assembly) return 'غير مكوّنة';
  if (assembly.kind === 'fixed') return 'لوح ثابت';
  if (assembly.kind === 'sliding') return 'تجميعة سحّابة';
  if (assembly.foldSide) return 'أكورديون';
  const mechanisms = new Set(assembly.panels.map(({ panel }) => panel.kind).filter(kind => kind !== 'fixed'));
  const [kind] = mechanisms;
  if (mechanisms.size === 1 && kind === 'hinged' && assembly.panels.length > 1) return 'تجميعة مفصلية بعدّة عناصر';
  return mechanisms.size === 1 ? swingNames[kind] : 'تجميعة بأنواع فتح متعددة';
}

export function editableDrawingAssembly(assembly: Assembly | null): DrawingAssemblyConfiguration | undefined {
  if (!assembly) return { kind: 'empty' };
  if (assembly.kind === 'fixed') return { kind: 'fixed' };
  if (assembly.kind === 'sliding') return { kind: 'sliding', draft: readSlidingDraft(assembly) };
  if (assembly.panels.length !== 1) {
    const draft = readSwingDraft(assembly);
    return draft && { kind: 'swing', draft };
  }
  const { id: _id, finish: _finish, ...configuration } = assembly.panels[0].panel;
  return configuration.kind === 'fixed' ? undefined : configuration;
}

export function reviewDrawingAssembly(
  design: DesignV2, geometry: LayoutGeometry, sectionId: Id, configuration: DrawingAssemblyConfiguration,
  mode: 'edit' | 'preset' = 'edit',
): DrawingAssemblyReview {
  const section = findSection(design.root, sectionId)?.section;
  const bounds = geometry.sections.find(item => item.id === sectionId)?.bounds;
  if (section?.kind !== 'leaf' || !bounds) return { kind: 'rejected', message: 'اختار خانة نهائية من الرسم لتكوينها.' };

  const existing = editableDrawingAssembly(section.assembly);
  if (existing && snapshotKey(existing) === snapshotKey(configuration)) return { kind: 'unchanged' };

  const keepAssembly = mode === 'edit' && existing?.kind === configuration.kind;
  const current = section.assembly;
  const allocate = assemblyIdAllocator(design);
  let assembly: Assembly | null = null;
  let explainRejection: ((elementId: Id | undefined) => string) | undefined;
  if (configuration.kind === 'sliding') {
    const candidate = prepareSlidingAssembly(configuration.draft, keepAssembly && current ? current.id : allocate(), allocate);
    if (candidate.kind === 'rejected') return candidate;
    assembly = candidate.assembly;
    explainRejection = elementId => slidingAssemblyRejection(elementId, candidate.panelNumbers);
  } else if (configuration.kind === 'swing') {
    const candidate = prepareSwingAssembly(configuration.draft, keepAssembly && current ? current.id : allocate(), allocate);
    if (candidate.kind === 'rejected') return candidate;
    assembly = candidate.assembly;
    explainRejection = () => swingAssemblyRejection(candidate.assembly, bounds);
  } else if (configuration.kind !== 'empty') {
    assembly = buildSinglePanelAssembly(bounds, configuration, keepAssembly ? current : null, allocate);
  }
  if (keepAssembly && current && assembly) {
    const finishes = new Map(panelsOf(current).flatMap(panel => panel.finish ? [[panel.id, panel.finish] as const] : []));
    assembly = updatePanels(assembly, finishes);
  }
  if (configuration.kind === 'fixed' && configuration.glass && assembly?.kind === 'fixed') {
    const fixed = current?.kind === 'fixed' ? current : assembly;
    assembly = { ...fixed, panel: { ...fixed.panel, finish: { ...fixed.panel.finish, glass: configuration.glass } } };
  }
  if (current && assembly && snapshotKey(current) === snapshotKey(assembly)) return { kind: 'unchanged' };
  const checked = setAssembly(design, { sectionId, assembly });
  if (checked.kind === 'unchanged') return checked;
  if (checked.kind === 'rejected') {
    const message = explainRejection && checked.error.code === 'INVALID_ASSEMBLY'
      ? explainRejection(checked.error.elementId)
      : 'تعذّر اعتماد هالتجميعة. راجع نوع الفتح واتجاهاته.';
    return { kind: 'rejected', message };
  }
  const intent = assembly === null ? 'remove' : !current ? 'add' : keepAssembly ? 'update' : 'replace';
  return { kind: 'ready', commit: { base: design, design: checked.design, intent } };
}

function assemblyIdAllocator(design: DesignV2): () => Id {
  const used = new Set([...sectionElementIds(design.root), ...design.alignmentGroups.map(group => group.id)]);
  let serial = 0;
  return () => {
    let id: Id;
    do { id = 'assembly-edit-' + ++serial; } while (used.has(id));
    used.add(id);
    return id;
  };
}

function buildSinglePanelAssembly(
  bounds: Bounds, configuration: Exclude<DrawingAssemblyConfiguration, { kind: 'empty' | 'sliding' | 'swing' }>,
  current: Assembly | null, allocate: () => Id,
): Assembly {
  const id = current?.id ?? allocate();
  if (configuration.kind === 'fixed') {
    const panelId = current?.kind === 'fixed' ? current.panel.id : allocate();
    return { kind: 'fixed', id, panel: { kind: 'fixed', id: panelId } };
  }
  const existing = current?.kind === 'swing' ? current : undefined;
  const panel: SwingPanel = { ...configuration, id: existing?.panels[0].panel.id ?? allocate() };
  const axis = existing?.axis ?? 'x';
  const endTicks = axis === 'x' ? bounds.widthTicks : bounds.heightTicks;
  return { kind: 'swing', id, axis, panels: [{ panel, startTicks: 0, endTicks }] };
}
