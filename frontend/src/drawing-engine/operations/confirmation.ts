import { DesignError } from '../model/design-error';
import type { DesignV2, Id } from '../model/design-v2';
import { snapshotKey } from '../model/snapshot';

interface Confirmation {
  readonly kind: 'confirmationRequired';
  readonly planId: string;
  readonly affectedIds: readonly Id[];
}

export type ConfirmedOperationResult =
  | { readonly kind: 'applied'; readonly design: DesignV2 }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'rejected'; readonly error: DesignError }
  | Confirmation;

/** A plan authorizes exactly one combination of base snapshot, command and retention choices. */
export function confirmChange(
  design: DesignV2, operation: string, options: unknown, affectedIds: readonly Id[],
  submitted?: string, choicesComplete = true,
): Confirmation | undefined {
  const planId = snapshotKey([design, operation, options]);
  if (submitted !== undefined && submitted !== planId) throw new DesignError('STALE_CONFIRMATION', affectedIds[0]);
  if (submitted === undefined || !choicesComplete) return { kind: 'confirmationRequired', planId, affectedIds: [...new Set(affectedIds)] };
  return undefined;
}
