// الهدف: ربط حقول القياس الرقمية بأوامر الهندسة في M2 وتفسير حالات الرفض بالعربية.
// Purpose: Route numeric dimension fields to M2 commands and explain rejections in Arabic.

import { isFrameSpan } from '../../drawing-engine/geometry/units';
import type { DesignErrorCode } from '../../drawing-engine/model/design-error';
import type { DesignV2 } from '../../drawing-engine/model/design-v2';
import { moveDivider } from '../../drawing-engine/operations/move-divider';
import { resizeFrame } from '../../drawing-engine/operations/resize-frame';
import { resizeSection } from '../../drawing-engine/operations/resize-section';
import { measureInputMessages, parseDrawingMeasurement } from './drawing-measure-input';
import type { DrawingSelection } from './drawing-selection';

export type DrawingDimensionField = 'width' | 'height' | 'position';

export interface DrawingDimensionEdit {
  readonly target: DrawingSelection;
  readonly field: DrawingDimensionField;
  readonly text: string;
}

type DimensionEditResult =
  | { readonly kind: 'applied'; readonly design: DesignV2 }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'rejected'; readonly message: string };

const framePrecisionMessage = 'مقاس الإطار يدعم أجزاء من مئة السنتيمتر.';
const engineMessages: Partial<Record<DesignErrorCode, string>> = {
  INVALID_DIVIDER: 'موضع القاطع خارج المجال المتاح داخل الإطار.',
  INVALID_MOVE_TARGET: 'تعذّر تحريك القاطع المختار.',
  INVALID_RESIZE_TARGET: 'هذا البعد يتبع الإطار. اختر الإطار لتعديله.',
  INVALID_FRAME: framePrecisionMessage,
  INVALID_FIXED_SPAN: 'القياس مثبّت ولا يمكن تغييره من هذا الحقل.',
  CONSTRAINT_CONFLICT: 'يتعارض القياس مع بُعد مثبّت أو قيد هندسي.',
  INVALID_ALIGNMENT: 'يتعارض القياس مع محاذاة القواطع.',
  INVALID_ASSEMBLY: 'هذا القياس لا يناسب أبعاد التجميعة.',
};

export function applyDrawingDimension(design: DesignV2, { target, field, text }: DrawingDimensionEdit): DimensionEditResult {
  if ((target.kind === 'divider') !== (field === 'position') ||
      (target.kind === 'frame' && target.id !== design.root.id)) {
    return { kind: 'rejected', message: 'حقل القياس غير متاح لهذا العنصر.' };
  }

  const measurement = parseDrawingMeasurement(text);
  if (measurement.kind === 'invalid') return { kind: 'rejected', message: measureInputMessages[measurement.reason] };
  const { ticks } = measurement;

  if (target.kind === 'frame' && !isFrameSpan(ticks)) {
    return { kind: 'rejected', message: framePrecisionMessage };
  }

  const result = target.kind === 'divider'
    ? moveDivider(design, { dividerId: target.id, atTicks: ticks })
    : target.kind === 'section'
      ? resizeSection(design, { sectionId: target.id, axis: field === 'width' ? 'x' : 'y', spanTicks: ticks })
      : resizeFrame(design, { ...design.extent, [field === 'width' ? 'widthTicks' : 'heightTicks']: ticks });
  return result.kind === 'rejected'
    ? { kind: 'rejected', message: engineMessages[result.error.code] ?? 'تعذّر تطبيق القياس على التصميم.' }
    : result;
}
