import { DesignError } from '../model/design-error';
import type { Axis, Extent, Id, Section, Ticks } from '../model/design-v2';
import { spanOn } from './derive-layout';
import { scaleOffsetTicks } from './units';

export function extentWithSpan(extent: Extent, axis: Axis, span: Ticks): Extent {
  return axis === 'x'
    ? { widthTicks: span, heightTicks: extent.heightTicks }
    : { widthTicks: extent.widthTicks, heightTicks: span };
}

/** Finds a configured leaf or a split containing a divider that cannot be scaled. */
export function findUnscalableSection(section: Section, linkedDividerIds?: ReadonlySet<Id>): Id | undefined {
  if (section.kind === 'leaf') return section.assembly === null ? undefined : section.id;
  if (linkedDividerIds && section.dividers.some(divider => linkedDividerIds.has(divider.id))) return section.id;

  for (const child of section.children) {
    const blocked = findUnscalableSection(child, linkedDividerIds);
    if (blocked !== undefined) return blocked;
  }
  return undefined;
}

/** Scales the offsets in a validated subtree between positive extents. */
export function scaleSection(section: Section, previous: Extent, next: Extent): Section {
  if (section.kind === 'leaf' ||
      (previous.widthTicks === next.widthTicks && previous.heightTicks === next.heightTicks)) return section;

  const { axis } = section;
  const oldSpan = spanOn(previous, axis);
  const newSpan = spanOn(next, axis);
  let lastOffset = 0;
  const dividers = oldSpan === newSpan ? section.dividers : section.dividers.map(divider => {
    const offsetTicks = scaleOffsetTicks(divider.offsetTicks, oldSpan, newSpan);
    if (offsetTicks <= lastOffset || offsetTicks >= newSpan) {
      throw new DesignError('INVALID_DIVIDER', divider.id);
    }
    lastOffset = offsetTicks;
    return offsetTicks === divider.offsetTicks ? divider : { ...divider, offsetTicks };
  });

  // Children receive the spans between the already-rounded boundaries of their parent.
  let oldStart = 0;
  let newStart = 0;
  const children = section.children.map((child, index) => {
    const oldEnd = section.dividers[index]?.offsetTicks ?? oldSpan;
    const newEnd = dividers[index]?.offsetTicks ?? newSpan;
    const oldExtent = extentWithSpan(previous, axis, oldEnd - oldStart);
    const newExtent = extentWithSpan(next, axis, newEnd - newStart);
    oldStart = oldEnd;
    newStart = newEnd;
    return scaleSection(child, oldExtent, newExtent);
  });

  const sameDividers = dividers.every((divider, index) => divider === section.dividers[index]);
  const sameChildren = children.every((child, index) => child === section.children[index]);
  if (sameDividers && sameChildren) return section;

  return {
    ...section,
    dividers: sameDividers ? section.dividers : dividers,
    children: sameChildren ? section.children : children,
  };
}
