import { solveLayout } from '../constraints/solve-layout';
import { validateDesign } from '../constraints/validate-design';
import { DesignError } from '../model/design-error';
import type { AlignmentGroup, DesignV2, Id } from '../model/design-v2';

export interface LinkDividersCommand {
  readonly groupId: Id;
  readonly dividerIds: readonly Id[];
  readonly anchorDividerId: Id;
}

export type LinkDividersResult =
  | { readonly kind: 'applied'; readonly design: DesignV2 }
  | { readonly kind: 'rejected'; readonly error: DesignError };

export function linksMultipleDividers(group: AlignmentGroup): boolean {
  return group.dividerIds.length > 1;
}

/** Aligns independent dividers to a fixed reference and creates a manual group. */
export function linkDividers(design: DesignV2, command: LinkDividersCommand): LinkDividersResult {
  try {
    const { groupId, dividerIds, anchorDividerId } = command;
    const geometry = validateDesign(design);
    const members = new Set(dividerIds);
    if (members.size < 2 || members.size !== dividerIds.length || !members.has(anchorDividerId)) {
      throw new DesignError('INVALID_ALIGNMENT', groupId);
    }

    const byId = new Map(geometry.dividers.map(divider => [divider.id, divider]));
    const anchor = byId.get(anchorDividerId);
    const selectedGroups = design.alignmentGroups.filter(group => group.dividerIds.some(id => members.has(id)));
    if (!anchor || dividerIds.some(id => byId.get(id)?.axis !== anchor.axis) ||
        selectedGroups.some(linksMultipleDividers)) {
      throw new DesignError('INVALID_ALIGNMENT', groupId);
    }

    const group: AlignmentGroup = { id: groupId, axis: anchor.axis, source: 'manual', dividerIds: [...dividerIds] };
    const alignmentGroups = [...design.alignmentGroups.filter(item => !selectedGroups.includes(item)), group];
    const result = dividerIds.every(id => byId.get(id)!.coordinateTicks === anchor.coordinateTicks)
      ? { ...design, alignmentGroups }
      : solveLayout(design, {
        extent: design.extent, subjectId: groupId, alignmentGroups,
        dividerPositions: new Map([[anchorDividerId, anchor.coordinateTicks]]),
      }, geometry);
    validateDesign(result);
    return { kind: 'applied', design: result };
  } catch (error) {
    if (error instanceof DesignError) return { kind: 'rejected', error };
    throw error;
  }
}
