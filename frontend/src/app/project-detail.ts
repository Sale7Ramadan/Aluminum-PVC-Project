import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, finalize, forkJoin, from, map, of, startWith, switchMap } from 'rxjs';
import { apiError, WorkshopApi } from './api';
import { listDrawingDrafts } from './drawing-editor/persistence/drawing-draft-store';
import type { DrawingDraftSummary } from './drawing-editor/persistence/drawing-draft-store';
import { Icon } from './icon';
import { ItemEditor } from './item-editor';
import { statusLabels } from './labels';
import { Modal } from './modal';
import { Customer, Item, Material, Payment, ProjectDetails } from './models';
import { PaymentForm } from './payment-form';
import { ProjectForm } from './project-form';

@Component({
  imports: [CurrencyPipe, DatePipe, RouterLink, Icon, ItemEditor, Modal, PaymentForm, ProjectForm],
  templateUrl: './project-detail.html',
  styles: `
    .drawing-draft-row > td {
      background: #edf8f7;
      border-block-color: #d3ebe8;
    }
    .drawing-draft-row > td:first-child { border-inline-start: 4px solid #11746b; }
    .attached-draft {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.3rem 0.6rem;
      width: fit-content;
      margin-block-start: 0.5rem;
      padding: 0.3rem 0.55rem;
      border-inline-start: 4px solid #11746b;
      border-radius: 0.45rem;
      background: #edf8f7;
    }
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
  `,
})
export class ProjectDetail {
  private readonly api = inject(WorkshopApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  readonly statusNames = statusLabels;
  readonly data = signal<ProjectDetails | null>(null);
  private readonly localDrafts = toSignal(this.route.paramMap.pipe(
    switchMap(params => {
      const projectId = Number(params.get('id'));
      return from(listDrawingDrafts(projectId)).pipe(
        catchError(() => of(null)),
        startWith([] as DrawingDraftSummary[]),
      );
    }),
  ));
  protected readonly draftReadFailed = computed(() => this.localDrafts() === null);
  protected readonly draftGroups = computed(() => {
    const itemIds = new Set(this.data()?.items.map(item => item.id));
    const byItem = new Map<number, DrawingDraftSummary[]>();
    const standalone: DrawingDraftSummary[] = [];
    for (const draft of this.localDrafts() ?? []) {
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
  readonly removal = signal<{ kind: 'item' | 'payment'; id: number; label: string } | null>(null);
  readonly removing = signal(false);
  readonly removalError = signal('');
  readonly notice = signal('');
  private id = 0;

  constructor() {
    this.route.paramMap.pipe(map(params => Number(params.get('id'))), takeUntilDestroyed()).subscribe(id => {
      this.id = id;
      this.data.set(null);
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

  confirmRemoval(kind: 'item' | 'payment', id: number, label: string): void {
    this.removalError.set('');
    this.removal.set({ kind, id, label });
  }

  remove(): void {
    const removal = this.removal();
    if (!removal || this.removing()) return;
    this.removalError.set('');
    this.removing.set(true);
    const request = removal.kind === 'item'
      ? this.api.deleteItem(this.id, removal.id) : this.api.deletePayment(this.id, removal.id);
    request.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.removing.set(false))).subscribe({
      next: () => {
        this.removal.set(null);
        this.notice.set(removal.kind === 'item' ? 'تم حذف القطعة.' : 'تم حذف الدفعة.');
        this.refresh();
      },
      error: error => this.removalError.set(apiError(error)),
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
