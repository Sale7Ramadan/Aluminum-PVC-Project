import { validateDesign } from '../constraints/validate-design';
import { DesignError } from '../model/design-error';
import type { DesignV2, Id } from '../model/design-v2';

export interface UnlinkDividerCommand {
  readonly dividerId: Id;
}

export type UnlinkDividerResult =
  | { readonly kind: 'applied'; readonly design: DesignV2 }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'rejected'; readonly error: DesignError };

/** Removes a divider from its alignment group while leaving the layout geometry intact. */
export function unlinkDivider(design: DesignV2, command: UnlinkDividerCommand): UnlinkDividerResult {
  try {
    const { dividerId } = command;
    const geometry = validateDesign(design);
    if (!geometry.dividers.some(divider => divider.id === dividerId)) {
      throw new DesignError('INVALID_ALIGNMENT', dividerId);
    }

    const group = design.alignmentGroups.find(item => item.dividerIds.includes(dividerId));
    if (!group) return { kind: 'unchanged' };

    const dividerIds = group.dividerIds.filter(id => id !== dividerId);
    const minimumMembers = group.source === 'manual' ? 2 : 1;
    const alignmentGroups = dividerIds.length >= minimumMembers
      ? design.alignmentGroups.map(item => item === group ? { ...group, dividerIds } : item)
      : design.alignmentGroups.filter(item => item !== group);

    const result: DesignV2 = { ...design, alignmentGroups };
    validateDesign(result);
    return { kind: 'applied', design: result };
  } catch (error) {
    if (error instanceof DesignError) return { kind: 'rejected', error };
    throw error;
  }
}
