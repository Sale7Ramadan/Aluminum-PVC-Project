import type { DesignV2, Id, Ticks } from '../model/design-v2';
import { moveDivider } from '../operations/move-divider';
import { snapDivider } from '../operations/snap-divider';
import type { SnapDividerCommand, SnapDividerResult } from '../operations/snap-divider';
import { currentDesign, recordDesign } from './design-history';
import type { DesignHistory } from './design-history';

export interface DividerDrag {
  readonly history: DesignHistory;
  readonly dividerId: Id;
  readonly preview: DesignV2;
  readonly last?: SnapDividerResult;
}

export function beginDividerDrag(history: DesignHistory, dividerId: Id): DividerDrag {
  return { history, dividerId, preview: currentDesign(history) };
}

/** Every move starts from the original snapshot rather than the previous preview. */
export function previewDividerDrag(
  drag: DividerDrag, atTicks: Ticks, snap?: Pick<SnapDividerCommand, 'toleranceTicks' | 'targets'>,
): DividerDrag {
  const base = currentDesign(drag.history);
  const position = { dividerId: drag.dividerId, atTicks };
  const last = snap ? snapDivider(base, { ...position, ...snap }) : moveDivider(base, position);
  const preview = last.kind === 'applied' ? last.design : last.kind === 'unchanged' ? base : drag.preview;
  return { ...drag, last, preview };
}

/** An invalid final move, cancellation, or stale session leaves the current history intact. */
export function finishDividerDrag(history: DesignHistory, drag: DividerDrag, commit: boolean): DesignHistory {
  return commit && history === drag.history && drag.last ? recordDesign(history, drag.last) : history;
}
