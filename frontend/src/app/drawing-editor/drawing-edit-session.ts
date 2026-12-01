// الهدف: ربط معاينات السحب بسجل المحرّك وعرض نتائجها بالعربية.
// Purpose: Connect divider drag previews to engine history and expose Arabic feedback.

import { createHistory, currentDesign } from '../../drawing-engine/history/design-history';
import type { DesignHistory } from '../../drawing-engine/history/design-history';
import { beginDividerDrag, finishDividerDrag, previewDividerDrag } from '../../drawing-engine/history/divider-drag';
import type { DividerDrag } from '../../drawing-engine/history/divider-drag';
import type { DesignErrorCode } from '../../drawing-engine/model/design-error';
import type { DesignV2, Id, Ticks } from '../../drawing-engine/model/design-v2';

export type DrawingDragAction =
  | { readonly kind: 'begin'; readonly dividerId: Id }
  | { readonly kind: 'preview'; readonly atTicks: Ticks }
  | { readonly kind: 'finish' | 'cancel' };

export interface DrawingEditSession {
  readonly history: DesignHistory;
  readonly drag?: { readonly engine: DividerDrag; readonly atTicks?: Ticks };
  readonly message?: { readonly kind: 'notice' | 'error'; readonly text: string };
}

const errors: Partial<Record<DesignErrorCode, string>> = {
  INVALID_DIVIDER: 'الموضع خارج المجال المتاح للقاطع.',
  INVALID_MOVE_TARGET: 'تعذّر تحديد قاطع قابل للتحريك.',
  INVALID_FIXED_SPAN: 'يتعارض الموضع مع قياس مثبّت.',
  CONSTRAINT_CONFLICT: 'يتعارض الموضع مع قياس مثبّت أو قيد هندسي.',
  INVALID_ALIGNMENT: 'يتعارض الموضع مع محاذاة القواطع.',
  INVALID_ASSEMBLY: 'الموضع غير مناسب لأبعاد التجميعة.',
};

export function createDrawingEditSession(design: DesignV2): DrawingEditSession {
  return { history: createHistory(design) };
}

export function displayedDrawing(session: DrawingEditSession): DesignV2 {
  return session.drag?.engine.preview ?? currentDesign(session.history);
}

export function changeDrawingDrag(session: DrawingEditSession, action: DrawingDragAction): DrawingEditSession {
  if (action.kind === 'begin') {
    return session.drag ? session : { history: session.history, drag: { engine: beginDividerDrag(session.history, action.dividerId) } };
  }

  const drag = session.drag;
  if (!drag) return session;

  if (action.kind === 'preview') {
    if (action.atTicks === drag.atTicks) return session;
    const engine = previewDividerDrag(drag.engine, action.atTicks);
    const message = engine.last?.kind === 'rejected'
      ? feedback('error', errors[engine.last.error.code] ?? 'لا يمكن تحريك القاطع إلى هذا الموضع.')
      : undefined;
    return { history: session.history, drag: { engine, atTicks: action.atTicks }, message };
  }

  const commit = action.kind === 'finish';
  const history = finishDividerDrag(session.history, drag.engine, commit);
  if (!commit) return { history, message: feedback('notice', 'أُلغي السحب وعاد المخطط إلى موضعه السابق.') };
  if (drag.engine.last?.kind === 'rejected') {
    return { history, message: session.message };
  }
  return history === session.history ? { history } : { history, message: feedback('notice', 'تم تحريك القاطع.') };
}

function feedback(kind: 'error' | 'notice', text: string) {
  return { kind, text };
}
