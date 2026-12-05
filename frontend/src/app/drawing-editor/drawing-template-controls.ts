// الهدف: عرض قوالب البداية ومعاينة مقاساتها وتأكيد تطبيقها على المخطّط.
// Purpose: Present starter templates, preview their dimensions, and confirm application.

import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import { deriveOpeningLayout } from '../../drawing-engine/geometry/derive-opening-layout';
import type { DesignV2 } from '../../drawing-engine/model/design-v2';
import { Modal } from '../modal';
import { centimetres } from './drawing-measure-input';
import { DrawingSvg } from './drawing-svg';
import { BUILT_IN_DRAWING_TEMPLATES } from './drawing-template-catalog';
import { reviewDrawingTemplate } from './drawing-template-edit';
import type { DrawingTemplateCommit } from './drawing-template-edit';

@Component({
  selector: 'workshop-drawing-template-controls',
  imports: [Modal, DrawingSvg],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let plan = review();
    <workshop-modal title="قوالب البداية" [wide]="true" (closed)="cancelled.emit()">
      <form class="form-stack" (submit)="apply($event)">
        <div class="template-body">
          <div class="form-stack">
            <fieldset class="template-options">
              <legend>اختار قالب</legend>
              @for (template of templates; track template.templateId) {
                <label class="check-label template-choice" [class.selected]="selectedId() === template.templateId">
                  <input type="radio" class="radio radio-sm" name="drawing-starter-template" [value]="template.templateId"
                    [checked]="selectedId() === template.templateId" [attr.autofocus]="$first ? '' : null"
                    (change)="selectedId.set(template.templateId)"/>
                  <span>
                    <strong>{{ template.name }}</strong>
                    <small>العرض <bdi dir="ltr">{{ format(template.design.extent.widthTicks) }}</bdi> سم،
                      الارتفاع <bdi dir="ltr">{{ format(template.design.extent.heightTicks) }}</bdi> سم</small>
                  </span>
                </label>
              }
            </fieldset>
            @if (plan && plan.kind === 'ready' && plan.needsConfirmation) {
              <label class="check-label template-confirm">
                <input #confirm id="drawing-template-confirm" type="checkbox" class="checkbox checkbox-sm"
                  [checked]="accepted()" (change)="accepted.set(confirm.checked)"/>
                <span>موافق على استبدال المخطّط الحالي وتطبيق مقاسات القالب.</span>
              </label>
            }
            @if (plan && plan.kind === 'rejected') {
              <p class="template-error" role="status">{{ plan.message }}</p>
            }
          </div>
          @if (scene(); as view) {
            <figure class="template-preview">
              <figcaption>معاينة القالب من الداخل</figcaption>
              <workshop-drawing-svg [previewOnly]="true" [geometry]="view.geometry" [openings]="view.openings"/>
            </figure>
          }
        </div>
        <div class="modal-action">
          <button type="button" class="btn" (click)="cancelled.emit()">إلغاء</button>
          <button type="submit" class="btn btn-primary" [disabled]="!ready()">طبّق القالب</button>
        </div>
      </form>
    </workshop-modal>
  `,
  styles: `
    .template-body { display: grid; gap: .85rem; align-items: start; }
    .template-body > * { min-inline-size: 0; }
    .template-options { display: grid; gap: .45rem; }
    legend { color: #17374b; font-weight: 750; margin-block-end: .35rem; }
    .template-choice {
      display: flex; align-items: center; gap: .65rem; padding: .5rem .65rem;
      border: 1px solid #d4e0eb; border-radius: .5rem; min-block-size: 44px; cursor: pointer;
    }
    .template-choice.selected { background: #edf5fa; border-color: #54758b; }
    .template-choice .radio { flex: none; }
    .template-choice span { display: grid; gap: .1rem; color: #17374b; }
    .template-choice small { color: #36566a; font-size: .82rem; font-weight: 500; }
    .template-preview { margin: 0; border: 1px solid #d4e0eb; border-radius: .65rem; overflow: hidden; }
    figcaption { padding: .5rem .75rem; color: #17374b; font-weight: 750; }
    .template-confirm, .template-error { margin: 0; border-radius: .45rem; padding: .55rem .75rem; font-size: .9rem; }
    .template-confirm { color: #783d24; background: #fff3e3; min-block-size: 44px; }
    .template-error { color: #8e2d24; background: #fff1ee; }
    .modal-action { flex-wrap: wrap; margin-block-start: 0; }
    @media (min-width: 740px) {
      .template-body { grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr); }
    }
  `,
})
export class DrawingTemplateControls {
  readonly design = input.required<DesignV2>();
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
    return plan?.kind === 'ready' && (!plan.needsConfirmation || this.accepted());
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
