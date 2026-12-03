// الهدف: عرض القياسات بصيغة موحّدة وقراءة الإدخال من دون فقدان دقة القياس الأصلي.
// Purpose: Format and parse measurements without losing the original tick precision.

import { MAX_FRAME_TICKS, TICKS_PER_CM } from '../../drawing-engine/geometry/units';
import type { Ticks } from '../../drawing-engine/model/design-v2';

type MeasurementError = 'empty' | 'format' | 'precision' | 'range';

export type MeasureInputResult =
  | { readonly kind: 'parsed'; readonly ticks: Ticks }
  | { readonly kind: 'invalid'; readonly reason: MeasurementError };

const DECIMAL_PLACES = 6;
const compactFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, useGrouping: false });
const exactFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: DECIMAL_PLACES, useGrouping: false });

export function centimetres(ticks: Ticks, exact = false): string {
  if (!exact && ticks > 0 && ticks < TICKS_PER_CM / 200) return '<0.01';
  return (exact ? exactFormat : compactFormat).format(ticks / TICKS_PER_CM);
}

/** A value equivalent to the shown value leaves the original ticks in place. */
export function isUnchangedDrawingMeasurement(text: string, current: Ticks, exact = false): boolean {
  const shown = centimetres(current, exact);
  if (text.trim() === shown) return true;
  const input = parseDrawingMeasurement(text);
  const reference = parseDrawingMeasurement(shown);
  return input.kind === 'parsed' && reference.kind === 'parsed' && input.ticks === reference.ticks;
}

export const measureInputMessages: Readonly<Record<MeasurementError, string>> = {
  empty: 'أدخل القياس بالسنتيمتر.',
  format: 'اكتب رقماً عشرياً. يمكنك استخدام النقطة أو الفاصل العشري العربي.',
  precision: 'أدخل القياس بدقة تصل إلى ست منازل عشرية.',
  range: 'أدخل قياساً أكبر من صفر وحتى 10000 سم.',
};

export function parseDrawingMeasurement(text: string, { allowZero = false }: { readonly allowZero?: boolean } = {}): MeasureInputResult {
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
  const minimum = allowZero ? 0 : 1;
  return ticks >= minimum && ticks <= MAX_FRAME_TICKS ? { kind: 'parsed', ticks } : { kind: 'invalid', reason: 'range' };
}
