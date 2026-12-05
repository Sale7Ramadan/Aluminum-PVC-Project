// الهدف: تسجيل العمليات المعتمدة وإدارة معاينة السحب والتراجع والإعادة في جلسة المحرّر.
// Purpose: Record confirmed edits and manage drag previews, undo, and redo in the editor session.

import { createHistory, currentDesign, recordDesign, redo, undo } from '../../drawing-engine/history/design-history';
import type { DesignHistory } from '../../drawing-engine/history/design-history';
import { beginDividerDrag, finishDividerDrag, previewDividerDrag } from '../../drawing-engine/history/divider-drag';
import type { DividerDrag } from '../../drawing-engine/history/divider-drag';
import type { DesignV2, Id, Ticks } from '../../drawing-engine/model/design-v2';
import { collectDrawingSnapGuides } from './drawing-snap-guides';
import type { DrawingSnapGuide } from './drawing-snap-guides';
import { drawingConstraintFeedback } from './drawing-constraint-feedback';
import { applyDrawingDimension } from './drawing-dimension-edit';
import type { DrawingDimensionEdit } from './drawing-dimension-edit';
import type { DrawingAlignmentCommit } from './drawing-alignment';
import type { DrawingAssemblyCommit } from './drawing-assembly-edit';
import type { DrawingRemovalCommit } from './drawing-divider-removal';
import { applyDrawingSpanLock } from './drawing-span-lock';
import type { DrawingSpanLockEdit } from './drawing-span-lock';
import type { DrawingFullSpanCommit } from './drawing-full-span';
import type { DrawingSplitPreview } from './drawing-split';
import type { DrawingTransformCommit } from './drawing-transform';
import type { DrawingTemplateCommit } from './drawing-template-edit';

export interface DrawingDragPreview {
  readonly kind: 'preview';
  readonly atTicks: Ticks;
  readonly toleranceTicks?: Ticks;
}

export type DrawingDragAction =
  | { readonly kind: 'begin'; readonly dividerId: Id }
  | DrawingDragPreview
  | { readonly kind: 'finish' | 'cancel' };

export type DrawingHistoryDirection = 'undo' | 'redo';

export interface DrawingDimensionFeedback {
  readonly edit: DrawingDimensionEdit;
  readonly kind: 'applied' | 'unchanged' | 'rejected';
  readonly text: string;
}

export interface DrawingSpanLockFeedback {
  readonly edit: DrawingSpanLockEdit;
  readonly kind: 'applied' | 'unchanged' | 'rejected';
  readonly text: string;
}

export interface DrawingEditSession {
  readonly history: DesignHistory;
  readonly drag?: {
    readonly engine: DividerDrag;
    readonly guides: ReturnType<typeof collectDrawingSnapGuides>;
    readonly lastRequest?: DrawingDragPreview;
  };
  readonly message?: { readonly kind: 'notice' | 'error'; readonly text: string };
  readonly dimensionFeedback?: DrawingDimensionFeedback;
  readonly spanLockFeedback?: DrawingSpanLockFeedback;
}

export function createDrawingEditSession(design: DesignV2): DrawingEditSession {
  return { history: createHistory(design) };
}

export function displayedDrawing(session: DrawingEditSession): DesignV2 {
  return session.drag?.engine.preview ?? currentDesign(session.history);
}

export function drawingHistoryAvailability({ history, drag }: DrawingEditSession) {
  return {
    undo: !drag && history.cursor > 0,
    redo: !drag && history.cursor < history.snapshots.length - 1,
  };
}

export function changeDrawingHistory(session: DrawingEditSession, direction: DrawingHistoryDirection): DrawingEditSession {
  if (session.drag) return session;
  const history = direction === 'undo' ? undo(session.history) : redo(session.history);
  if (history === session.history) return session;
  return {
    history,
    message: feedback('notice', direction === 'undo' ? 'تم التراجع عن التعديل.' : 'تمت إعادة التعديل.'),
  };
}

export function applyDrawingSplit(session: DrawingEditSession, preview: DrawingSplitPreview): DrawingEditSession {
  return applyPreparedDrawing(session, preview, 'تم تقسيم الخانة.',
    'اتغيّر المخطّط. افتح التقسيم من جديد وشوف القياسات المحدّثة.');
}

export function applyDrawingFullSpan(session: DrawingEditSession, preview: DrawingFullSpanCommit): DrawingEditSession {
  return applyPreparedDrawing(session, preview, 'تمت إضافة القاطع كامل المدى.',
    'اتغيّر المخطّط. افتح أداة القاطع من جديد وراجع المعاينة.');
}

export function applyDrawingAlignment(session: DrawingEditSession, preview: DrawingAlignmentCommit): DrawingEditSession {
  const message = preview.operation === 'link' ? 'تم ربط القواطع.' : 'تم فكّ ارتباط القاطع.';
  return applyPreparedDrawing(session, preview, message, 'اتغيّر المخطّط. افتح أداة الربط من جديد وراجع المعاينة.');
}

export function applyDrawingRemoval(session: DrawingEditSession, preview: DrawingRemovalCommit): DrawingEditSession {
  return applyPreparedDrawing(session, preview, 'تمت إزالة القاطع ودمج الجهتين.',
    'اتغيّر المخطّط. افتح أداة الإزالة من جديد وراجع المعاينة.');
}

export function applyDrawingAssembly(session: DrawingEditSession, preview: DrawingAssemblyCommit): DrawingEditSession {
  const messages = {
    add: 'تم تكوين الخانة.',
    update: 'تم تعديل التجميعة.',
    replace: 'تم استبدال التجميعة.',
    remove: 'تمت إزالة التجميعة.',
  };
  return applyPreparedDrawing(session, preview, messages[preview.intent],
    'اتغيّر المخطّط. افتح نافذة التجميعة من جديد وراجع المعاينة.');
}

export function applyDrawingTransform(session: DrawingEditSession, preview: DrawingTransformCommit): DrawingEditSession {
  const message = preview.operation === 'copy' ? 'تم نسخ القسم إلى الخانة المحدّدة.' : 'تم عكس المخطّط.';
  return applyPreparedDrawing(session, preview, message, 'اتغيّر المخطّط. افتح الأداة من جديد وراجع المعاينة.');
}

export function applyDrawingTemplate(session: DrawingEditSession, preview: DrawingTemplateCommit): DrawingEditSession {
  return applyPreparedDrawing(session, preview, 'تم تطبيق قالب البداية.',
    'اتغيّر المخطّط. افتح قوالب البداية من جديد وراجع المعاينة.');
}

function applyPreparedDrawing(
  session: DrawingEditSession, preview: { readonly base: DesignV2; readonly design: DesignV2 },
  appliedMessage: string, staleMessage: string,
): DrawingEditSession {
  if (session.drag) return session;
  if (currentDesign(session.history) !== preview.base) {
    return { ...session, message: feedback('error', staleMessage) };
  }
  return {
    history: recordDesign(session.history, { kind: 'applied', design: preview.design }),
    message: feedback('notice', appliedMessage),
  };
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
      ? feedback('error', drawingConstraintFeedback(engine.last.error, currentDesign(session.history), drag.guides?.axis, 'drag'))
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

export function changeDrawingDimension(session: DrawingEditSession, edit: DrawingDimensionEdit): DrawingEditSession {
  return changeDrawingDimensions(session, [edit]);
}

/** The dialog's pending dimensions are committed together once every edit is valid. */
export function changeDrawingDimensions(session: DrawingEditSession, edits: readonly DrawingDimensionEdit[]): DrawingEditSession {
  if (session.drag || edits.length === 0) return session;
  let design = currentDesign(session.history);
  let applied: DrawingDimensionEdit | undefined;
  for (const edit of edits) {
    const result = applyDrawingDimension(design, edit);
    if (result.kind === 'rejected') {
      return { history: session.history, dimensionFeedback: { edit, kind: 'rejected', text: result.message } };
    }
    if (result.kind === 'applied') {
      design = result.design;
      applied = edit;
    }
  }
  if (!applied) {
    return {
      history: session.history,
      dimensionFeedback: { edit: edits[edits.length - 1], kind: 'unchanged', text: 'القياس مطابق للقيمة الحالية.' },
    };
  }
  return {
    history: recordDesign(session.history, { kind: 'applied', design }),
    dimensionFeedback: { edit: applied, kind: 'applied', text: 'تم تطبيق القياس.' },
  };
}

export function changeDrawingSpanLock(session: DrawingEditSession, edit: DrawingSpanLockEdit): DrawingEditSession {
  if (session.drag) return session;
  const result = applyDrawingSpanLock(currentDesign(session.history), edit);
  const dimension = edit.field === 'width' ? 'العرض' : 'الارتفاع';
  const text = result.kind === 'rejected' ? result.message
    : result.kind === 'unchanged' ? (edit.locked ? `${dimension} مثبّت أصلاً.` : `${dimension} غير مثبّت.`)
    : edit.locked ? `تم تثبيت ${dimension} عند قياسه الحالي.` : `تم فكّ تثبيت ${dimension}.`;
  return {
    history: recordDesign(session.history, result),
    spanLockFeedback: { edit, kind: result.kind, text },
  };
}

function feedback(kind: 'error' | 'notice', text: string) {
  return { kind, text };
}
