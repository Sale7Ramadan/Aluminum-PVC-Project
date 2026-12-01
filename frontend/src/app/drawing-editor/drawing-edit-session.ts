// الهدف: ربط معاينات السحب والالتقاط بسجل المحرّك وعرض نتائجها بالعربية.
// Purpose: Connect drag and snap previews to engine history and expose Arabic feedback.

import { createHistory, currentDesign } from '../../drawing-engine/history/design-history';
import type { DesignHistory } from '../../drawing-engine/history/design-history';
import { beginDividerDrag, finishDividerDrag, previewDividerDrag } from '../../drawing-engine/history/divider-drag';
import type { DividerDrag } from '../../drawing-engine/history/divider-drag';
import type { DesignErrorCode } from '../../drawing-engine/model/design-error';
import type { DesignV2, Id, Ticks } from '../../drawing-engine/model/design-v2';
import { collectDrawingSnapGuides } from './drawing-snap-guides';
import type { DrawingSnapGuide } from './drawing-snap-guides';

export interface DrawingDragPreview {
  readonly kind: 'preview';
  readonly atTicks: Ticks;
  readonly toleranceTicks?: Ticks;
}

export type DrawingDragAction =
  | { readonly kind: 'begin'; readonly dividerId: Id }
  | DrawingDragPreview
  | { readonly kind: 'finish' | 'cancel' };

export interface DrawingEditSession {
  readonly history: DesignHistory;
  readonly drag?: {
    readonly engine: DividerDrag;
    readonly guides: ReturnType<typeof collectDrawingSnapGuides>;
    readonly lastRequest?: DrawingDragPreview;
  };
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

export function displayedSnapGuide(session: DrawingEditSession): DrawingSnapGuide | null {
  const drag = session.drag;
  const result = drag?.engine.last;
  if (!drag?.guides || !result || result.kind === 'rejected' || !result.target) return null;
  return { id: result.target.id, axis: drag.guides.axis, atTicks: result.target.atTicks };
}

export function changeDrawingDrag(session: DrawingEditSession, action: DrawingDragAction): DrawingEditSession {
  if (action.kind === 'begin') {
    if (session.drag) return session;
    const engine = beginDividerDrag(session.history, action.dividerId);
    return {
      history: session.history,
      drag: { engine, guides: collectDrawingSnapGuides(engine.preview, action.dividerId) },
    };
  }

  const drag = session.drag;
  if (!drag) return session;

  if (action.kind === 'preview') {
    const previous = drag.lastRequest;
    if (previous && action.atTicks === previous.atTicks && action.toleranceTicks === previous.toleranceTicks) return session;
    const snapping = action.toleranceTicks !== undefined && drag.guides?.targets.length
      ? { targets: drag.guides.targets, toleranceTicks: action.toleranceTicks }
      : undefined;
    const engine = previewDividerDrag(drag.engine, action.atTicks, snapping);
    const message = engine.last?.kind === 'rejected'
      ? feedback('error', errors[engine.last.error.code] ?? 'لا يمكن تحريك القاطع إلى هذا الموضع.')
      : undefined;
    return { history: session.history, drag: { ...drag, engine, lastRequest: action }, message };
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
