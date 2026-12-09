// الهدف: عرض الرسم المعتمد وتحرير مسودات V2 وحفظها على الخادم مع نسخة استرداد محلية.
// Purpose: Show the approved drawing and edit V2 drafts with server saves and local recovery.

import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, effect, inject, signal, untracked, viewChild } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, combineLatest, firstValueFrom, map, Observable, of, startWith, Subject, switchMap } from 'rxjs';
import { apiError, WorkshopApi } from '../api';
import { Icon } from '../icon';
import { Modal } from '../modal';
import type { ProjectDetails, SavedDrawingDraft } from '../models';
import { validateDesign } from '../../drawing-engine/constraints/validate-design';
import { deriveOpeningLayout } from '../../drawing-engine/geometry/derive-opening-layout';
import { TICKS_PER_CM } from '../../drawing-engine/geometry/units';
import { DesignError } from '../../drawing-engine/model/design-error';
import type { DesignV2 } from '../../drawing-engine/model/design-v2';
import { readItemDrawing } from '../../drawing-engine/serialization/legacy-item-drawing';
import { readLayout } from '../../drawing-engine/serialization/layout-codec';
import { DrawingSvg } from './drawing-svg';
import { DrawingWorkspace } from './drawing-workspace';
import {
  createDrawingDraftId, DrawingDraftConflict, isDrawingDraftId, markDrawingDraftUploaded,
  readDrawingDraft, sameDrawingDesign, writeDrawingDraft,
} from './persistence/drawing-draft-store';

type DraftStatus = 'empty' | 'saving' | 'saved' | 'unavailable' | 'failed' | 'conflict';

interface DraftSession {
  readonly projectId: number;
  readonly itemId: number | null;
  draftId: string;
  localId: string;
  revision: number;
  serverRevision?: number;
  readonly savingOnServer: WritableSignal<boolean>;
  readonly serverDesign: WritableSignal<DesignV2 | null>;
  readonly serverError: WritableSignal<string>;
  readonly serverConflict: WritableSignal<boolean>;
  saved: DesignV2;
  readonly latest: WritableSignal<DesignV2>;
  // The last snapshot explicitly saved in this editor session, or the opening snapshot.
  readonly confirmed: WritableSignal<DesignV2>;
  readonly status: WritableSignal<DraftStatus>;
  pending?: Promise<void>;
  copyId?: string;
}

interface DrawingLeavePrompt {
  readonly draft: DraftSession;
  readonly respond: (leave: boolean) => void;
  readonly saving: WritableSignal<boolean>;
  readonly failed: WritableSignal<boolean>;
}

type ProjectDrawingState =
  | { kind: 'loading' }
  | { kind: 'ready'; projectTitle?: string; layout: ReturnType<typeof createInitialLayout>; draft: DraftSession; itemName?: string }
  | { kind: 'approved'; projectId: number; projectTitle: string; item: ProjectDetails['items'][number];
      geometry: ReturnType<typeof readItemDrawing>['geometry']; openings: ReturnType<typeof deriveOpeningLayout> }
  | { kind: 'error'; message: string; projectId?: number };

function createInitialLayout() {
  const design: DesignV2 = {
    schemaVersion: 2,
    unit: 'mm',
    kind: 'window',
    extent: { widthTicks: 100 * TICKS_PER_CM, heightTicks: 100 * TICKS_PER_CM },
    root: { id: 'frame', kind: 'leaf', assembly: null },
    alignmentGroups: [],
  };
  return { design, geometry: validateDesign(design) };
}

function itemDrawingError(error: DesignError): string {
  return error.code === 'LIMIT_EXCEEDED'
    ? 'تقسيمات هالقطعة أكثر من سعة محرّر الرسم. ارجع للمشروع واضغط على اسم القطعة لتعدّلها بالمحرّر الحالي.'
    : 'تعذّر فتح رسم القطعة. ارجع للمشروع واضغط على اسمها لمراجعة تقسيماتها.';
}

function openApprovedDrawing({ project, items }: ProjectDetails, itemId: number): ProjectDrawingState {
  const projectId = project.id;
  const item = items.find(candidate => candidate.id === itemId);
  if (!item) return { kind: 'error', projectId, message: 'ما لقينا القطعة ضمن المشروع.' };
  try {
    const { design, geometry } = readItemDrawing(JSON.stringify(item.layoutJson), item);
    return { kind: 'approved', projectId, projectTitle: project.title, item, geometry,
      openings: deriveOpeningLayout(design.root, geometry) };
  } catch (error) {
    if (!(error instanceof DesignError)) throw error;
    return { kind: 'error', projectId, message: itemDrawingError(error) };
  }
}

async function openProjectDrawing(
  projectId: number, project: ProjectDetails | null, routeItemId: number | null, draftId: string,
  remote: SavedDrawingDraft | undefined, source: 'local' | 'server' | null, loadError?: string,
): Promise<ProjectDrawingState> {
  const stored = await readDrawingDraft({ projectId, draftId }).catch(() => null);
  if (source === 'server' && !remote) {
    return { kind: 'error', projectId, message: loadError ?? 'المسودة غير موجودة على الخادم.' };
  }
  if (source === 'local' && !stored) {
    return { kind: 'error', projectId, message: 'تعذّر فتح نسخة المسودة على هالمتصفّح.' };
  }
  if (!project && !stored && !remote) {
    const message = stored === null ? 'تعذّر تحميل المشروع وقراءة المسودة من هالمتصفّح.'
      : loadError ?? 'تعذّر تحميل المشروع.';
    return { kind: 'error', projectId, message };
  }
  const useRemote = !!remote && source !== 'local';
  const local = useRemote ? undefined : stored;
  const itemId = useRemote ? remote.itemId : local ? local.itemId : routeItemId;
  const item = project?.items.find(candidate => candidate.id === itemId);
  if (!useRemote && !local && !item && (itemId !== null || draftId.startsWith('item-'))) {
    return { kind: 'error', projectId, message: 'ما لقينا القطعة أو مسودتها ضمن المشروع.' };
  }

  try {
    const restored = useRemote ? readLayout(JSON.stringify(remote.design)) : local && readLayout(local.designJson);
    if (restored && restored.schemaVersion !== 2) throw new DesignError('UNSUPPORTED_VERSION');
    const layout = restored || (item ? readItemDrawing(JSON.stringify(item.layoutJson), item) : createInitialLayout());
    // A different local recovery snapshot stays available from the project list.
    const preserveLocal = useRemote && !!stored && !stored.uploaded;
    return {
      kind: 'ready', projectTitle: project?.project.title, layout, itemName: item?.itemName,
      draft: {
        projectId, itemId: project && !item ? null : itemId, draftId,
        localId: preserveLocal ? createDrawingDraftId() : draftId,
        revision: preserveLocal ? 0 : stored?.revision ?? 0,
        serverRevision: useRemote ? remote.revision : local?.serverRevision,
        savingOnServer: signal(false), serverDesign: signal(useRemote ? layout.design : null),
        serverError: signal(''), serverConflict: signal(false),
        saved: layout.design, latest: signal(layout.design), confirmed: signal(layout.design),
        status: signal<DraftStatus>(local ? 'saved' : stored === null ? 'unavailable' : 'empty'),
      },
    };
  } catch (error) {
    if (!(error instanceof DesignError)) throw error;
    if (stored) return { kind: 'error', projectId, message: 'تعذّر قراءة المسودة المحفوظة على هالمتصفّح.' };
    return { kind: 'error', projectId, message: itemDrawingError(error) };
  }
}

@Component({
  imports: [DrawingSvg, DrawingWorkspace, Icon, Modal, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:beforeunload)': 'warnBeforeUnload($event)' },
  template: `
    <main class="workspace drawing-page">
      @let drawing = state();
      @if (drawing.kind === 'ready') {
        @let draft = drawing.draft;
        @let status = draft.status();
        <header class="editor-header">
          <div class="editor-summary">
            <h1>{{ drawing.itemName ? 'مسودة تعديل رسم ' + drawing.itemName : draft.itemId !== null ? 'مسودة تعديل قطعة' : 'مسودة تصميم جديد' }}</h1>
            <p>{{ drawing.projectTitle ?? ('المشروع رقم ' + draft.projectId) }} · المشاهدة من الداخل</p>
          </div>
          <div class="editor-actions">
            <a class="btn back-link" [routerLink]="['/projects', draft.projectId]">
              <workshop-icon class="back-arrow" name="arrow"/> رجوع للمشروع
            </a>
            <button class="btn btn-primary save-draft" type="button" [disabled]="!canSaveDraft(draft)" (click)="saveDraft(draft)">
              {{ draft.savingOnServer() ? 'جارٍ حفظ المسودة…' : 'حفظ المسودة' }}
            </button>
          </div>
          <div class="draft-notice editor-status" [class.server-saved]="draft.serverDesign() === draft.latest() && !draft.serverError()"
            [class.draft-warning]="!!draft.serverError() || status === 'failed' || status === 'conflict' || status === 'unavailable'">
            <p role="status">
              @if (draft.savingOnServer()) { جارٍ حفظ المسودة على الخادم… }
              @else if (draft.serverError()) { {{ draft.serverError() }} }
              @else if (draft.serverDesign() === draft.latest()) { المسودة محفوظة على الخادم. }
              @else {
                @switch (status) {
                  @case ('empty') { التعديلات بتنحفظ تلقائياً كمسودة على هالمتصفّح. }
                  @case ('saving') { جارٍ حفظ المسودة على هالمتصفّح… }
                  @case ('saved') {
                    @if (draft.copyId) { انحفظت نسخة مستقلة على هالمتصفّح. }
                    @else { المسودة محفوظة على هالمتصفّح. اضغط «حفظ المسودة» لتفتحها من جهاز آخر. }
                  }
                  @case ('unavailable') { تعذّر تحميل المسودة من هالمتصفّح. }
                  @case ('failed') { تعذّر حفظ التعديلات على هالمتصفّح. جرّب تحفظ مرة ثانية قبل ما تطلع. }
                  @case ('conflict') { تغيّرت المسودة بتبويب ثاني. احفظ شغلك بنسخة مستقلة لتحافظ على النسختين. }
                }
              }
            </p>
            @if (draft.serverConflict() && !draft.savingOnServer()) {
              <button type="button" class="btn btn-sm" (click)="openLatest(draft)">فتح النسخة الأحدث</button>
            }
            @if (status === 'failed' || (draft.serverError() && !draft.serverConflict())) {
              <button type="button" class="btn btn-sm" (click)="saveDraft(draft)">إعادة محاولة الحفظ</button>
            }
            @if ((status === 'conflict' || draft.serverConflict()) && !draft.savingOnServer()) {
              <button type="button" class="btn btn-sm" (click)="saveCopy(draft)">حفظ نسخة مستقلة</button>
            }
            @if (status === 'saved' && draft.copyId) {
              <a class="btn btn-sm" [routerLink]="['/projects', draft.projectId, 'drawing', 'drafts', draft.copyId]">فتح النسخة</a>
            }
          </div>
        </header>
        @if (drawing.itemName) {
          <p class="draft-identity">الرسم المعتمد وسعر القطعة محفوظان بالمشروع. تعديلاتك تُحفظ بالمسودة.</p>
        }
        <workshop-drawing-workspace [initialLayout]="drawing.layout"/>
      } @else if (drawing.kind === 'approved') {
        <header class="editor-header">
          <div class="editor-summary">
            <h1>الرسم المعتمد · {{ drawing.item.itemName }}</h1>
            <p>{{ drawing.projectTitle }} · المشاهدة من الداخل</p>
          </div>
          <div class="editor-actions">
            <a class="btn back-link" [routerLink]="['/projects', drawing.projectId]">
              <workshop-icon class="back-arrow" name="arrow"/> رجوع للمشروع
            </a>
          </div>
        </header>
        <p class="draft-notice">هالرسم هو النسخة المحفوظة للقطعة بالمشروع. القياسات <bdi>{{ drawing.item.widthCm }} × {{ drawing.item.heightCm }}</bdi> سم.</p>
        <workshop-drawing-svg class="approved-drawing" [previewOnly]="true" [geometry]="drawing.geometry" [openings]="drawing.openings"/>
      } @else if (drawing.kind === 'loading') {
        <p class="plain-state" role="status">جارٍ تحميل المشروع…</p>
      } @else {
        @if (drawing.projectId; as projectId) {
          <a class="back-link" [routerLink]="['/projects', projectId]">
            <workshop-icon class="back-arrow" name="arrow"/> رجوع للمشروع
          </a>
        } @else {
          <a class="back-link" routerLink="/projects"><workshop-icon class="back-arrow" name="arrow"/> المشاريع</a>
        }
        <p class="alert alert-error" role="alert">{{ drawing.message }}</p>
      }
    </main>
    @if (leavePrompt(); as prompt) {
      <workshop-modal class="draft-leave-dialog" title="حفظ المسودة قبل الخروج" titleId="drawing-draft-leave-title"
        [busy]="prompt.saving()" (closed)="prompt.respond(false)">
        <p>بدك تغادر محرّر الرسم؟ احفظ المسودة على الخادم لتكمّلها من قائمة القطع على أي جهاز.</p>
        @if (prompt.failed() || prompt.draft.status() === 'conflict' || prompt.draft.serverConflict()) {
          <p class="alert alert-error draft-leave-error" role="alert">
            @if (prompt.draft.status() === 'conflict' || prompt.draft.serverConflict()) {
              في نسخة أحدث من المسودة. فيك تتابع التعديل وتحفظ نسخة مستقلة.
            } @else {
              تعذّر حفظ آخر التعديلات. فيك تعيد المحاولة أو ترجع تكمّل على الرسم.
            }
          </p>
        }
        <div class="modal-action">
          <button type="button" class="btn btn-outline" autofocus [disabled]="prompt.saving()"
            (click)="prompt.respond(false)">متابعة التعديل</button>
          <button type="button" class="btn btn-primary" [disabled]="prompt.saving() || prompt.draft.savingOnServer() || prompt.draft.serverConflict()"
            (click)="saveAndLeave(prompt)">{{ prompt.saving() ? 'جارٍ حفظ المسودة…' : 'حفظ المسودة والخروج' }}</button>
          @if (prompt.failed()) {
            <button type="button" class="btn btn-outline" [disabled]="prompt.saving()" (click)="saveLocalAndLeave(prompt)">حفظ على هذا الجهاز والخروج</button>
          }
        </div>
        @if (prompt.failed() || prompt.draft.status() === 'conflict' || prompt.draft.serverConflict()) {
          <button type="button" class="btn btn-ghost danger-action draft-leave-discard" [disabled]="prompt.saving()"
            (click)="prompt.respond(true)">الخروج دون حفظ آخر التعديلات</button>
        }
      </workshop-modal>
    }
  `,
  styles: `
    .drawing-page {
      max-inline-size: 100rem;
      padding: clamp(0.75rem, 2.25vw, 2rem);
    }
    .editor-header {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 19rem) auto;
      grid-template-areas: "summary status actions";
      align-items: center;
      gap: 0.6rem 1.1rem;
      padding: 0.9rem 1rem;
      margin-block-end: 0.65rem;
      border-radius: 0.8rem;
      background: #162e43;
      color: #f7faff;
    }
    .editor-summary { grid-area: summary; min-inline-size: 0; overflow-wrap: anywhere; }
    .editor-summary h1 { margin: 0; font-size: clamp(1rem, 1.65vw, 1.4rem); font-weight: 800; line-height: 1.45; }
    .editor-summary p { margin: 0.16rem 0 0; color: #d1e0ec; font-size: 0.82rem; }
    .editor-actions { grid-area: actions; display: flex; flex-wrap: wrap; gap: 0.45rem; }
    .editor-actions .btn { margin: 0; min-block-size: 2.65rem; padding-inline: 0.65rem; white-space: nowrap; }
    .editor-actions .back-link { border-color: #4a6175; background: #243f56; color: #f7faff; }
    .editor-actions .back-link:hover { background: #34546c; }
    .editor-actions .save-draft { border-color: #14795d; background: #0d7256; color: white; }
    .editor-actions .save-draft:enabled:hover { background: #106048; }
    .editor-actions .save-draft:disabled { border-color: #4a6175; background: #243f56; color: #a9bbc9; }
    .editor-header :is(.btn, a):focus-visible { outline-color: #a9d5f1; }
    .editor-header .editor-status {
      grid-area: status;
      min-inline-size: 0;
      margin: 0;
      padding: 0;
      border: 0;
      background: transparent;
      color: #e1edf5;
      font-size: 0.8rem;
      line-height: 1.45;
    }
    .editor-status p { display: flex; align-items: baseline; gap: 0.45rem; }
    .editor-status p::before {
      content: '';
      flex: 0 0 0.45rem;
      block-size: 0.45rem;
      border-radius: 50%;
      background: #92a9be;
    }
    .editor-status.server-saved p::before { background: #78d3a6; }
    .editor-header .editor-status.draft-warning { color: #ffe0a5; }
    .editor-status.draft-warning p::before { background: #ffc46f; }
    .editor-status .btn { min-block-size: 2.35rem; border-color: #4a6175; background: #243f56; color: #f7faff; }
    .editor-status .btn:hover { background: #34546c; }
    @media (max-width: 850px) {
      .editor-header {
        grid-template-columns: minmax(0, 1fr) auto;
        grid-template-areas: "summary actions" "status status";
      }
    }
    @media (max-width: 520px) {
      .editor-header {
        grid-template-columns: minmax(0, 1fr);
        grid-template-areas: "summary" "actions" "status";
      }
      .editor-actions .btn { min-block-size: 2.75rem; }
    }
    .draft-notice {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
      margin-block-end: 1rem;
      padding: 0.7rem 0.9rem;
      border-inline-start: 3px solid #276580;
      border-radius: 0.45rem;
      background: #eaf3fa;
      color: #20495d;
    }
    .draft-notice p { margin: 0; }
    .draft-identity { margin-block: 0.5rem 0.75rem; color: var(--muted); font-size: 0.85rem; }
    .save-draft { flex-shrink: 0; }
    .approved-drawing { display: block; }
    .draft-warning {
      border-color: #a37219;
      background: #fff8e6;
      color: #62420b;
    }
    .draft-leave-error { margin-block-start: 0.85rem; }
    .draft-leave-discard { display: block; margin-block-start: 0.35rem; margin-inline-start: auto; }
  `,
})
export class ProjectDrawing {
  private readonly api = inject(WorkshopApi);
  private readonly route = inject(ActivatedRoute);
  private readonly workspace = viewChild(DrawingWorkspace);
  private readonly reload = new Subject<{ projectId: number; draftId: string }>();
  protected readonly leavePrompt = signal<DrawingLeavePrompt | null>(null);

  protected readonly state = toSignal(combineLatest([
    this.route.paramMap, this.route.queryParamMap, this.reload.pipe(startWith(null)),
  ]).pipe(
    switchMap(([params, query, reloadServer]) => {
      const id = Number(params.get('id'));
      if (!Number.isSafeInteger(id) || id < 1) {
        return of<ProjectDrawingState>({ kind: 'error', message: 'رقم المشروع غير صالح.' });
      }
      const itemParam = params.get('itemId');
      const itemId = itemParam === null ? null : Number(itemParam);
      if (itemId !== null && (!Number.isSafeInteger(itemId) || itemId < 1)) {
        return of<ProjectDrawingState>({ kind: 'error', projectId: id, message: 'رقم القطعة غير صالح.' });
      }
      if (this.route.snapshot.data['approvedDrawing'] && itemId !== null) {
        return this.api.project(id).pipe(
          map(record => openApprovedDrawing(record, itemId)),
          catchError((error: unknown) => of<ProjectDrawingState>({ kind: 'error', projectId: id, message: apiError(error) })),
          startWith({ kind: 'loading' } as const),
        );
      }
      const draftId = itemId !== null ? `item-${itemId}` : params.get('draftId');
      if (!draftId || !isDrawingDraftId(draftId)) {
        return of<ProjectDrawingState>({ kind: 'error', projectId: id, message: 'معرّف المسودة غير صالح.' });
      }
      const forceServer = reloadServer?.projectId === id && reloadServer.draftId === draftId;
      const source = forceServer || query.get('source') === 'server' ? 'server' :
        query.get('source') === 'local' ? 'local' : null;
      return combineLatest([
        this.api.project(id).pipe(catchError((error: unknown) => {
          if (!(error instanceof HttpErrorResponse) || (error.status !== 0 && error.status < 500)) throw error;
          return of(null);
        })),
        source === 'local' ? of(undefined) : this.api.drawingDraft(id, draftId).pipe(
          catchError((error: unknown) => {
            if (error instanceof HttpErrorResponse && error.status === 404) return of(undefined);
            if (source !== 'server' && error instanceof HttpErrorResponse &&
                (error.status === 0 || error.status >= 500)) return of(undefined);
            throw error;
          }),
        ),
      ]).pipe(
        switchMap(([project, remote]) => openProjectDrawing(id, project, itemId, draftId, remote, source)),
        catchError((error: unknown) => of<ProjectDrawingState>({ kind: 'error', projectId: id, message: apiError(error) })),
        startWith({ kind: 'loading' } as const),
      );
    }),
  ), { initialValue: { kind: 'loading' } as const });

  constructor() {
    effect(() => {
      const drawing = this.state();
      const workspace = this.workspace();
      if (drawing.kind !== 'ready' || workspace?.initialLayout() !== drawing.layout) return;
      const design = workspace.committedDesign();
      untracked(() => this.queueSave(drawing.draft, design));
    });
  }

  confirmLeave(nextUrl: string): boolean | Observable<boolean> {
    const drawing = this.state();
    const design = this.workspace()?.committedDesign();
    if (drawing.kind !== 'ready' || !design) return true;
    const { draft } = drawing;
    const unsaved = this.hasUnsavedChanges();
    if (!unsaved && (design === draft.confirmed() ||
        (draft.copyId && nextUrl === `/projects/${draft.projectId}/drawing/drafts/${draft.copyId}`))) return true;

    return new Observable<boolean>(subscriber => {
      const prompt: DrawingLeavePrompt = {
        draft, saving: signal(false), failed: signal(false),
        respond: leave => {
          subscriber.next(leave);
          subscriber.complete();
        },
      };
      this.leavePrompt.set(prompt);
      return () => {
        if (this.leavePrompt() === prompt) this.leavePrompt.set(null);
      };
    });
  }

  protected async saveAndLeave(prompt: DrawingLeavePrompt): Promise<void> {
    const design = this.workspace()?.committedDesign();
    if (!design || prompt.saving()) return;
    prompt.saving.set(true);
    prompt.failed.set(false);
    const saved = await this.saveDraft(prompt.draft);
    if (this.leavePrompt() !== prompt) return;
    prompt.saving.set(false);
    if (!saved) prompt.failed.set(true);
    else prompt.respond(true);
  }

  protected async saveLocalAndLeave(prompt: DrawingLeavePrompt): Promise<void> {
    const design = this.workspace()?.committedDesign();
    if (!design || prompt.saving()) return;
    prompt.saving.set(true);
    await this.queueSave(prompt.draft, design, true);
    if (this.leavePrompt() !== prompt) return;
    prompt.saving.set(false);
    if (this.hasUnsavedChanges()) prompt.failed.set(true);
    else prompt.respond(true);
  }

  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (!this.hasUnsavedChanges()) return;
    event.preventDefault();
    event.returnValue = true;
  }

  protected canSaveDraft(draft: DraftSession): boolean {
    return draft.latest() !== draft.serverDesign() && !draft.savingOnServer() && !draft.serverConflict();
  }

  protected async saveDraft(draft: DraftSession): Promise<boolean> {
    const design = this.workspace()?.committedDesign();
    if (!design || draft.savingOnServer() || draft.serverConflict()) return false;
    draft.savingOnServer.set(true);
    draft.serverError.set('');
    void this.queueSave(draft, design, true);
    try {
      const request = draft.serverRevision === undefined
        ? this.api.createDrawingDraft(draft.projectId, draft.draftId, draft.itemId, design)
        : this.api.updateDrawingDraft(draft.projectId, draft.draftId, draft.serverRevision, design);
      const saved = await firstValueFrom(request).catch(async (error: unknown) => {
        if (!(error instanceof HttpErrorResponse) || error.status !== 409) throw error;
        // A previous save may have succeeded even if the browser did not receive its response.
        const current = await firstValueFrom(this.api.drawingDraft(draft.projectId, draft.draftId)).catch(() => null);
        if (current && current.itemId === draft.itemId && sameDrawingDesign(current.design, design)) return current;
        throw error;
      });
      draft.serverRevision = saved.revision;
      draft.serverDesign.set(design);
      draft.confirmed.set(design);
      await draft.pending;
      if (draft.saved === design && draft.revision > 0 && draft.status() === 'saved') {
        await markDrawingDraftUploaded({ projectId: draft.projectId, draftId: draft.localId }, draft.revision).catch(() => {});
      }
      return this.workspace()?.committedDesign() === design;
    } catch (error: unknown) {
      const conflict = error instanceof HttpErrorResponse &&
        (error.status === 409 || (error.status === 404 && draft.serverRevision !== undefined));
      draft.serverConflict.set(conflict);
      draft.serverError.set(conflict
        ? 'المسودة تغيّرت أو انحذفت على الخادم. افتح أحدث نسخة أو احفظ تعديلاتك كنسخة مستقلة.'
        : apiError(error));
      return false;
    } finally {
      draft.savingOnServer.set(false);
    }
  }

  protected async saveCopy(draft: DraftSession): Promise<void> {
    await draft.pending;
    if (draft.savingOnServer()) return;
    draft.draftId = createDrawingDraftId();
    draft.localId = draft.draftId;
    draft.copyId = draft.draftId;
    draft.revision = 0;
    draft.serverRevision = undefined;
    draft.serverDesign.set(null);
    draft.serverConflict.set(false);
    draft.status.set('empty');
    await this.saveDraft(draft);
  }

  protected async openLatest(draft: DraftSession): Promise<void> {
    const design = this.workspace()?.committedDesign();
    if (!design) return;
    await this.queueSave(draft, design, true);
    if (draft.saved !== design || draft.status() === 'conflict') {
      try {
        await writeDrawingDraft({ projectId: draft.projectId, draftId: createDrawingDraftId() }, draft.itemId, 0, design);
      } catch {
        draft.serverError.set('تعذّر حفظ نسخة محلية من تعديلاتك. احفظها كمسودة مستقلة قبل فتح أحدث نسخة.');
        return;
      }
    }
    this.reload.next({ projectId: draft.projectId, draftId: draft.draftId });
  }

  private hasUnsavedChanges(): boolean {
    const drawing = this.state();
    const design = this.workspace()?.committedDesign();
    return drawing.kind === 'ready' && !!design && (!!drawing.draft.pending || design !== drawing.draft.saved);
  }

  private queueSave(draft: DraftSession, design: DesignV2, retry = false): Promise<void> | undefined {
    const changed = design !== draft.latest();
    draft.latest.set(design);
    if (draft.pending || draft.status() === 'conflict' || (!changed && !retry)) return draft.pending;
    if (design === draft.saved && !draft.copyId) {
      draft.status.set(draft.revision ? 'saved' : 'empty');
      return;
    }
    draft.status.set('saving');
    draft.pending = this.flushDraft(draft);
    return draft.pending;
  }

  private async flushDraft(draft: DraftSession): Promise<void> {
    try {
      // Keep only the latest pending snapshot while a transaction is in progress.
      while (draft.latest() !== draft.saved || (draft.copyId && draft.revision === 0)) {
        const snapshot = draft.latest();
        const serverRevision = draft.localId === draft.draftId ? draft.serverRevision : undefined;
        draft.revision = await writeDrawingDraft(
          { projectId: draft.projectId, draftId: draft.localId }, draft.itemId, draft.revision, snapshot, serverRevision,
        );
        draft.saved = snapshot;
      }
      draft.status.set('saved');
    } catch (error) {
      draft.status.set(error instanceof DrawingDraftConflict ? 'conflict' : 'failed');
    } finally {
      draft.pending = undefined;
    }
  }
}
