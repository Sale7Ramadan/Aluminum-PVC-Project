// الهدف: تحويل قياسات الألواح والدرف المفصلية المتتابعة بين حقول التحرير وعقد الرسم.
// Purpose: Convert sequential fixed and hinged panel dimensions between editor fields and the drawing contract.

import { spanOn } from '../../drawing-engine/geometry/derive-layout';
import type { Bounds } from '../../drawing-engine/geometry/derive-layout';
import type { Assembly, FixedPanel, HingedSash, PanelPlacement } from '../../drawing-engine/model/assemblies';
import type { Axis, Id, Ticks } from '../../drawing-engine/model/design-v2';
import { centimetres, measureInputMessages, parseDrawingMeasurement } from './drawing-measure-input';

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
  readonly axis: Axis;
  readonly panels: readonly SwingPanelDraft[];
}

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
  return { axis: assembly.axis, panels };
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
  let startTicks = 0;
  for (const [index, item] of draft.panels.entries()) {
    const length = parseDrawingMeasurement(item.length);
    if (length.kind === 'invalid') {
      const dimension = draft.axis === 'x' ? 'عرض' : 'ارتفاع';
      const name = item.kind === 'fixed' ? 'اللوح' : 'الدرفة';
      return { kind: 'rejected', message: dimension + ' ' + name + ' ' + (index + 1) + '. ' + measureInputMessages[length.reason] };
    }
    const panelId = item.id ?? allocate();
    const panel: FixedPanel | HingedSash = item.kind === 'fixed'
      ? { kind: 'fixed', id: panelId }
      : { kind: 'hinged', id: panelId, hingeEdge: item.hingeEdge, swing: item.swing };
    const endTicks = startTicks + length.ticks;
    panels.push({ startTicks, endTicks, panel });
    startTicks = endTicks;
  }
  return { kind: 'prepared', assembly: { kind: 'swing', id, axis: draft.axis, panels } };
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
