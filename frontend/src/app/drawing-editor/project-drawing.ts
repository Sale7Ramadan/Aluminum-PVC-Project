// الهدف: فتح جلسة رسم ضمن المشروع والتنبيه عند مغادرة تصميم فيه تعديلات غير محفوظة.
// Purpose: Open a project drawing session and warn before leaving with unsaved changes.

import { ChangeDetectionStrategy, Component, inject, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { apiError, WorkshopApi } from '../api';
import { Icon } from '../icon';
import type { Project, ProjectDetails } from '../models';
import { validateDesign } from '../../drawing-engine/constraints/validate-design';
import { TICKS_PER_CM } from '../../drawing-engine/geometry/units';
import { DesignError } from '../../drawing-engine/model/design-error';
import type { DesignV2 } from '../../drawing-engine/model/design-v2';
import { readItemDrawing } from '../../drawing-engine/serialization/legacy-item-drawing';
import { DrawingWorkspace } from './drawing-workspace';

type ProjectDrawingState =
  | { kind: 'loading' }
  | { kind: 'ready'; project: Project; layout: ReturnType<typeof createInitialLayout>; itemName?: string }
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

function openProjectDrawing({ project, items }: ProjectDetails, itemId: number | null): ProjectDrawingState {
  if (itemId === null) return { kind: 'ready', project, layout: createInitialLayout() };

  const item = items.find(candidate => candidate.id === itemId);
  if (!item) return { kind: 'error', projectId: project.id, message: 'هالقطعة ما لقيتها ضمن المشروع.' };

  try {
    const layout = readItemDrawing(JSON.stringify(item.layoutJson), item);
    return { kind: 'ready', project, layout, itemName: item.itemName };
  } catch (error) {
    if (!(error instanceof DesignError)) throw error;
    const message = error.code === 'LIMIT_EXCEEDED'
      ? 'تقسيمات هالقطعة أكثر من سعة محرّر الرسم. ارجع للمشروع واضغط على اسم القطعة لتعدّلها بالمحرّر الحالي.'
      : 'تعذّر فتح رسم القطعة. ارجع للمشروع واضغط على اسمها لمراجعة تقسيماتها.';
    return { kind: 'error', projectId: project.id, message };
  }
}

@Component({
  imports: [DrawingWorkspace, Icon, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:beforeunload)': 'warnBeforeUnload($event)' },
  template: `
    <main class="workspace">
      @let drawing = state();
      @if (drawing.kind === 'ready') {
        <a class="back-link" [routerLink]="['/projects', drawing.project.id]">
          <workshop-icon class="back-arrow" name="arrow"/> رجوع للمشروع
        </a>
        <header class="page-heading">
          <div>
            <h1>{{ drawing.itemName ? 'تعديل رسم ' + drawing.itemName : 'تصميم جديد' }}</h1>
            <p>{{ drawing.project.title }} · المشاهدة من الداخل</p>
          </div>
        </header>
        <p class="unsaved-notice">
          @if (drawing.itemName) {
            عم تعدّل نسخة مؤقتة من رسم القطعة. رح تفقد التعديلات إذا غادرت الصفحة.
          } @else {
            التصميم غير محفوظ. رح تفقد التعديلات إذا غادرت الصفحة.
          }
        </p>
        <workshop-drawing-workspace [initialLayout]="drawing.layout"/>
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
  `,
  styles: `
    .unsaved-notice {
      margin-block-end: 1rem;
      padding: 0.7rem 0.9rem;
      border-inline-start: 3px solid #a37219;
      border-radius: 0.45rem;
      background: #fff8e6;
      color: #62420b;
    }
  `,
})
export class ProjectDrawing {
  private readonly api = inject(WorkshopApi);
  private readonly workspace = viewChild(DrawingWorkspace);

  protected readonly state = toSignal(inject(ActivatedRoute).paramMap.pipe(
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
      return this.api.project(id).pipe(
        map(record => openProjectDrawing(record, itemId)),
        catchError((error: unknown) => of<ProjectDrawingState>({ kind: 'error', message: apiError(error) })),
        startWith({ kind: 'loading' } as const),
      );
    }),
  ), { initialValue: { kind: 'loading' } as const });

  confirmLeave(): boolean {
    return !this.workspace()?.hasChanges() || window.confirm('في تعديلات على التصميم ما انحفظت. هل تريد مغادرة صفحة الرسم؟');
  }

  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (!this.workspace()?.hasChanges()) return;
    event.preventDefault();
    event.returnValue = true;
  }
}
