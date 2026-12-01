import { DesignError } from '../model/design-error';
import type { DesignV2, Id, Ticks } from '../model/design-v2';
import { moveDivider } from './move-divider';
import type { MoveDividerCommand, MoveDividerResult } from './move-divider';

interface SnapTarget {
  readonly id: Id;
  readonly kind: 'guide' | 'grid';
  readonly atTicks: Ticks;
}

export interface SnapDividerCommand extends MoveDividerCommand {
  readonly toleranceTicks: Ticks;
  readonly targets: readonly SnapTarget[];
}

export type SnapDividerResult =
  | (Extract<MoveDividerResult, { kind: 'applied' | 'unchanged' }> & { readonly target?: SnapTarget })
  | Extract<MoveDividerResult, { kind: 'rejected' }>;

/** Tries the nearest feasible temporary target, leaving the document's alignment groups untouched. */
export function snapDivider(design: DesignV2, command: SnapDividerCommand): SnapDividerResult {
  const { dividerId, atTicks, toleranceTicks, targets } = command;
  if (!Number.isSafeInteger(atTicks) || !Number.isSafeInteger(toleranceTicks) || toleranceTicks < 0) {
    return { kind: 'rejected', error: new DesignError('INVALID_DIVIDER', dividerId) };
  }

  const ordered = targets.filter(target => Number.isSafeInteger(target.atTicks) &&
    Math.abs(target.atTicks - atTicks) <= toleranceTicks);
  ordered.sort((left, right) => {
    const distance = Math.abs(left.atTicks - atTicks) - Math.abs(right.atTicks - atTicks);
    if (distance !== 0) return distance;
    if (left.kind !== right.kind) return left.kind === 'guide' ? -1 : 1;
    if (left.id !== right.id) return left.id < right.id ? -1 : 1;
    return left.atTicks - right.atTicks;
  });

  const attempted = new Set<Ticks>();
  for (const target of ordered) {
    if (attempted.has(target.atTicks)) continue;
    attempted.add(target.atTicks);
    const result = moveDivider(design, { dividerId, atTicks: target.atTicks });
    if (result.kind !== 'rejected') return { ...result, target };
  }
  return moveDivider(design, { dividerId, atTicks });
}
