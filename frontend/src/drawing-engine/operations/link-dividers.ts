import { validateDesign } from '../constraints/validate-design';
import { DesignError } from '../model/design-error';
import type { AlignmentGroup, DesignV2, Id } from '../model/design-v2';
import { moveDivider } from './move-divider';

export interface LinkDividersCommand {
  readonly groupId: Id;
  readonly dividerIds: readonly [Id, Id];
  readonly anchorDividerId: Id;
}

export type LinkDividersResult =
  | { readonly kind: 'applied'; readonly design: DesignV2 }
  | { readonly kind: 'rejected'; readonly error: DesignError };

/** Aligns two independent dividers to a fixed reference and creates a manual group. */
export function linkDividers(design: DesignV2, command: LinkDividersCommand): LinkDividersResult {
  try {
    const { groupId, dividerIds, anchorDividerId } = command;
    const geometry = validateDesign(design);
    if (dividerIds.length !== 2 || dividerIds[0] === dividerIds[1] || !dividerIds.includes(anchorDividerId)) {
      throw new DesignError('INVALID_ALIGNMENT', groupId);
    }

    const otherId = dividerIds[0] === anchorDividerId ? dividerIds[1] : dividerIds[0];
    const anchor = geometry.dividers.find(divider => divider.id === anchorDividerId);
    const other = geometry.dividers.find(divider => divider.id === otherId);
    if (!anchor || !other || anchor.axis !== other.axis ||
        design.alignmentGroups.some(group => group.dividerIds.some(id => dividerIds.includes(id)))) {
      throw new DesignError('INVALID_ALIGNMENT', groupId);
    }

    let candidate = design;
    if (other.coordinateTicks !== anchor.coordinateTicks) {
      const moved = moveDivider(design, { dividerId: otherId, atTicks: anchor.coordinateTicks });
      if (moved.kind === 'rejected') return moved;
      if (moved.kind === 'applied') candidate = moved.design;
    }

    const group: AlignmentGroup = { id: groupId, axis: anchor.axis, source: 'manual', dividerIds: [...dividerIds] };
    const result: DesignV2 = { ...candidate, alignmentGroups: [...candidate.alignmentGroups, group] };
    validateDesign(result);
    return { kind: 'applied', design: result };
  } catch (error) {
    if (error instanceof DesignError) return { kind: 'rejected', error };
    throw error;
  }
}
