import type { DesignV2 } from '../model/design-v2';
import { snapshotKey } from '../model/snapshot';

export const MAX_HISTORY_TRANSITIONS = 100;

export interface DesignHistory {
  readonly snapshots: readonly DesignV2[];
  readonly cursor: number;
}

type HistoryResult =
  | { readonly kind: 'applied'; readonly design: DesignV2 }
  | { readonly kind: 'unchanged' | 'rejected' | 'confirmationRequired' };

export function createHistory(design: DesignV2): DesignHistory {
  return { snapshots: [design], cursor: 0 };
}

export function currentDesign(history: DesignHistory): DesignV2 {
  return history.snapshots[history.cursor];
}

export function recordDesign(history: DesignHistory, result: HistoryResult): DesignHistory {
  if (result.kind !== 'applied') return history;
  const current = currentDesign(history);
  if (result.design === current || snapshotKey(result.design) === snapshotKey(current)) return history;

  const start = Math.max(0, history.cursor - MAX_HISTORY_TRANSITIONS + 1);
  const snapshots = [...history.snapshots.slice(start, history.cursor + 1), result.design];
  return { snapshots, cursor: snapshots.length - 1 };
}

export function undo(history: DesignHistory): DesignHistory {
  return history.cursor === 0 ? history : { ...history, cursor: history.cursor - 1 };
}

export function redo(history: DesignHistory): DesignHistory {
  return history.cursor === history.snapshots.length - 1 ? history : { ...history, cursor: history.cursor + 1 };
}
