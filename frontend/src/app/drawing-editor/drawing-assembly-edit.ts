// الهدف: تجهيز تجميعة مفردة ومعرّفاتها والتحقق من الإضافة والتعديل والاستبدال والإزالة.
// Purpose: Prepare single-panel assemblies and validate adding, editing, replacing, or removing them.

import type { Bounds, LayoutGeometry } from '../../drawing-engine/geometry/derive-layout';
import type { Assembly, HingedSash, SwingPanel } from '../../drawing-engine/model/assemblies';
import type { DesignV2, Id } from '../../drawing-engine/model/design-v2';
import { findSection, sectionElementIds } from '../../drawing-engine/model/section-tree';
import { snapshotKey } from '../../drawing-engine/model/snapshot';
import { setAssembly } from '../../drawing-engine/operations/set-assembly';

export type OpeningEdge = HingedSash['hingeEdge'];
export type OpeningDirection = HingedSash['swing'];

export type DrawingAssemblyConfiguration =
  | { readonly kind: 'empty' }
  | { readonly kind: 'fixed' }
  | { readonly kind: 'hinged'; readonly hingeEdge: OpeningEdge; readonly swing: OpeningDirection }
  | { readonly kind: 'tilt'; readonly pivotEdge: OpeningEdge; readonly swing: OpeningDirection }
  | { readonly kind: 'tiltTurn'; readonly hingeEdge: OpeningEdge; readonly tiltPivotEdge: OpeningEdge;
    readonly turnSwing: OpeningDirection; readonly tiltSwing: OpeningDirection };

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
  const mechanisms = new Set(assembly.panels.map(({ panel }) => panel.kind).filter(kind => kind !== 'fixed'));
  const [kind] = mechanisms;
  return mechanisms.size === 1 ? swingNames[kind] : 'تجميعة بأنواع فتح متعددة';
}

export function editableDrawingAssembly(assembly: Assembly | null): DrawingAssemblyConfiguration | undefined {
  if (!assembly) return { kind: 'empty' };
  if (assembly.kind === 'fixed') return { kind: 'fixed' };
  if (assembly.kind !== 'swing' || assembly.panels.length !== 1) return undefined;
  const { id: _id, ...configuration } = assembly.panels[0].panel;
  return configuration.kind === 'fixed' ? undefined : configuration;
}

export function reviewDrawingAssembly(
  design: DesignV2, geometry: LayoutGeometry, sectionId: Id, configuration: DrawingAssemblyConfiguration,
): DrawingAssemblyReview {
  const section = findSection(design.root, sectionId)?.section;
  const bounds = geometry.sections.find(item => item.id === sectionId)?.bounds;
  if (section?.kind !== 'leaf' || !bounds) return { kind: 'rejected', message: 'اختار خانة نهائية من الرسم لتكوينها.' };

  const existing = editableDrawingAssembly(section.assembly);
  if (existing && snapshotKey(existing) === snapshotKey(configuration)) return { kind: 'unchanged' };

  const sameKind = existing?.kind === configuration.kind;
  const current = section.assembly;
  const assembly = configuration.kind === 'empty' ? null
    : buildAssembly(design, bounds, configuration, sameKind ? current : null);
  const checked = setAssembly(design, { sectionId, assembly });
  if (checked.kind === 'unchanged') return checked;
  if (checked.kind === 'rejected') {
    return { kind: 'rejected', message: 'تعذّر اعتماد هالتجميعة. راجع نوع الفتح واتجاهاته.' };
  }
  const intent = assembly === null ? 'remove' : !current ? 'add' : sameKind ? 'update' : 'replace';
  return { kind: 'ready', commit: { base: design, design: checked.design, intent } };
}

function buildAssembly(
  design: DesignV2, bounds: Bounds, configuration: Exclude<DrawingAssemblyConfiguration, { kind: 'empty' }>, current: Assembly | null,
): Assembly {
  const used = new Set([...sectionElementIds(design.root), ...design.alignmentGroups.map(group => group.id)]);
  let serial = 0;
  function allocate(): Id {
    let id: Id;
    do { id = 'assembly-edit-' + ++serial; } while (used.has(id));
    used.add(id);
    return id;
  }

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
