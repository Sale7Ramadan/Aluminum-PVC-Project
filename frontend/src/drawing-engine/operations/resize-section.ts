import { validateDesign } from '../constraints/validate-design';
import { spanOn } from '../geometry/derive-layout';
import { DesignError } from '../model/design-error';
import type { Axis, DesignV2, Id, Ticks } from '../model/design-v2';
import { findSection } from '../model/section-tree';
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

/** Changes a section span by moving one independent divider in its parent. */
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
    const farDivider = parent.split.dividers[parent.childIndex];
    const divider = farDivider ?? parent.split.dividers[parent.childIndex - 1];
    if (!divider || design.alignmentGroups.some(group => group.dividerIds.includes(divider.id))) {
      throw new DesignError('INVALID_RESIZE_TARGET', sectionId);
    }

    const start = axis === 'x' ? bounds.leftTicks : bounds.topTicks;
    const atTicks = farDivider ? start + spanTicks : start + oldSpan - spanTicks;
    return moveDivider(design, { dividerId: divider.id, atTicks });
  } catch (error) {
    if (error instanceof DesignError) return { kind: 'rejected', error };
    throw error;
  }
}
