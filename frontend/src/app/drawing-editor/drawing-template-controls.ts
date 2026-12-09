// الهدف: عرض قوالب البداية ومعاينة مقاساتها وتأكيد تطبيقها على المخطّط.
// Purpose: Present starter templates, preview their dimensions, and confirm application.

import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import { deriveOpeningLayout } from '../../drawing-engine/geometry/derive-opening-layout';
import type { DesignV2 } from '../../drawing-engine/model/design-v2';
import { centimetres } from './drawing-measure-input';
import { DrawingSvg } from './drawing-svg';
import { BUILT_IN_DRAWING_TEMPLATES } from './drawing-template-catalog';
import { reviewDrawingTemplate } from './drawing-template-edit';
import type { DrawingTemplateCommit } from './drawing-template-edit';

@Component({
  selector: 'workshop-drawing-template-controls',
  imports: [DrawingSvg],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let plan = review();
    <form class="template-form" (submit)="apply($event)">
      <fieldset class="template-options" [disabled]="disabled()">
        <legend class="sr-only">اختار قالب</legend>
        @for (template of templates; track template.templateId) {
          <label class="template-choice" [class.selected]="selectedId() === template.templateId">
            <input type="radio" class="radio radio-sm" name="drawing-starter-template" [value]="template.templateId"
              [checked]="selectedId() === template.templateId" (change)="selectedId.set(template.templateId)"/>
            <span>
              <strong>{{ template.name }}</strong>
              <small>عرض <bdi dir="ltr">{{ format(template.design.extent.widthTicks) }}</bdi> سم،
                ارتفاع <bdi dir="ltr">{{ format(template.design.extent.heightTicks) }}</bdi> سم</small>
            </span>
          </label>
        }
      </fieldset>
      @if (scene(); as view) {
        <figure class="template-preview">
          <figcaption>معاينة من الداخل</figcaption>
          <workshop-drawing-svg [previewOnly]="true" [compactPreview]="true" [geometry]="view.geometry" [openings]="view.openings"/>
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

  protected readonly templates = BUILT_IN_DRAWING_TEMPLATES;
  protected readonly selectedId = signal(this.templates[0].templateId);
  protected readonly format = centimetres;
  protected readonly review = computed(() => {
    const selected = this.templates.find(template => template.templateId === this.selectedId());
    return selected && reviewDrawingTemplate(this.design(), selected);
  });
  protected readonly accepted = linkedSignal(() => {
    this.review();
    return false;
  });
  protected readonly ready = computed(() => {
    const plan = this.review();
    return !this.disabled() && plan?.kind === 'ready' && (!plan.needsConfirmation || this.accepted());
  });
  protected readonly scene = computed(() => {
    const plan = this.review();
    return plan?.kind === 'ready' ? {
      geometry: plan.geometry, openings: deriveOpeningLayout(plan.commit.design.root, plan.geometry),
    } : undefined;
  });

  protected apply(event: Event): void {
    event.preventDefault();
    const plan = this.review();
    if (plan?.kind === 'ready' && this.ready()) this.confirmed.emit(plan.commit);
  }
}
