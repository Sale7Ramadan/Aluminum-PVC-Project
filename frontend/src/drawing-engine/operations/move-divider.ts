import { validateDesign } from '../constraints/validate-design';
import { DesignError } from '../model/design-error';
import type { DesignV2, Id, Section, Ticks } from '../model/design-v2';

export interface MoveDividerCommand {
  readonly dividerId: Id;
  readonly atTicks: Ticks;
}

export type MoveDividerResult =
  | { readonly kind: 'applied'; readonly design: DesignV2 }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'rejected'; readonly error: DesignError };

/** Moves an independent divider between two unconfigured leaves to a frame coordinate. */
export function moveDivider(design: DesignV2, command: MoveDividerCommand): MoveDividerResult {
  try {
    const { dividerId, atTicks } = command;
    const geometry = validateDesign(design);
    const divider = geometry.dividers.find(item => item.id === dividerId);
    if (!divider || design.alignmentGroups.some(group => group.dividerIds.includes(dividerId))) {
      throw new DesignError('INVALID_MOVE_TARGET', dividerId);
    }
    if (!Number.isSafeInteger(atTicks)) throw new DesignError('INVALID_DIVIDER', dividerId);

    const { sectionId, coordinateTicks } = divider;
    // A change measured from the frame origin is the same change to the local offset.
    const deltaTicks = atTicks - coordinateTicks;

    function replace(section: Section): Section {
      if (section.kind === 'leaf') return section;
      if (section.id === sectionId) {
        const index = section.dividers.findIndex(item => item.id === dividerId);
        const before = section.children[index];
        const after = section.children[index + 1];
        if (before.kind !== 'leaf' || before.assembly !== null ||
            after.kind !== 'leaf' || after.assembly !== null) {
          throw new DesignError('INVALID_MOVE_TARGET', dividerId);
        }
        if (deltaTicks === 0) return section;

        const dividers = section.dividers.map((item, dividerIndex) => dividerIndex === index
          ? { ...item, offsetTicks: item.offsetTicks + deltaTicks }
          : item);
        return { ...section, dividers };
      }

      const children = section.children.map(replace);
      return children.some((child, index) => child !== section.children[index]) ? { ...section, children } : section;
    }

    const root = replace(design.root);
    if (root === design.root) return { kind: 'unchanged' };

    const result: DesignV2 = { ...design, root };
    validateDesign(result);
    return { kind: 'applied', design: result };
  } catch (error) {
    if (error instanceof DesignError) return { kind: 'rejected', error };
    throw error;
  }
}
