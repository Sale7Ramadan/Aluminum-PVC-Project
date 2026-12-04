// الهدف: عرض خيارات النسخ والعكس ومعاينة النتيجة وتأكيد أثر النسخ.
// Purpose: Show copy and mirror choices, preview the result, and confirm copy impacts.

import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import { deriveLayout } from '../../drawing-engine/geometry/derive-layout';
import type { LayoutGeometry } from '../../drawing-engine/geometry/derive-layout';
import { deriveOpeningLayout } from '../../drawing-engine/geometry/derive-opening-layout';
import type { Axis, DesignV2, Id } from '../../drawing-engine/model/design-v2';
import { Modal } from '../modal';
import { drawingFullSpanScopes } from './drawing-full-span';
import { centimetres } from './drawing-measure-input';
import type { DrawingSelection } from './drawing-selection';
import { DrawingSvg } from './drawing-svg';
import { reviewDrawingCopy, reviewDrawingMirror } from './drawing-transform';
import type { DrawingTransformCommit, DrawingTransformOperation } from './drawing-transform';

@Component({
  selector: 'workshop-drawing-transform-controls',
  imports: [Modal, DrawingSvg],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let copy = operation() === 'copy';
    @let plan = review();
    @let impact = plan && plan.kind === 'ready' ? plan.impact : undefined;
    <workshop-modal [title]="copy ? 'نسخ قسم إلى خانة' : 'عكس المخطّط بالكامل'" [wide]="true" (closed)="cancelled.emit()">
      <form class="form-stack" (submit)="apply($event)">
        <div class="transform-body">
          <div class="form-stack">
            @if (copy) {
              <label>القسم المصدر
                <select #source id="copy-source" class="select" autofocus (change)="sourceId.set(source.value)">
                  <option value="" [selected]="!sourceId()" disabled>اختار القسم اللي بدك تنسخه</option>
                  @for (scope of scopes(); track scope.id) {
                    <option [value]="scope.id" [selected]="sourceId() === scope.id">{{ scope.label }}</option>
                  }
                </select>
              </label>
              <label>خانة الوجهة
                <select #target id="copy-target" class="select" [disabled]="!sourceId()" (change)="targetId.set(target.value)">
                  <option value="" [selected]="!targetId()" disabled>اختار الخانة اللي بدك تنسخ إلها</option>
                  @for (scope of targets(); track scope.id) {
                    <option [value]="scope.id" [selected]="targetId() === scope.id">{{ scope.label }}</option>
                  }
                </select>
              </label>
            } @else {
              <label>اتجاه العكس من الداخل
                <select #direction id="mirror-axis" class="select" autofocus (change)="chooseAxis(direction.value)">
                  <option value="x" [selected]="axis() === 'x'">يمين ↔ يسار</option>
                  <option value="y" [selected]="axis() === 'y'">أعلى ↔ أسفل</option>
                </select>
              </label>
            }

            @if (plan && plan.kind !== 'ready') {
              <p class="transform-note" [class.error]="plan.kind === 'rejected'" role="status">{{ plan.message }}</p>
            }
            @if (impact) {
              <div class="copy-impact">
                @if (impact.replacedAssembly) {
                  <p>النسخ رح يستبدل التجميعة الموجودة بخانة الوجهة <strong>{{ impact.replacedAssembly }}</strong>.</p>
                }
                @if (impact.detachedGroupIds.length) {
                  <p>عدد مجموعات الربط اللي ما رح تنتقل للنسخة <strong>{{ impact.detachedGroupIds.length }}</strong>.
                    الربط بيضل موجود بالمصدر.</p>
                }
                <label class="check-label">
                  <input #accept id="copy-confirm" type="checkbox" class="checkbox checkbox-sm"
                    [checked]="accepted()" (change)="accepted.set(accept.checked)"/>
                  <span>موافق على أثر النسخ الموضّح</span>
                </label>
              </div>
            }
          </div>
          @let view = scene();
          <figure class="transform-preview">
            <figcaption>
              @if (plan?.kind === 'ready') {
                {{ copy ? 'معاينة النتيجة بعد النسخ' : 'معاينة النتيجة بعد العكس' }}
              } @else {
                المخطّط الحالي من الداخل
              }
            </figcaption>
            <workshop-drawing-svg [previewOnly]="true" [geometry]="view.geometry" [openings]="view.openings"
              [selection]="view.selection"/>
          </figure>
        </div>
        <div class="modal-action">
          <button type="button" class="btn" (click)="cancelled.emit()">إلغاء</button>
          <button type="submit" class="btn btn-primary" [disabled]="!ready()">
            {{ copy ? 'اعتمد النسخ' : 'اعتمد العكس' }}
          </button>
        </div>
      </form>
    </workshop-modal>
  `,
  styles: `
    .transform-body { display: grid; gap: .85rem; align-items: start; }
    .transform-body > * { min-inline-size: 0; }
    .transform-preview { margin: 0; border: 1px solid #d4e0eb; border-radius: .65rem; overflow: hidden; }
    figcaption { padding: .5rem .75rem; color: #17374b; font-weight: 750; }
    .transform-note, .copy-impact { border-radius: .45rem; padding: .55rem .75rem; font-size: .9rem; }
    .transform-note { background: #edf5fa; color: #24565d; }
    .transform-note.error { background: #fff1ee; color: #8e2d24; }
    .copy-impact { display: grid; gap: .35rem; color: #783d24; background: #fff3e3; }
    .copy-impact .check-label { margin: 0; min-block-size: 44px; }
    .modal-action { flex-wrap: wrap; margin-block-start: 0; }
    @media (min-width: 740px) {
      .transform-body { grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr); }
    }
  `,
})
export class DrawingTransformControls {
  readonly operation = input.required<DrawingTransformOperation>();
  readonly design = input.required<DesignV2>();
  readonly geometry = input.required<LayoutGeometry>();
  readonly initialSource = input<Id>();
  readonly confirmed = output<DrawingTransformCommit>();
  readonly cancelled = output<void>();

  protected readonly axis = signal<Axis>('x');
  protected readonly sourceId = linkedSignal(() => this.initialSource() ?? '');
  protected readonly targetId = linkedSignal(() => {
    this.sourceId();
    return '';
  });
  protected readonly scopes = computed(() => drawingFullSpanScopes(this.design(), this.geometry()).map(scope => ({
    id: scope.id,
    label: scope.name + ' (' + centimetres(scope.bounds.widthTicks) + ' × ' + centimetres(scope.bounds.heightTicks) + ' سم)',
  })));
  protected readonly targets = computed(() => {
    const sourceId = this.sourceId();
    const leafIds = new Set(this.geometry().sections.filter(section => section.kind === 'leaf').map(section => section.id));
    return this.scopes().filter(scope => scope.id !== sourceId && leafIds.has(scope.id));
  });

  protected readonly review = computed(() => {
    const design = this.design();
    if (this.operation() === 'mirror') return reviewDrawingMirror(design, this.axis());
    const sourceId = this.sourceId();
    const targetId = this.targetId();
    return sourceId && targetId ? reviewDrawingCopy(design, sourceId, targetId) : undefined;
  });
  protected readonly accepted = linkedSignal(() => {
    this.review();
    return false;
  });
  protected readonly ready = computed(() => {
    const plan = this.review();
    return plan?.kind === 'ready' && (!plan.impact || this.accepted());
  });
  protected readonly scene = computed(() => {
    const review = this.review();
    const candidate = review?.kind === 'ready' ? review.commit : undefined;
    const design = candidate?.design ?? this.design();
    const geometry = candidate ? deriveLayout(design) : this.geometry();
    const id = candidate?.operation === 'copy' ? candidate.copiedSectionId : this.sourceId();
    const selection: DrawingSelection | null = this.operation() === 'copy' && id
      ? { kind: id === design.root.id ? 'frame' : 'section', id } : null;
    return { geometry, openings: deriveOpeningLayout(design.root, geometry), selection };
  });

  protected chooseAxis(axis: string): void {
    if (axis === 'x' || axis === 'y') this.axis.set(axis);
  }

  protected apply(event: Event): void {
    event.preventDefault();
    const plan = this.review();
    if (plan?.kind === 'ready' && this.ready()) this.confirmed.emit(plan.commit);
  }
}
