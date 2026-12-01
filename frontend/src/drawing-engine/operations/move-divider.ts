import { solveLayout } from '../constraints/solve-layout';
import { validateDesign } from '../constraints/validate-design';
import { spanOn } from '../geometry/derive-layout';
import { extentWithSpan, findUnscalableSection, scaleSection } from '../geometry/scale-section';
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

/** Moves a divider to a frame coordinate, scaling adjacent independent subtrees when needed. */
export function moveDivider(design: DesignV2, command: MoveDividerCommand): MoveDividerResult {
  try {
    const { dividerId, atTicks } = command;
    const geometry = validateDesign(design);
    const divider = geometry.dividers.find(item => item.id === dividerId);
    if (!divider) throw new DesignError('INVALID_MOVE_TARGET', dividerId);
    if (!Number.isSafeInteger(atTicks) || atTicks <= 0 || atTicks >= spanOn(design.extent, divider.axis)) {
      throw new DesignError('INVALID_DIVIDER', dividerId);
    }
    if (atTicks === divider.coordinateTicks) return { kind: 'unchanged' };

    const group = design.alignmentGroups.find(item => item.dividerIds.includes(dividerId));
    const targetIds = new Set(group?.dividerIds ?? [dividerId]);
    const linkedIds = new Set(design.alignmentGroups.flatMap(item => item.dividerIds));
    const boundsBySection = new Map(geometry.sections.map(item => [item.id, item.bounds]));
    // Validated group members share a frame coordinate, so each local offset changes by the same amount.
    const deltaTicks = atTicks - divider.coordinateTicks;

    function replace(section: Section): Section {
      if (section.kind === 'leaf') return section;
      const index = section.dividers.findIndex(item => targetIds.has(item.id));
      if (index >= 0) {
        const before = section.children[index];
        const after = section.children[index + 1];
        const hasNestedNeighbor = before.kind === 'split' || after.kind === 'split';
        if ((group && hasNestedNeighbor) ||
            findUnscalableSection(before, linkedIds) !== undefined ||
            findUnscalableSection(after, linkedIds) !== undefined) {
          throw new DesignError('INVALID_MOVE_TARGET', section.dividers[index].id);
        }
        if (deltaTicks === 0) return section;

        const dividers = section.dividers.map((item, dividerIndex) => dividerIndex === index
          ? { ...item, offsetTicks: item.offsetTicks + deltaTicks }
          : item);
        if (!hasNestedNeighbor) return { ...section, dividers };

        // The divider moves one boundary: one neighbor grows by the same amount the other shrinks.
        const { axis } = section;
        const beforeExtent = boundsBySection.get(before.id)!;
        const afterExtent = boundsBySection.get(after.id)!;
        const beforeSpan = spanOn(beforeExtent, axis) + deltaTicks;
        const afterSpan = spanOn(afterExtent, axis) - deltaTicks;
        if (beforeSpan <= 0 || afterSpan <= 0) throw new DesignError('INVALID_DIVIDER', dividerId);

        const children = [...section.children];
        children[index] = scaleSection(before, beforeExtent, extentWithSpan(beforeExtent, axis, beforeSpan));
        children[index + 1] = scaleSection(after, afterExtent, extentWithSpan(afterExtent, axis, afterSpan));
        return { ...section, dividers, children };
      }

      const children = section.children.map(replace);
      return children.some((child, index) => child !== section.children[index]) ? { ...section, children } : section;
    }

    let result: DesignV2;
    try {
      result = { ...design, root: replace(design.root) };
      validateDesign(result);
    } catch (error) {
      if (!(error instanceof DesignError)) throw error;
      result = solveLayout(design, {
        extent: design.extent, subjectId: dividerId, dividerPositions: new Map([[dividerId, atTicks]]),
      }, geometry);
    }
    return { kind: 'applied', design: result };
  } catch (error) {
    if (error instanceof DesignError) return { kind: 'rejected', error };
    throw error;
  }
}
