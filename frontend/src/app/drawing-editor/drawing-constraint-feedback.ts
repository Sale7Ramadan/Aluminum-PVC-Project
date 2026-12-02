// الهدف: صياغة تنبيهات عربية من رموز المحرّك والقياسات المثبّتة المعروفة.
// Purpose: Explain engine constraint errors in Arabic using verified fixed measurements.

import type { DesignError } from '../../drawing-engine/model/design-error';
import type { Axis, DesignV2, Id, Section, Ticks } from '../../drawing-engine/model/design-v2';
import { sectionsIn } from '../../drawing-engine/model/section-tree';
import { centimetres } from './drawing-measure-input';

type FeedbackMode = 'drag' | 'position' | 'dimension';
export const framePrecisionMessage = 'مقاس الإطار يدعم أجزاء من مئة السنتيمتر.';

interface FixedMeasurement {
  readonly section: Section;
  readonly axis: Axis;
  readonly ticks: Ticks;
}

function reportedMeasurements(design: DesignV2, ids: readonly Id[], axis: Axis | undefined): FixedMeasurement[] {
  if (!axis || ids.length === 0) return [];
  const matches = new Set(ids);
  const measurements: FixedMeasurement[] = [];
  for (const section of sectionsIn(design.root)) {
    const ticks = section.fixedSpan?.[axis];
    if (ticks !== undefined && matches.has(section.id)) measurements.push({ section, axis, ticks });
  }
  return measurements;
}

function describeMeasurement(design: DesignV2, { section, axis, ticks }: FixedMeasurement): string {
  const dimension = axis === 'x' ? 'عرض' : 'ارتفاع';
  let element = 'الإطار';
  if (section.id !== design.root.id) {
    const leaves = [...sectionsIn(design.root)].filter(item => item.kind === 'leaf');
    const firstLeaf = [...sectionsIn(section)].find(item => item.kind === 'leaf');
    const number = leaves.findIndex(item => item.id === firstLeaf?.id) + 1;
    element = section.kind === 'leaf' ? `الخانة ${number}` : `القسم اللي فيه الخانة ${number}`;
  }
  const value = centimetres(ticks);
  const displayed = value === '<0.01' ? 'أقل من 0.01'
    : value === centimetres(ticks, true) ? value : `حوالي ${value}`;
  return `${dimension} ${element} مثبّت على ${displayed} سم`;
}

export function drawingConstraintFeedback(
  error: DesignError, design: DesignV2, axis: Axis | undefined, mode: FeedbackMode,
): string {
  const moving = mode !== 'dimension';
  const retry = moving ? 'جرّب موضعاً آخر.' : 'جرّب قياساً آخر.';
  switch (error.code) {
    case 'INVALID_FIXED_SPAN': {
      const fixed = reportedMeasurements(design, error.elementId ? [error.elementId] : [], axis);
      return fixed.length ? `${describeMeasurement(design, fixed[0])}. ${retry}` : 'هالقياس مثبّت.';
    }
    case 'CONSTRAINT_CONFLICT': {
      // The solver reports participants, which can include constraints beyond the conflict itself.
      const fixed = reportedMeasurements(design, error.relatedElementIds ?? [], axis);
      if (!fixed.length) return `الطلب بيتعارض مع قيود المخطّط. ${retry}`;
      const limit = mode === 'drag' ? 1 : 2;
      const details = fixed.slice(0, limit).map(item => describeMeasurement(design, item)).join('، ');
      return `تعارض بالقياس. من القيود ${details}. ${retry}`;
    }
    case 'INVALID_DIVIDER':
      return moving ? 'الموضع خارج المجال المتاح للقاطع.' : 'القياس خارج المجال المتاح.';
    case 'INVALID_MOVE_TARGET':
      return 'تعذّر تحديد قاطع قابل للتحريك.';
    case 'INVALID_RESIZE_TARGET':
      return 'هالبُعد ما بيتعدّل من هالخانة.';
    case 'INVALID_FRAME':
      return framePrecisionMessage;
    case 'INVALID_ALIGNMENT':
      return `الطلب بيتعارض مع محاذاة القواطع. ${retry}`;
    case 'INVALID_ASSEMBLY':
      return 'القياس غير مناسب لأبعاد التجميعة.';
    default:
      return `تعذّر تطبيق هالطلب. ${retry}`;
  }
}
