// الهدف: تحويل قياسات الألواح والدرف المفصلية المتتابعة بين حقول التحرير وعقد الرسم.
// Purpose: Convert sequential fixed and hinged panel dimensions between editor fields and the drawing contract.

import { spanOn } from '../../drawing-engine/geometry/derive-layout';
import type { Bounds } from '../../drawing-engine/geometry/derive-layout';
import { deriveAssemblyOpening } from '../../drawing-engine/geometry/derive-opening-layout';
import type { Assembly, FixedPanel, HingedSash, PanelPlacement } from '../../drawing-engine/model/assemblies';
import type { Axis, Id, Ticks } from '../../drawing-engine/model/design-v2';
import { centimetres, measureInputMessages, parseDrawingMeasurement } from './drawing-measure-input';
import type { MeasureInputResult } from './drawing-measure-input';

type SwingAssembly = Extract<Assembly, { kind: 'swing' }>;

export interface SwingPanelDraft {
  readonly key: Id;
  readonly id?: Id;
  readonly kind: 'fixed' | 'hinged';
  readonly length: string;
  readonly hingeEdge: HingedSash['hingeEdge'];
  readonly swing: HingedSash['swing'];
}

export interface SwingDraft {
  readonly foldSide?: 'left' | 'right';
  readonly axis: Axis;
  readonly panels: readonly SwingPanelDraft[];
}

export interface SwingDraftSummary {
  readonly totalTicks: Ticks;
  readonly remainingTicks: Ticks;
  readonly incompleteCount: number;
}

type MeasuredPanel = { readonly panel: SwingPanelDraft } & (
  | { readonly kind: 'measured'; readonly startTicks: Ticks; readonly endTicks: Ticks }
  | Extract<MeasureInputResult, { kind: 'invalid' }>
);

type SwingBuild =
  | { readonly kind: 'prepared'; readonly assembly: SwingAssembly }
  | { readonly kind: 'rejected'; readonly message: string };

export function readSwingDraft(assembly: SwingAssembly): SwingDraft | undefined {
  const panels: SwingPanelDraft[] = [];
  for (const { panel, startTicks, endTicks } of assembly.panels) {
    if (panel.kind !== 'fixed' && panel.kind !== 'hinged') return undefined;
    panels.push({
      key: panel.id, id: panel.id, kind: panel.kind, length: centimetres(endTicks - startTicks, true),
      hingeEdge: panel.kind === 'hinged' ? panel.hingeEdge : 'left',
      swing: panel.kind === 'hinged' ? panel.swing : 'inward',
    });
  }
  return { axis: assembly.axis, panels, ...(assembly.foldSide ? { foldSide: assembly.foldSide } : {}) };
}

export function startSwingDraft(span: Ticks): SwingDraft {
  const firstLength = Math.ceil(span / 2);
  const first: SwingPanelDraft = {
    key: 'panel-1', kind: 'hinged', hingeEdge: 'left', swing: 'inward', length: centimetres(firstLength, true),
  };
  if (span === 1) return { axis: 'x', panels: [first] };
  const second: SwingPanelDraft = {
    ...first, key: 'panel-2', hingeEdge: 'right', length: centimetres(span - firstLength, true),
  };
  return { axis: 'x', panels: [first, second] };
}

export function prepareSwingAssembly(draft: SwingDraft, id: Id, allocate: () => Id): SwingBuild {
  if (!draft.panels.some(panel => panel.kind === 'hinged')) {
    return { kind: 'rejected', message: 'أضف درفة مفصلية واحدة على الأقل. إذا بدك لوح ثابت فقط، اختار «لوح ثابت».' };
  }
  const panels: PanelPlacement<FixedPanel | HingedSash>[] = [];
  for (const [index, measured] of measureSwingDraft(draft).panels.entries()) {
    const item = measured.panel;
    if (measured.kind === 'invalid') {
      const dimension = draft.axis === 'x' ? 'عرض' : 'ارتفاع';
      const name = item.kind === 'fixed' ? 'اللوح' : 'الدرفة';
      return { kind: 'rejected', message: dimension + ' ' + name + ' ' + (index + 1) + '. ' + measureInputMessages[measured.reason] };
    }
    panels.push({
      startTicks: measured.startTicks, endTicks: measured.endTicks, panel: swingPanel(item, item.id ?? allocate()),
    });
  }
  return { kind: 'prepared', assembly: { kind: 'swing', id, axis: draft.axis, ...(draft.foldSide ? { foldSide: draft.foldSide } : {}), panels } };
}

export function swingAssemblyRejection(assembly: SwingAssembly, bounds: Bounds): string {
  const total = assembly.panels.at(-1)?.endTicks ?? 0;
  const remaining = spanOn(bounds, assembly.axis) - total;
  const dimension = assembly.axis === 'x' ? 'عرض' : 'ارتفاع';
  const coverageNote = 'لازم مجموع قياسات الألواح والدرف يساوي ' + dimension + ' الخانة.';
  if (remaining === 0) return 'تعذّر اعتماد ترتيب الألواح والدرف. راجع قياس كل عنصر.';
  const amount = centimetres(Math.abs(remaining), true);
  const adjustment = remaining > 0 ? 'زيد المجموع ' : 'نقّص المجموع ';
  return coverageNote + ' ' + adjustment + amount + ' سم.';
}

/** Projects a draft within the section while reporting its full entered dimensions. */
export function previewSwingDraft(draft: SwingDraft, bounds: Bounds, sectionId: Id) {
  const { panels, totalTicks, incompleteCount } = measureSwingDraft(draft);
  const span = spanOn(bounds, draft.axis);
  const visible: PanelPlacement<FixedPanel | HingedSash>[] = [];
  for (const item of panels) {
    if (item.kind === 'invalid' || item.startTicks >= span) continue;
    visible.push({
      startTicks: item.startTicks, endTicks: Math.min(item.endTicks, span),
      panel: swingPanel(item.panel, item.panel.key),
    });
  }
  return {
    summary: { totalTicks, remainingTicks: span - totalTicks, incompleteCount } satisfies SwingDraftSummary,
    opening: deriveAssemblyOpening(sectionId, bounds, { kind: 'swing', foldSide: draft.foldSide, id: sectionId, axis: draft.axis, panels: visible }),
  };
}

function measureSwingDraft(draft: SwingDraft) {
  let totalTicks = 0;
  let incompleteCount = 0;
  const panels = draft.panels.map((panel): MeasuredPanel => {
    const length = parseDrawingMeasurement(panel.length);
    if (length.kind === 'invalid') {
      incompleteCount++;
      return { ...length, panel };
    }
    const startTicks = totalTicks;
    totalTicks += length.ticks;
    return { kind: 'measured', panel, startTicks, endTicks: totalTicks };
  });
  return { panels, totalTicks, incompleteCount };
}

function swingPanel(item: SwingPanelDraft, id: Id): FixedPanel | HingedSash {
  return item.kind === 'fixed' ? { kind: 'fixed', id }
    : { kind: 'hinged', id, hingeEdge: item.hingeEdge, swing: item.swing };
}
