import { isFlatSplit, solveFlatSplit } from '../constraints/solve-flat-split';
import { validateDesign } from '../constraints/validate-design';
import { spanOn } from '../geometry/derive-layout';
import { DesignError } from '../model/design-error';
import type { Axis, DesignV2, Id, Ticks } from '../model/design-v2';
import { findSection, replaceSection } from '../model/section-tree';
import { moveDivider } from './move-divider';

export interface ResizeSectionCommand {
  readonly sectionId: Id;
  readonly axis: Axis;
  readonly spanTicks: Ticks;
}

export type ResizeSectionResult =
  | { readonly kind: 'applied'; readonly design: DesignV2 }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'rejected'; readonly error: DesignError };

/** Changes a section span, redistributing independently divided leaves in a flat parent. */
export function resizeSection(design: DesignV2, command: ResizeSectionCommand): ResizeSectionResult {
  try {
    const { sectionId, axis, spanTicks } = command;
    const geometry = validateDesign(design);
    const location = findSection(design.root, sectionId);
    if (!location || (axis !== 'x' && axis !== 'y') || !Number.isSafeInteger(spanTicks) || spanTicks <= 0) {
      throw new DesignError('INVALID_RESIZE_TARGET', sectionId);
    }

    const { bounds } = geometry.sections.find(item => item.id === sectionId)!;
    const oldSpan = spanOn(bounds, axis);
    if (spanTicks === oldSpan) return { kind: 'unchanged' };
    if (location.section.fixedSpan?.[axis] !== undefined) throw new DesignError('INVALID_FIXED_SPAN', sectionId);

    const parent = location.parent;
    if (!parent || parent.split.axis !== axis) throw new DesignError('INVALID_RESIZE_TARGET', sectionId);

    // Keep the near edge when the far edge is a divider; otherwise keep the parent boundary.
    const { split, childIndex } = parent;
    const farDivider = split.dividers[childIndex];
    const nearDivider = split.dividers[childIndex - 1];
    const divider = farDivider ?? nearDivider;
    if (!divider || design.alignmentGroups.some(group => group.dividerIds.includes(divider.id))) {
      throw new DesignError('INVALID_RESIZE_TARGET', sectionId);
    }

    if (isFlatSplit(split) &&
        !design.alignmentGroups.some(group => split.dividers.some(item => group.dividerIds.includes(item.id)))) {
      const parentBounds = geometry.sections.find(item => item.id === split.id)!.bounds;
      const parentSpan = spanOn(parentBounds, axis);
      const nearOffset = nearDivider?.offsetTicks ?? 0;
      const pinned = new Map([[divider.id, farDivider ? nearOffset + spanTicks : parentSpan - spanTicks]]);
      if (farDivider && nearDivider) pinned.set(nearDivider.id, nearOffset);

      const resized = solveFlatSplit(split, parentSpan, parentSpan, pinned);
      const result: DesignV2 = { ...design, root: replaceSection(design.root, resized) };
      validateDesign(result);
      return { kind: 'applied', design: result };
    }

    const start = axis === 'x' ? bounds.leftTicks : bounds.topTicks;
    const atTicks = farDivider ? start + spanTicks : start + oldSpan - spanTicks;
    return moveDivider(design, { dividerId: divider.id, atTicks });
  } catch (error) {
    if (error instanceof DesignError) return { kind: 'rejected', error };
    throw error;
  }
}
