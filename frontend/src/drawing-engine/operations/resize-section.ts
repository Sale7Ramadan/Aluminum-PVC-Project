import { isFlatSplit, solveFlatSplit } from '../constraints/solve-flat-split';
import { solveLayout } from '../constraints/solve-layout';
import { validateDesign } from '../constraints/validate-design';
import { spanOn } from '../geometry/derive-layout';
import { DesignError } from '../model/design-error';
import type { Axis, DesignV2, Id, Section, Ticks } from '../model/design-v2';
import { findSection, replaceSection } from '../model/section-tree';

type LocatedSection = NonNullable<ReturnType<typeof findSection>>;

/** Finds the nearest split that controls this section's span on the requested axis. */
export function findSectionResizeParent(root: Section, location: LocatedSection, axis: Axis): LocatedSection['parent'] {
  let parent = location.parent;
  while (parent && parent.split.axis !== axis) parent = findSection(root, parent.split.id)?.parent;
  return parent;
}

export interface ResizeSectionCommand {
  readonly sectionId: Id;
  readonly axis: Axis;
  readonly spanTicks: Ticks;
}

export type ResizeSectionResult =
  | { readonly kind: 'applied'; readonly design: DesignV2 }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'rejected'; readonly error: DesignError };

/** Changes a section span, keeping one physical boundary of the section stable. */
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

    const parent = findSectionResizeParent(design.root, location, axis);
    if (!parent) throw new DesignError('INVALID_RESIZE_TARGET', sectionId);

    // Perpendicular splits inherit the same two boundaries along the requested axis.
    const { split, childIndex } = parent;
    const farDivider = split.dividers[childIndex];
    const nearDivider = split.dividers[childIndex - 1];
    const divider = farDivider ?? nearDivider;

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
    const parentBounds = geometry.sections.find(item => item.id === split.id)!.bounds;
    const parentStart = axis === 'x' ? parentBounds.leftTicks : parentBounds.topTicks;
    const keepEdge = farDivider ? 'near' : 'far';
    const keptPosition = farDivider ? start : start + oldSpan;
    const atTicks = farDivider ? keptPosition + spanTicks : keptPosition - spanTicks;
    const result = solveLayout(design, {
      extent: design.extent, subjectId: sectionId,
      dividerPositions: new Map([[divider.id, atTicks]]),
      sectionEdges: [
        { sectionId, axis, edge: keepEdge, atTicks: keptPosition },
        { sectionId: split.id, axis, edge: 'near', atTicks: parentStart },
        { sectionId: split.id, axis, edge: 'far', atTicks: parentStart + spanOn(parentBounds, axis) },
      ],
    }, geometry);
    return { kind: 'applied', design: result };
  } catch (error) {
    if (error instanceof DesignError) return { kind: 'rejected', error };
    throw error;
  }
}
