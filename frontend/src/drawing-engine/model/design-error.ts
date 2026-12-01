import type { Id } from './design-v2';

export type DesignErrorCode =
  | 'INVALID_CONTRACT'
  | 'UNSUPPORTED_VERSION'
  | 'LIMIT_EXCEEDED'
  | 'INVALID_FRAME'
  | 'INVALID_SPLIT'
  | 'INVALID_DIVIDER'
  | 'DUPLICATE_ID'
  | 'INVALID_FIXED_SPAN'
  | 'INVALID_ALIGNMENT'
  | 'INVALID_ASSEMBLY'
  | 'INVALID_LEGACY'
  | 'INVALID_SPLIT_TARGET'
  | 'INVALID_SPLIT_COUNT'
  | 'INVALID_MOVE_TARGET'
  | 'INVALID_RESIZE_TARGET'
  | 'CONSTRAINT_CONFLICT'
  | 'STALE_CONFIRMATION'
  | 'INVALID_REMOVE_TARGET'
  | 'INVALID_COPY_TARGET'
  | 'INVALID_FULL_SPAN';

export class DesignError extends Error {
  constructor(
    readonly code: DesignErrorCode,
    readonly elementId?: Id,
    readonly relatedElementIds?: readonly Id[],
  ) {
    super(elementId === undefined ? code : `${code}: ${elementId}`);
    this.name = 'DesignError';
  }
}

export function registerId(ids: Set<Id>, id: Id): void {
  if (!/\P{White_Space}/u.test(id)) throw new DesignError('INVALID_CONTRACT');
  if (ids.has(id)) throw new DesignError('DUPLICATE_ID', id);
  ids.add(id);
}
