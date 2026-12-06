// الهدف: عرض الرسم المعتمد وتحرير مسودة منفصلة مع حفظها على المتصفّح.
// Purpose: Show the approved drawing and edit and save a separate browser draft.

import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, effect, inject, signal, untracked, viewChild } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, map, Observable, of, startWith, switchMap } from 'rxjs';
import { apiError, WorkshopApi } from '../api';
import { Icon } from '../icon';
import { Modal } from '../modal';
import type { ProjectDetails } from '../models';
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
  createDrawingDraftId, DrawingDraftConflict, isDrawingDraftId, readDrawingDraft, writeDrawingDraft,
} from './persistence/drawing-draft-store';

type DraftStatus = 'empty' | 'saving' | 'saved' | 'unavailable' | 'failed' | 'conflict';

interface DraftSession {
  readonly projectId: number;
  readonly itemId: number | null;
  draftId: string;
  revision: number;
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
  projectId: number, project: ProjectDetails | null, routeItemId: number | null, draftId: string, loadError?: string,
): Promise<ProjectDrawingState> {
  const stored = await readDrawingDraft({ projectId, draftId }).catch(() => null);
  if (!project && !stored) {
    const message = stored === null ? 'تعذّر تحميل المشروع وقراءة المسودة من هالمتصفّح.'
      : loadError ?? 'تعذّر تحميل المشروع.';
    return { kind: 'error', projectId, message };
  }
  const itemId = stored ? stored.itemId : routeItemId;
  const item = project?.items.find(candidate => candidate.id === itemId);
  if (!stored && !item && (itemId !== null || draftId.startsWith('item-'))) {
    return { kind: 'error', projectId, message: 'ما لقينا القطعة أو مسودتها ضمن المشروع.' };
  }

  try {
    const restored = stored && readLayout(stored.designJson);
    if (restored && restored.schemaVersion !== 2) throw new DesignError('UNSUPPORTED_VERSION');
    const layout = restored || (item ? readItemDrawing(JSON.stringify(item.layoutJson), item) : createInitialLayout());
    return {
      kind: 'ready', projectTitle: project?.project.title, layout, itemName: item?.itemName,
      draft: {
        projectId, itemId, draftId, revision: stored?.revision ?? 0,
        saved: layout.design, latest: signal(layout.design), confirmed: signal(layout.design),
        status: signal<DraftStatus>(stored ? 'saved' : stored === null ? 'unavailable' : 'empty'),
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
    <main class="workspace">
      @let drawing = state();
      @if (drawing.kind === 'ready') {
        @let draft = drawing.draft;
        @let status = draft.status();
        <a class="back-link" [routerLink]="['/projects', draft.projectId]">
          <workshop-icon class="back-arrow" name="arrow"/> رجوع للمشروع
        </a>
        <header class="page-heading">
          <div>
            <h1>{{ drawing.itemName ? 'مسودة تعديل رسم ' + drawing.itemName : draft.itemId !== null ? 'مسودة تعديل قطعة' : 'مسودة تصميم جديد' }}</h1>
            <p>{{ drawing.projectTitle ?? ('المشروع رقم ' + draft.projectId) }} · المشاهدة من الداخل</p>
          </div>
          <button class="btn btn-primary save-draft" type="button" [disabled]="!canSaveDraft(draft)" (click)="saveDraft(draft)">
            {{ status === 'saving' ? 'جارٍ حفظ المسودة…' : 'حفظ المسودة' }}
          </button>
        </header>
        @if (drawing.itemName) {
          <p class="draft-identity">هالتعديلات تخص المسودة. الرسم المعتمد وسعر القطعة بيضلّوا محفوظين بالمشروع.</p>
        }
        <div class="draft-notice" [class.draft-warning]="status === 'failed' || status === 'conflict' || status === 'unavailable'">
          <p role="status">
            @switch (status) {
              @case ('empty') { التعديلات بتنحفظ تلقائياً كمسودة على هالمتصفّح. }
              @case ('saving') { جارٍ حفظ المسودة على هالمتصفّح… }
              @case ('saved') {
                @if (draft.copyId) { انحفظت نسخة مستقلة على هالمتصفّح. }
                @else if (isDraftConfirmed(draft, drawing.layout.design)) { تم حفظ المسودة. فيك تكمّل التعديل أو ترجع للمشروع. }
                @else { المسودة محفوظة على هالمتصفّح. }
              }
              @case ('unavailable') { تعذّر تحميل المسودة من هالمتصفّح. }
              @case ('failed') { تعذّر حفظ التعديلات على هالمتصفّح. جرّب تحفظ مرة ثانية قبل ما تطلع. }
              @case ('conflict') { تغيّرت المسودة بتبويب ثاني. احفظ شغلك بنسخة مستقلة لتحافظ على النسختين. }
            }
          </p>
          @if (status === 'failed') {
            <button type="button" class="btn btn-sm" (click)="saveDraft(draft)">إعادة محاولة الحفظ</button>
          }
          @if (status === 'conflict') {
            <button type="button" class="btn btn-sm" (click)="saveCopy(draft)">حفظ نسخة مستقلة</button>
          }
          @if (status === 'saved' && draft.copyId) {
            <a class="btn btn-sm" [routerLink]="['/projects', draft.projectId, 'drawing', 'drafts', draft.copyId]">فتح النسخة</a>
          }
        </div>
        <workshop-drawing-workspace [initialLayout]="drawing.layout"/>
      } @else if (drawing.kind === 'approved') {
        <a class="back-link" [routerLink]="['/projects', drawing.projectId]">
          <workshop-icon class="back-arrow" name="arrow"/> رجوع للمشروع
        </a>
        <header class="page-heading">
          <div>
            <h1>الرسم المعتمد · {{ drawing.item.itemName }}</h1>
            <p>{{ drawing.projectTitle }} · المشاهدة من الداخل</p>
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
        <p>بدك تغادر محرّر الرسم؟ تعديلاتك رح تنحفظ كمسودة على هالمتصفّح، وبتقدر تكمّلها من قائمة القطع.</p>
        @if (prompt.failed() || prompt.draft.status() === 'conflict') {
          <p class="alert alert-error draft-leave-error" role="alert">
            @if (prompt.draft.status() === 'conflict') {
              تغيّرت المسودة بتبويب تاني. اختار «متابعة التعديل» لتحفظ شغلك بنسخة مستقلة.
            } @else {
              تعذّر حفظ آخر التعديلات. فيك تعيد المحاولة أو ترجع تكمّل على الرسم.
            }
          </p>
        }
        <div class="modal-action">
          <button type="button" class="btn btn-outline" autofocus [disabled]="prompt.saving()"
            (click)="prompt.respond(false)">متابعة التعديل</button>
          <button type="button" class="btn btn-primary" [disabled]="prompt.saving() || prompt.draft.status() === 'conflict'"
            (click)="saveAndLeave(prompt)">{{ prompt.saving() ? 'جارٍ حفظ المسودة…' : 'حفظ المسودة والخروج' }}</button>
        </div>
        @if (prompt.failed() || prompt.draft.status() === 'conflict') {
          <button type="button" class="btn btn-ghost danger-action draft-leave-discard" [disabled]="prompt.saving()"
            (click)="prompt.respond(true)">الخروج دون حفظ آخر التعديلات</button>
        }
      </workshop-modal>
    }
  `,
  styles: `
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
    .draft-identity { margin-block: -0.35rem 0.75rem; color: var(--muted); }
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
  protected readonly leavePrompt = signal<DrawingLeavePrompt | null>(null);

  protected readonly state = toSignal(this.route.paramMap.pipe(
    switchMap(params => {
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
      return this.api.project(id).pipe(
        map(record => ({ record })),
        catchError((error: unknown) => {
          if (!(error instanceof HttpErrorResponse) || (error.status !== 0 && error.status < 500)) throw error;
          return of({ record: null, loadError: apiError(error) });
        }),
        switchMap(result => openProjectDrawing(id, result.record, itemId, draftId, 'loadError' in result ? result.loadError : undefined)),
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
    if (!this.hasUnsavedChanges()) {
      prompt.respond(true);
      return;
    }

    prompt.saving.set(true);
    prompt.failed.set(false);
    const saved = await this.saveDraft(prompt.draft);
    if (this.leavePrompt() !== prompt) return;
    prompt.saving.set(false);
    if (!saved) prompt.failed.set(true);
    else prompt.respond(true);
  }

  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (!this.hasUnsavedChanges()) return;
    event.preventDefault();
    event.returnValue = true;
  }

  protected canSaveDraft(draft: DraftSession): boolean {
    return draft.latest() !== draft.confirmed() && draft.status() !== 'saving' && draft.status() !== 'conflict';
  }

  protected isDraftConfirmed(draft: DraftSession, initialDesign: DesignV2): boolean {
    const confirmed = draft.confirmed();
    return confirmed !== initialDesign && confirmed === draft.latest();
  }

  protected async saveDraft(draft: DraftSession): Promise<boolean> {
    const design = this.workspace()?.committedDesign();
    if (!design) return false;
    await this.queueSave(draft, design, true);
    if (this.hasUnsavedChanges()) return false;
    draft.confirmed.set(design);
    return true;
  }

  protected saveCopy(draft: DraftSession): void {
    draft.draftId = createDrawingDraftId();
    draft.copyId = draft.draftId;
    draft.revision = 0;
    draft.status.set('saving');
    void this.saveDraft(draft);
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
        draft.revision = await writeDrawingDraft({ projectId: draft.projectId, draftId: draft.draftId }, draft.itemId, draft.revision, snapshot);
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
