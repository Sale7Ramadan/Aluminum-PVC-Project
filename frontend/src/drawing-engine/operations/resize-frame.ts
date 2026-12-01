import { solveDividerPosition } from '../constraints/solve-divider-position';
import { isFlatSplit, solveFlatSplit } from '../constraints/solve-flat-split';
import { solveLayout } from '../constraints/solve-layout';
import { validateDesign } from '../constraints/validate-design';
import { spanOn } from '../geometry/derive-layout';
import { findUnscalableSection, scaleSection } from '../geometry/scale-section';
import { isFrameSpan } from '../geometry/units';
import { DesignError } from '../model/design-error';
import type { AlignmentGroup, Axis, DesignV2, Divider, Extent, LeafSection, Section, SplitSection, Ticks } from '../model/design-v2';

export type ResizeFrameResult =
  | { readonly kind: 'applied'; readonly design: DesignV2 }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'rejected'; readonly error: DesignError };

/** Resizes a frame while retaining fixed spans and divider alignments. */
export function resizeFrame(design: DesignV2, { widthTicks, heightTicks }: Extent): ResizeFrameResult {
  try {
    const geometry = validateDesign(design);
    if (!isFrameSpan(widthTicks) || !isFrameSpan(heightTicks)) throw new DesignError('INVALID_FRAME');

    const { extent: previous, root } = design;
    if (widthTicks === previous.widthTicks && heightTicks === previous.heightTicks) return { kind: 'unchanged' };

    const extent = { widthTicks, heightTicks };
    const group = design.alignmentGroups[0];
    let resizedRoot: Section | undefined;
    try {
      if (findUnscalableSection(root) === undefined) {
        if (design.alignmentGroups.length === 1) {
          resizedRoot = resizeAlignedPairs(root, group, previous, extent);
        } else if (!group &&
            (isLeafPair(root) || isFlatSplit(root) || !hasFixedSpan(root))) {
          resizedRoot = resizeIndependentRoot(root, previous, extent);
        }
      }
    } catch (error) {
      // Rounded proportional cuts can coincide although positive spans are still feasible.
      if (!(error instanceof DesignError) || error.code !== 'INVALID_DIVIDER') throw error;
    }
    if (!resizedRoot) {
      return { kind: 'applied', design: solveLayout(design, { extent, subjectId: root.id }, geometry) };
    }
    const result: DesignV2 = { ...design, extent, root: resizedRoot };
    validateDesign(result);
    return { kind: 'applied', design: result };
  } catch (error) {
    if (error instanceof DesignError) return { kind: 'rejected', error };
    throw error;
  }
}

type LeafPair = SplitSection & {
  readonly dividers: readonly [Divider];
  readonly children: readonly [LeafSection, LeafSection];
};

function isLeafPair(section: Section): section is LeafPair {
  return section.kind === 'split' && section.dividers.length === 1 &&
    section.children.length === 2 && section.children.every(child => child.kind === 'leaf');
}

function hasFixedSpan(section: Section): boolean {
  return section.fixedSpan?.x !== undefined || section.fixedSpan?.y !== undefined ||
    (section.kind === 'split' && section.children.some(hasFixedSpan));
}

function resizeIndependentRoot(root: Section, previous: Extent, next: Extent): Section {
  if (isFlatSplit(root)) {
    requireFrameSpan(next, root.axis, [root]);
    requireFrameSpan(next, root.axis === 'x' ? 'y' : 'x', [root, ...root.children]);
    if (root.children.some(child => child.fixedSpan?.[root.axis] !== undefined)) {
      return solveFlatSplit(root, spanOn(previous, root.axis), spanOn(next, root.axis));
    }
  }
  if (!isLeafPair(root)) return scaleSection(root, previous, next);

  const [near, far] = root.children;
  requireFrameSpan(next, root.axis, [root]);
  requireFrameSpan(next, root.axis === 'x' ? 'y' : 'x', [root, near, far]);
  return resizeSingleDivider(root, previous, next, [near], [far]);
}

function resizeAlignedPairs(root: Section, group: AlignmentGroup, previous: Extent, next: Extent): SplitSection | undefined {
  if (root.kind !== 'split' || root.dividers.length !== 1 || root.children.length !== 2 || root.axis === group.axis) {
    return undefined;
  }
  const [first, second] = root.children;
  if (!isLeafPair(first) || !isLeafPair(second) || first.axis !== group.axis || second.axis !== group.axis) {
    return undefined;
  }
  const dividerIds = [first.dividers[0].id, second.dividers[0].id] as const;
  if (group.dividerIds.length !== 2 || !dividerIds.every(id => group.dividerIds.includes(id))) {
    return undefined;
  }

  requireFrameSpan(next, root.axis, [root]);
  requireFrameSpan(next, group.axis, [root, first, second]);

  const offset = solveDividerPosition({
    axis: group.axis, subjectId: group.id, dividerIds, oldOffset: first.dividers[0].offsetTicks, previous, next,
    near: [first.children[0], second.children[0]], far: [first.children[1], second.children[1]],
  });
  const resizedFrame = resizeSingleDivider(root, previous, next, [first, ...first.children], [second, ...second.children]);
  const resizedFirst = withDividerOffset(first, offset);
  const resizedSecond = withDividerOffset(second, offset);
  if (first === resizedFirst && second === resizedSecond) return resizedFrame;
  return { ...resizedFrame, children: [resizedFirst, resizedSecond] };
}

function resizeSingleDivider(
  split: SplitSection, previous: Extent, next: Extent, near: readonly Section[], far: readonly Section[],
): SplitSection {
  const divider = split.dividers[0];
  const offset = solveDividerPosition({
    axis: split.axis, subjectId: split.id, dividerIds: [divider.id], oldOffset: divider.offsetTicks,
    previous, next, near, far,
  });
  return withDividerOffset(split, offset);
}

function withDividerOffset(split: SplitSection, offsetTicks: Ticks): SplitSection {
  const divider = split.dividers[0];
  return divider.offsetTicks === offsetTicks ? split : { ...split, dividers: [{ ...divider, offsetTicks }] };
}

function requireFrameSpan(extent: Extent, axis: Axis, sections: readonly Section[]): void {
  const span = spanOn(extent, axis);
  const conflicts = sections.filter(section => {
    const fixed = section.fixedSpan?.[axis];
    return fixed !== undefined && fixed !== span;
  });
  if (conflicts.length > 0) {
    throw new DesignError('CONSTRAINT_CONFLICT', conflicts[0].id, conflicts.map(section => section.id));
  }
}
