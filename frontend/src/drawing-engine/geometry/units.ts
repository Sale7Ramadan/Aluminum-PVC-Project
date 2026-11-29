import type { Ticks } from '../model/design-v2';

export const TICKS_PER_MM = 100_000;
export const TICKS_PER_CM = 10 * TICKS_PER_MM;
export const FRAME_STEP_TICKS = TICKS_PER_CM / 100;
export const MAX_FRAME_TICKS = 10_000 * TICKS_PER_CM;

export function isFrameSpan(value: Ticks): boolean {
  return Number.isSafeInteger(value) &&
    value >= FRAME_STEP_TICKS && value <= MAX_FRAME_TICKS &&
    value % FRAME_STEP_TICKS === 0;
}

/** Converts a saved number with at most two decimal places into hundredths. */
export function exactHundredths(value: number): number | undefined {
  const scaled = Math.round(value * 100);
  return Number.isSafeInteger(scaled) && scaled / 100 === value ? scaled : undefined;
}

/** Projects a V1 percentage onto a frame on the 0.01 cm grid. */
export function legacyPosition(frameTicks: Ticks, percentageHundredths: number): Ticks {
  return (frameTicks / FRAME_STEP_TICKS) * percentageHundredths;
}

/** Scales a nonnegative offset between positive spans, rounding half a tick up. */
export function scaleOffsetTicks(offset: Ticks, oldSpan: Ticks, newSpan: Ticks): Ticks {
  const denominator = BigInt(oldSpan);
  const numerator = BigInt(offset) * BigInt(newSpan);
  return Number((numerator + denominator / 2n) / denominator);
}
