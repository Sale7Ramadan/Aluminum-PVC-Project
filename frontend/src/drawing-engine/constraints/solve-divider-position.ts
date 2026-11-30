import { spanOn } from '../geometry/derive-layout';
import { scaleOffsetTicks } from '../geometry/units';
import { DesignError } from '../model/design-error';
import type { Axis, Extent, Id, Section, Ticks } from '../model/design-v2';

interface DividerPositionRequest {
  readonly axis: Axis;
  readonly subjectId: Id;
  readonly dividerIds: readonly [Id, ...Id[]];
  readonly oldOffset: Ticks;
  readonly previous: Extent;
  readonly next: Extent;
  readonly near: readonly Section[];
  readonly far: readonly Section[];
}

/** Finds the common divider offset for sections sharing the same axis origin and span. */
export function solveDividerPosition(request: DividerPositionRequest): Ticks {
  const { axis, subjectId, dividerIds, oldOffset, previous, next, near, far } = request;
  const newSpan = spanOn(next, axis);
  const required: { id: Id; offset: Ticks }[] = [];

  for (const section of near) {
    const fixed = section.fixedSpan?.[axis];
    if (fixed !== undefined) required.push({ id: section.id, offset: fixed });
  }
  for (const section of far) {
    const fixed = section.fixedSpan?.[axis];
    if (fixed !== undefined) required.push({ id: section.id, offset: newSpan - fixed });
  }

  if (required.length === 0) {
    const offset = scaleOffsetTicks(oldOffset, spanOn(previous, axis), newSpan);
    if (offset <= 0 || offset >= newSpan) throw new DesignError('INVALID_DIVIDER', dividerIds[0]);
    return offset;
  }

  const offset = required[0].offset;
  if (offset <= 0 || offset >= newSpan || required.some(item => item.offset !== offset)) {
    throw new DesignError('CONSTRAINT_CONFLICT', subjectId, [...dividerIds, ...required.map(item => item.id)]);
  }
  return offset;
}
