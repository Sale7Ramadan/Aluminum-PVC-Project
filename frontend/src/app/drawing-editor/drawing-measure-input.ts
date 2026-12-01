// الهدف: قراءة القياسات المكتوبة بالعربية أو اللاتينية وتحويلها إلى ticks بدقة.
// Purpose: Parse Arabic or Latin measurement input and convert it to exact ticks.

import { MAX_FRAME_TICKS, TICKS_PER_CM } from '../../drawing-engine/geometry/units';
import type { Ticks } from '../../drawing-engine/model/design-v2';

type MeasurementError = 'empty' | 'format' | 'precision' | 'range';

export type MeasureInputResult =
  | { readonly kind: 'parsed'; readonly ticks: Ticks }
  | { readonly kind: 'invalid'; readonly reason: MeasurementError };

const DECIMAL_PLACES = 6;

export const measureInputMessages: Readonly<Record<MeasurementError, string>> = {
  empty: 'أدخل القياس بالسنتيمتر.',
  format: 'اكتب رقماً عشرياً. يمكنك استخدام النقطة أو الفاصل العشري العربي.',
  precision: 'أدخل القياس بدقة تصل إلى ست منازل عشرية.',
  range: 'أدخل قياساً أكبر من صفر وحتى ١٠٠٠٠ سم.',
};

export function parseDrawingMeasurement(text: string): MeasureInputResult {
  const clean = text.trim();
  if (!clean) return { kind: 'invalid', reason: 'empty' };
  const normalized = clean
    .replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) - (digit.charCodeAt(0) >= 0x6f0 ? 0x6f0 : 0x660)))
    .replaceAll('٫', '.');
  const digits = /^(-)?(?:(\d+)(?:\.(\d+))?|\.(\d+))$/.exec(normalized);
  if (!digits) return { kind: 'invalid', reason: 'format' };
  if (digits[1]) return { kind: 'invalid', reason: 'range' };

  const whole = (digits[2] ?? '0').replace(/^0+(?=\d)/, '');
  const decimal = digits[3] ?? digits[4] ?? '';
  if (decimal.length > DECIMAL_PLACES) return { kind: 'invalid', reason: 'precision' };
  if (whole.length > String(MAX_FRAME_TICKS / TICKS_PER_CM).length) return { kind: 'invalid', reason: 'range' };

  const ticks = Number(whole) * TICKS_PER_CM + Number(decimal.padEnd(DECIMAL_PLACES, '0'));
  return ticks > 0 && ticks <= MAX_FRAME_TICKS ? { kind: 'parsed', ticks } : { kind: 'invalid', reason: 'range' };
}
