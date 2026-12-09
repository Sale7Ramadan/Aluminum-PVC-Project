import { CurrencyPipe, DatePipe, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, combineLatest, finalize, firstValueFrom, forkJoin, from, map, of, startWith, Subject, switchMap } from 'rxjs';
import { apiError, WorkshopApi } from './api';
import { readLayout } from '../drawing-engine/serialization/layout-codec';
import {
  listDrawingDrafts, markDrawingDraftUploaded, readDrawingDraft, sameDrawingDesign,
} from './drawing-editor/persistence/drawing-draft-store';
import type { DrawingDraftSummary } from './drawing-editor/persistence/drawing-draft-store';
import { Icon } from './icon';
import { ItemEditor } from './item-editor';
import { statusLabels } from './labels';
import { Modal } from './modal';
import { Customer, Item, Material, Payment, ProjectDetails, SavedDrawingDraftSummary } from './models';
import { PaymentForm } from './payment-form';
import { ProjectForm } from './project-form';

type ProjectDraft = (DrawingDraftSummary & { source: 'local' }) |
  (SavedDrawingDraftSummary & { source: 'server' });

type ProjectRemoval = { kind: 'item' | 'payment'; id: number; label: string } |
  { kind: 'draft'; draftId: string; revision: number; label: string };

@Component({
  imports: [CurrencyPipe, DatePipe, NgTemplateOutlet, RouterLink, Icon, ItemEditor, Modal, PaymentForm, ProjectForm],
  templateUrl: './project-detail.html',
  styles: `
    .drawing-draft-row > td {
      background: #edf8f7;
      border-block-color: #d3ebe8;
    }
    .drawing-draft-row > td:first-child { border-inline-start: 4px solid #11746b; }
    .item-with-draft > td { border-block-end-color: transparent; }
    .attached-draft > td { padding-block-start: 0; }
    .attached-draft-strip {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4rem 1rem;
      padding: 0.45rem 0.65rem;
      border-inline-start: 3px solid #11746b;
      border-radius: 0.45rem;
      background: #edf8f7;
    }
    .attached-draft-meta {
      display: flex;
      flex-wrap: wrap;
      column-gap: 0.65rem;
    }
    .attached-draft-meta bdi { white-space: nowrap; }
    .attached-draft-actions { margin-inline-start: auto; }
    .attached-draft-actions .btn { min-block-size: 2.25rem; padding-inline: 0.65rem; font-size: 0.82rem; }
    .drawing-draft-name { display: flex; align-items: center; gap: 0.55rem; }
    .drawing-draft-icon {
      display: grid;
      place-items: center;
      flex-shrink: 0;
      width: 2rem;
      height: 2rem;
      border-radius: 0.5rem;
      background: #cdece8;
      color: #125852;
    }
    .btn.drawing-draft-resume {
      gap: 0.4rem;
      white-space: nowrap;
      border-color: #11685f;
      background: #11685f;
      color: white;
    }
    .btn.drawing-draft-resume:hover {
      border-color: #0e514a;
      background: #0e514a;
    }
    .project-items-table .compact-item-label { display: none; }
    @media (max-width: 740px) {
      .project-items-table .row-actions .btn { padding-inline: 0.55rem; white-space: normal; }
      .attached-draft-actions .btn { min-block-size: 2.75rem; }
    }
    @media (max-width: 520px) {
      .project-items-table, .project-items-table tbody, .project-items-table .attached-draft { display: block; }
      .project-items-table thead {
        position: absolute;
        overflow: hidden;
        clip-path: inset(50%);
        inline-size: 1px;
        block-size: 1px;
      }
      .project-items-table :is(.project-item-row, .drawing-draft-row) {
        display: grid;
        grid-template-columns: minmax(0, 1fr) max-content max-content;
        align-items: start;
        gap: 0.35rem 0.65rem;
        padding: 0.65rem 0.85rem;
        border-block-start: 1px solid var(--rule);
      }
      .project-items-table :is(.project-item-row, .drawing-draft-row) > td {
        padding: 0;
        min-inline-size: 0;
        border: 0;
      }
      .project-items-table :is(.project-item-row, .drawing-draft-row) > td:last-child,
      .project-items-table .drawing-draft-row > td:first-child { grid-column: 1 / -1; }
      .project-items-table .drawing-draft-row { background: #edf8f7; }
      .project-items-table .drawing-draft-row > td:nth-child(2), .project-items-table .drawing-draft-row > td:nth-child(3) { display: none; }
      .project-items-table .compact-item-label { display: block; margin: 0; }
      .project-items-table .item-with-draft { padding-block-end: 0.3rem; }
      .project-items-table .attached-draft > td { display: block; border: 0; padding: 0 0.85rem 0.65rem; }
      .project-items-table .row-link { overflow-wrap: anywhere; }
    }
  `,
})
export class ProjectDetail {
  private readonly api = inject(WorkshopApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  readonly statusNames = statusLabels;
  readonly data = signal<ProjectDetails | null>(null);
  private readonly refreshDrafts = new Subject<void>();
  private readonly drafts = toSignal(combineLatest([
    this.route.paramMap, this.refreshDrafts.pipe(startWith(undefined)),
  ]).pipe(
    switchMap(([params]) => {
      const projectId = Number(params.get('id'));
      return forkJoin({
        local: from(listDrawingDrafts(projectId)).pipe(catchError(() => of(null))),
        server: this.api.drawingDrafts(projectId).pipe(catchError(() => of(null))),
      }).pipe(startWith({ local: [], server: [] }));
    }),
  ));
  protected readonly draftReadFailed = computed(() => this.drafts()?.local === null || this.drafts()?.server === null);
  protected readonly draftUpload = signal<string | null>(null);
  protected readonly draftError = signal('');
  protected readonly draftGroups = computed(() => {
    const itemIds = new Set(this.data()?.items.map(item => item.id));
    const byItem = new Map<number, ProjectDraft[]>();
    const standalone: ProjectDraft[] = [];
    const all: ProjectDraft[] = [
      ...(this.drafts()?.server ?? []).map(draft => ({ ...draft, source: 'server' as const })),
      ...(this.drafts()?.local ?? []).filter(draft => !draft.uploaded).map(draft => ({ ...draft, source: 'local' as const })),
    ];
    for (const draft of all) {
      if (draft.itemId === null || !itemIds.has(draft.itemId)) {
        standalone.push(draft);
        continue;
      }
      const drafts = byItem.get(draft.itemId);
      if (drafts) drafts.push(draft);
      else byItem.set(draft.itemId, [draft]);
    }
    return { byItem, standalone };
  });
  readonly customers = signal<Customer[]>([]);
  readonly materials = signal<Material[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly editProject = signal(false);
  readonly editItem = signal<Item | 'new' | null>(null);
  readonly editPayment = signal<Payment | 'new' | null>(null);
  readonly removal = signal<ProjectRemoval | null>(null);
  readonly removing = signal(false);
  readonly removalError = signal('');
  readonly notice = signal('');
  private id = 0;

  constructor() {
    this.route.paramMap.pipe(map(params => Number(params.get('id'))), takeUntilDestroyed()).subscribe(id => {
      this.id = id;
      this.data.set(null);
      this.draftError.set('');
      this.load();
    });
  }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    forkJoin({ data: this.api.project(this.id), customers: this.api.customers(), materials: this.api.materials() })
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.loading.set(false))).subscribe({
        next: ({ data, customers, materials }) => {
          this.data.set(data);
          this.customers.set(customers);
          this.materials.set(materials);
        },
        error: error => this.error.set(apiError(error)),
      });
  }

  projectSaved(project: ProjectDetails): void {
    this.editProject.set(false);
    this.data.set(project);
    this.notice.set('تم حفظ المشروع.');
  }

  itemSaved(): void {
    this.editItem.set(null);
    this.notice.set('تم حفظ القطعة وتحديث السعر.');
    this.refresh();
  }

  paymentSaved(): void {
    this.editPayment.set(null);
    this.notice.set('تم حفظ الدفعة وتحديث رصيد المشروع.');
    this.refresh();
  }

  protected async uploadLocalDraft(draft: ProjectDraft): Promise<void> {
    if (draft.source !== 'local' || this.draftUpload()) return;
    const projectId = draft.projectId;
    this.draftError.set('');
    this.draftUpload.set(draft.draftId);
    try {
      const snapshot = await readDrawingDraft(draft);
      if (!snapshot) {
        this.draftError.set('مسودة الرسم غير موجودة على هالمتصفّح.');
        return;
      }

      const layout = readLayout(snapshot.designJson);
      if (layout.schemaVersion !== 2) {
        this.draftError.set('هالمسودة بحاجة لرسم من الإصدار الثاني.');
        return;
      }
      const itemId = this.data()?.items.some(item => item.id === snapshot.itemId) ? snapshot.itemId : null;
      const request = snapshot.serverRevision === undefined
        ? this.api.createDrawingDraft(projectId, draft.draftId, itemId, layout.design)
        : this.api.updateDrawingDraft(projectId, draft.draftId, snapshot.serverRevision, layout.design);
      await firstValueFrom(request).catch(async (error: unknown) => {
        if (!(error instanceof HttpErrorResponse) || error.status !== 409) throw error;
        const saved = await firstValueFrom(this.api.drawingDraft(projectId, draft.draftId)).catch(() => null);
        if (saved && saved.itemId === itemId && sameDrawingDesign(saved.design, layout.design)) return saved;
        throw error;
      });
      await markDrawingDraftUploaded(draft, snapshot.revision).catch(() => {});
      this.notice.set('تم حفظ المسودة على الخادم.');
    } catch (error: unknown) {
      this.draftError.set(error instanceof HttpErrorResponse && error.status === 409
        ? 'في نسخة مختلفة على الخادم. افتح المسودة المحلية واحفظها كنسخة مستقلة.'
        : apiError(error));
    } finally {
      this.draftUpload.set(null);
      this.refreshDrafts.next();
    }
  }

  protected confirmDraftRemoval(draft: ProjectDraft): void {
    if (draft.source !== 'server') return;
    this.removalError.set('');
    this.removal.set({ kind: 'draft', draftId: draft.draftId, revision: draft.revision, label: 'مسودة الرسم' });
  }

  confirmRemoval(kind: 'item' | 'payment', id: number, label: string): void {
    this.removalError.set('');
    this.removal.set({ kind, id, label });
  }

  remove(): void {
    const removal = this.removal();
    if (!removal || this.removing()) return;
    this.removalError.set('');
    this.removing.set(true);
    const request = removal.kind === 'draft'
      ? this.api.deleteDrawingDraft(this.id, removal.draftId, removal.revision)
      : removal.kind === 'item' ? this.api.deleteItem(this.id, removal.id) : this.api.deletePayment(this.id, removal.id);
    request.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.removing.set(false))).subscribe({
      next: () => {
        this.removal.set(null);
        if (removal.kind === 'draft') {
          this.notice.set('تم حذف المسودة من الخادم.');
        } else {
          this.notice.set(removal.kind === 'item' ? 'تم حذف القطعة.' : 'تم حذف الدفعة.');
          this.refresh();
        }
        this.refreshDrafts.next();
      },
      error: error => {
        this.removalError.set(apiError(error));
        if (removal.kind === 'draft') this.refreshDrafts.next();
      },
    });
  }

  private refresh(): void {
    this.error.set('');
    this.api.project(this.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: data => this.data.set(data),
      error: error => this.error.set(apiError(error)),
    });
  }
}
