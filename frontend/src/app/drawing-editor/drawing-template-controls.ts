// الهدف: عرض قوالب البداية ومعاينة مقاساتها وتأكيد تطبيقها على المخطّط.
// Purpose: Present starter templates, preview their dimensions, and confirm application.

import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { apiError } from '../api';
import type { DrawingTemplateDefinition } from './drawing-template-catalog';
import { deriveOpeningLayout } from '../../drawing-engine/geometry/derive-opening-layout';
import type { DesignV2 } from '../../drawing-engine/model/design-v2';
import { centimetres } from './drawing-measure-input';
import { DrawingSvg } from './drawing-svg';
import { BUILT_IN_DRAWING_TEMPLATES } from './drawing-template-catalog';
import { reviewDrawingTemplate } from './drawing-template-edit';
import type { DrawingTemplateCommit } from './drawing-template-edit';

interface SavedTemplate {
  id: string;
  name: string;
  category: string;
  revision: number;
  design: DesignV2;
}

@Component({
  selector: 'workshop-drawing-template-controls',
  imports: [DrawingSvg],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let plan = review();
    <details class="save">
      <summary>＋ حفظ الرسم كقالب</summary>
      <label>الاسم<input #name class="input" maxlength="80" placeholder="نافذة الصالون"/></label>
      <label>التصنيف<input #category class="input" maxlength="40" value="عام"/></label>
      <button class="btn btn-sm btn-primary" [disabled]="busy() || disabled()" type="button"
        (click)="save(name.value, category.value)">حفظ قالب جديد</button>
    </details>
    @if (notice()) { <p role="status">{{ notice() }}</p> }
    @if (saved().length) {
      <strong>قوالب الورشة · {{saved().length}}</strong>
      <label>التصنيف
        <select class="select" #filter [value]="categoryFilter()" (change)="filterBy(filter.value)">
          <option value="">الكل</option>
          @for (category of categories(); track category) { <option [value]="category">{{ category }}</option> }
        </select>
      </label>
    }
    <form class="template-form" (submit)="apply($event)">
      <fieldset class="template-options" [disabled]="disabled()">
        <legend class="sr-only">اختار قالب</legend>
        @for (template of templates(); track template.templateId) {
          <label class="template-choice" [class.selected]="selectedId() === template.templateId">
            <input type="radio" class="radio radio-sm" name="drawing-starter-template" [value]="template.templateId"
              [checked]="selectedId() === template.templateId" (change)="selectedId.set(template.templateId)"/>
            @if (thumbs().get(template.templateId); as thumb) {
              <workshop-drawing-svg [previewOnly]="true" [compactPreview]="true" [design]="thumb.design" [geometry]="thumb.geometry" [openings]="thumb.openings"/>
            }
            <span>
              <strong>{{ template.name }}</strong>
              <small>{{ template.category }} عرض <bdi dir="ltr">{{ format(template.design.extent.widthTicks) }}</bdi> سم،
                ارتفاع <bdi dir="ltr">{{ format(template.design.extent.heightTicks) }}</bdi> سم</small>
            </span>
          </label>
        }
      </fieldset>
      @if (selected(); as chosen) {
        @if (chosen.kind === 'custom') {
          <details class="save">
            <summary>تعديل أو حذف القالب</summary>
            <input #rename class="input" aria-label="اسم القالب" maxlength="80" [value]="chosen.name"/>
            <input #group class="input" aria-label="تصنيف القالب" maxlength="40" [value]="chosen.category"/>
            <button type="button" class="btn btn-sm" [disabled]="busy()" (click)="save(rename.value, group.value, chosen)">حفظ الاسم والتصنيف</button>
            <button type="button" class="btn btn-sm" [disabled]="busy() || disabled()" (click)="save(rename.value, group.value, chosen, true)">استبدال بالرسم الحالي</button>
            <button type="button" class="btn btn-sm" [disabled]="busy()" (click)="remove(chosen)">حذف القالب</button>
          </details>
        }
      }
      @if (scene(); as view) {
        <figure class="template-preview">
          <figcaption>معاينة من الداخل</figcaption>
          <workshop-drawing-svg [previewOnly]="true" [compactPreview]="true" [design]="view.design" [geometry]="view.geometry" [openings]="view.openings"/>
        </figure>
      }
      @if (plan && plan.kind === 'ready' && plan.needsConfirmation) {
        <label class="template-confirm">
          <input #confirm id="drawing-template-confirm" type="checkbox" class="checkbox checkbox-sm"
            [checked]="accepted()" [disabled]="disabled()" (change)="accepted.set(confirm.checked)"/>
          <span>موافق على استبدال المخطّط الحالي وتطبيق مقاسات القالب.</span>
        </label>
      }
      @if (plan && plan.kind === 'rejected') {
        <p class="template-error" role="status">{{ plan.message }}</p>
      }
      <div class="template-actions">
        <button type="submit" class="btn btn-sm btn-primary" [disabled]="!ready()">طبّق القالب</button>
        <button type="button" class="btn btn-sm btn-outline" (click)="cancelled.emit()">إلغاء</button>
      </div>
    </form>
  `,
  styles: `
    .save, label, p { font-size:.81rem; }
    .save { margin-block:.45rem; padding:.45rem; background:#edf5fa; border-radius:.4rem; }
    summary { cursor:pointer; font-weight:700; }
    .save > *, .select { width:100%; margin-block:.2rem; }
    .template-choice workshop-drawing-svg { flex:0 0 32%; min-width:0; }
    .template-choice span { overflow-wrap:anywhere; }
    .template-form, .template-options { display: grid; gap: .4rem; min-inline-size: 0; }
    .template-choice {
      display: flex; align-items: center; gap: .35rem; padding: .35rem;
      border: 1px solid var(--rule); border-radius: .45rem; min-block-size: 44px; cursor: pointer;
      font-size: .78rem; line-height: 1.35;
    }
    .template-choice.selected { background: #edf5fa; border-color: #54758b; }
    .template-choice .radio, .template-confirm .checkbox { flex: none; }
    .template-choice span { display: grid; gap: .1rem; min-inline-size: 0; }
    .template-choice small { color: #36566a; font-size: .73rem; }
    .template-preview { margin: 0; border: 1px solid var(--rule); border-radius: .45rem; overflow: hidden; }
    figcaption { padding: .35rem; font-size: .78rem; font-weight: 750; }
    .template-confirm, .template-error { margin: 0; border-radius: .45rem; padding: .4rem; font-size: .78rem; line-height: 1.45; }
    .template-confirm { display: flex; align-items: center; gap: .35rem; color: #783d24; background: #fff3e3; }
    .template-error { color: #8e2d24; background: #fff1ee; }
    .template-actions { display: flex; flex-wrap: wrap; gap: .35rem; }
    .template-actions .btn { flex: 1 0 auto; white-space: normal; height: auto; min-block-size: 2.25rem; padding: .25rem; }
  `,
})
export class DrawingTemplateControls {
  readonly design = input.required<DesignV2>();
  readonly disabled = input(false);
  readonly confirmed = output<DrawingTemplateCommit>();
  readonly cancelled = output<void>();

  private readonly http = inject(HttpClient);
  private readonly url = '/api/drawing-templates';
  protected readonly busy = signal(false);
  protected readonly notice = signal('');
  protected readonly saved = signal<SavedTemplate[]>([]);
  protected readonly categories = computed(() => [...new Set(this.saved().map(row => row.category))]);
  protected readonly categoryFilter = signal('');
  protected readonly templates = computed<DrawingTemplateDefinition[]>(() => {
    const custom = this.saved().filter(row => !this.categoryFilter() || this.categoryFilter() === row.category)
      .map(row => ({ templateId: row.id, templateRevision: row.revision, kind: 'custom' as const,
        design: row.design, name: row.name, category: row.category }));
    return this.categoryFilter() ? custom : [...custom, ...BUILT_IN_DRAWING_TEMPLATES];
  });
  protected readonly selectedId = signal(BUILT_IN_DRAWING_TEMPLATES[0].templateId);
  protected readonly selected = computed(() => this.templates().find(t => t.templateId === this.selectedId()));
  protected readonly thumbs = computed(() => {
    const previews = new Map();
    for (const item of this.templates()) {
      const plan = reviewDrawingTemplate(item.design, item);
      if (plan.kind === 'ready') {
        previews.set(item.templateId, { design: plan.commit.design, geometry: plan.geometry,
          openings: deriveOpeningLayout(plan.commit.design.root, plan.geometry) });
      }
    }
    return previews;
  });

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    this.busy.set(true);
    try {
      this.saved.set(await firstValueFrom(this.http.get<SavedTemplate[]>(this.url)));
    } catch (error) {
      this.notice.set(apiError(error));
    } finally {
      this.busy.set(false);
    }
  }

  protected filterBy(category: string): void {
    this.categoryFilter.set(category);
    this.selectedId.set(this.templates()[0]?.templateId ?? '');
  }

  protected async save(name: string, category: string, original?: DrawingTemplateDefinition, replace = false): Promise<void> {
    if (this.busy()) return;
    if (!name.trim() || !category.trim()) {
      this.notice.set('أدخل الاسم والتصنيف.');
      return;
    }
    if (replace && !window.confirm('استبدال محتوى القالب بالرسم الحالي؟')) return;
    this.busy.set(true);
    try {
      const body = { name, category, revision: original?.templateRevision,
        design: original && !replace ? original.design : this.design() };
      const request = original ? this.http.put<SavedTemplate>(this.url + '/' + original.templateId, body)
        : this.http.post<SavedTemplate>(this.url, body);
      const row = await firstValueFrom(request);
      this.saved.update(rows => [row, ...rows.filter(item => item.id !== row.id)]);
      this.categoryFilter.set('');
      this.selectedId.set(row.id);
      this.notice.set('تم حفظ القالب في الورشة.');
    } catch (error) {
      this.notice.set(apiError(error));
    } finally {
      this.busy.set(false);
    }
  }

  protected async remove(template: DrawingTemplateDefinition): Promise<void> {
    if (this.busy() || !window.confirm('حذف هذا القالب من مكتبة الورشة؟')) return;
    this.busy.set(true);
    try {
      await firstValueFrom(this.http.delete(this.url + '/' + template.templateId, { params: { revision: template.templateRevision } }));
      this.saved.update(rows => rows.filter(row => row.id !== template.templateId));
      this.filterBy('');
      this.notice.set('تم حذف القالب.');
    } catch (error) {
      this.notice.set(apiError(error));
    } finally {
      this.busy.set(false);
    }
  }

  protected readonly format = centimetres;
  protected readonly review = computed(() => {
    const selected = this.selected();
    return selected && reviewDrawingTemplate(this.design(), selected);
  });
  protected readonly accepted = linkedSignal(() => {
    this.review();
    return false;
  });
  protected readonly ready = computed(() => {
    const plan = this.review();
    return !this.busy() && !this.disabled() && plan?.kind === 'ready' && (!plan.needsConfirmation || this.accepted());
  });
  protected readonly scene = computed(() => {
    const plan = this.review();
    return plan?.kind === 'ready' ? {
      design: plan.commit.design, geometry: plan.geometry, openings: deriveOpeningLayout(plan.commit.design.root, plan.geometry),
    } : undefined;
  });

  protected apply(event: Event): void {
    event.preventDefault();
    const plan = this.review();
    if (plan?.kind === 'ready' && this.ready()) this.confirmed.emit(plan.commit);
  }
}
