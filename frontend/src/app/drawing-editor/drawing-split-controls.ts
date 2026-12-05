// الهدف: اختيار اتجاه التقسيم وعدد الخانات ومراجعة القياسات والتجميعة قبل الاعتماد.
// Purpose: Collect split settings and show resulting dimensions and assembly choices before applying.

import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import { Modal } from '../modal';
import { MAX_SECTIONS } from '../../drawing-engine/model/design-v2';
import type { Axis, DesignV2, LeafSection } from '../../drawing-engine/model/design-v2';
import { centimetres } from './drawing-measure-input';
import { parseDrawingSplitCount, planDrawingSplit } from './drawing-split';
import type { DrawingPartialDividerPlacement, DrawingSplitAssemblyChoice, DrawingSplitPreview } from './drawing-split';

@Component({
  selector: 'workshop-drawing-split-controls',
  imports: [Modal],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <workshop-modal [title]="initialDivider() ? 'إضافة قاطع جزئي' : 'تقسيم الخانة'" (closed)="cancelled.emit()">
      <form class="form-stack" (submit)="apply($event)">
        @if (initialDivider(); as divider) {
          <p>
            قاطع {{ divider.axis === 'x' ? 'عمودي' : 'أفقي' }} على بعد
            <bdi dir="ltr">{{ format(divider.offsetTicks, true) }}</bdi> سم
            {{ divider.axis === 'x' ? 'من يسار الخانة' : 'من أعلى الخانة' }}.
          </p>
        } @else {
          <div class="form-grid">
            <label>اتجاه القواطع
              <select #direction id="split-axis" class="select" autofocus [value]="axis()" (change)="changeAxis(direction.value)">
                <option value="x">عمودية · جنب بعض</option>
                <option value="y">أفقية · فوق بعض</option>
              </select>
            </label>
            <label>عدد الخانات
              <input #amount id="split-count" class="input" type="text" dir="ltr" inputmode="numeric"
                maxlength="6" autocomplete="off" [value]="countText()" (input)="changeCount(amount.value)"
                [attr.aria-describedby]="proposal().kind === 'rejected' ? 'split-problem' : null">
            </label>
          </div>
        }

        @if (target().assembly) {
          <label>شو نعمل بالتجميعة الحالية؟
            <select #assembly id="split-assembly" class="select" [value]="assemblyChoice()" [attr.autofocus]="initialDivider() ? '' : null"
              (change)="assemblyChoice.set(assembly.value)">
              <option value="">اختار الاحتفاظ أو الإزالة</option>
              @for (position of positions(); track position) {
                <option [value]="position">احتفظ فيها بالخانة {{ position + 1 }}</option>
              }
              <option value="remove">أزل التجميعة</option>
            </select>
          </label>
        }

        @let result = proposal();
        @if (result.kind === 'rejected') {
          <p id="split-problem" class="split-problem" role="status">{{ result.message }}</p>
        }
        @if (scene(); as preview) {
          <section class="split-preview" aria-labelledby="split-preview-label">
            <h3 id="split-preview-label">القياسات بعد التقسيم <span>العرض × الارتفاع (سم)</span></h3>
            <svg class="split-diagram" dir="ltr" [attr.viewBox]="preview.viewBox" aria-hidden="true">
              @for (pane of preview.panes; track pane.id) {
                <rect [attr.x]="pane.x" [attr.y]="pane.y" [attr.width]="pane.width" [attr.height]="pane.height"
                  [class.retained]="pane.retained" vector-effect="non-scaling-stroke"/>
              }
            </svg>
            <div class="split-preview-details">
              <p>{{ axis() === 'x' ? 'ترتيب الخانات من اليسار لليمين' : 'ترتيب الخانات من فوق لتحت' }}</p>
              <ol class="split-measurements" [attr.tabindex]="preview.panes.length > 4 ? 0 : null">
                @for (pane of preview.panes; track pane.id) {
                  <li>
                    <span>الخانة {{ $index + 1 }}</span>
                    <bdi dir="ltr">{{ pane.measurement }}</bdi>
                    @if (pane.retained) { <small>التجميعة الحالية</small> }
                  </li>
                }
              </ol>
            </div>
          </section>
        }
        @if (result.kind === 'ready' && result.keepAssemblyIn === null) {
          <p class="split-warning">رح تنشال التجميعة من هالخانة. فيك ترجعها بزر التراجع.</p>
        }
        <div class="modal-action">
          <button type="button" class="btn" (click)="cancelled.emit()">إلغاء</button>
          <button type="submit" class="btn btn-primary" [disabled]="result.kind !== 'ready'">
            {{ result.kind === 'ready' && result.keepAssemblyIn === null ? 'قسّم وأزل التجميعة' : 'اعتمد التقسيم' }}
          </button>
        </div>
      </form>
    </workshop-modal>
  `,
  styles: `
    .split-preview { border: 1px solid #d4e0eb; border-radius: .65rem; overflow: hidden; }
    .split-preview h3 { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .25rem .65rem; padding: .65rem .8rem; font-weight: 750; }
    .split-preview h3 span, .split-preview-details p { color: var(--muted); font-size: .82rem; }
    .split-diagram { display: block; inline-size: 100%; block-size: 7rem; background: #edf5fa; padding: .75rem; }
    .split-diagram rect { fill: #f7fbff; stroke: #536d86; stroke-width: 1.5; }
    .split-diagram rect.retained { fill: #b9e3f4; }
    .split-preview-details { padding: .55rem .8rem; }
    .split-measurements { list-style: none; padding: 0; margin: .35rem 0 0; max-block-size: 8rem; overflow: auto; }
    .split-measurements li { display: flex; align-items: baseline; flex-wrap: wrap; gap: .15rem .65rem; padding: .2rem 0; }
    .split-measurements li + li { border-block-start: 1px solid #e4ecf3; }
    .split-measurements bdi { font-weight: 700; font-variant-numeric: tabular-nums; }
    .split-measurements small { color: #24565d; }
    .split-problem, .split-warning { padding: .55rem .7rem; border-radius: .45rem; margin: 0; font-size: .9rem; }
    .split-problem { color: #8e2d24; background: #fff1ee; }
    .split-warning { color: #813d20; background: #fff3e3; }
    .modal-action { flex-wrap: wrap; margin-block-start: 0; }
  `,
})
export class DrawingSplitControls {
  readonly design = input.required<DesignV2>();
  readonly target = input.required<LeafSection>();
  readonly initialDivider = input<DrawingPartialDividerPlacement>();
  readonly confirmed = output<DrawingSplitPreview>();
  readonly cancelled = output<void>();
  protected readonly format = centimetres;
  protected readonly axis = linkedSignal<Axis>(() => this.initialDivider()?.axis ?? 'x');
  protected readonly countText = signal('2');
  protected readonly assemblyChoice = linkedSignal(() => {
    this.initialDivider();
    return '';
  });
  private readonly count = computed(() => this.initialDivider() ? 2 : parseDrawingSplitCount(this.countText()));
  protected readonly positions = computed(() => {
    const count = this.count();
    return count >= 2 && count <= MAX_SECTIONS ? Array.from({ length: count }, (_, index) => index) : [];
  });

  protected readonly proposal = computed(() => {
    const value = this.assemblyChoice();
    const choice: DrawingSplitAssemblyChoice | undefined = value === '' ? undefined
      : value === 'remove' ? 'remove' : Number(value);
    return planDrawingSplit(this.design(), this.target().id, this.axis(), this.initialDivider() ?? this.count(), choice);
  });

  protected readonly scene = computed(() => {
    const proposal = this.proposal();
    if (proposal.kind !== 'ready') return undefined;
    const { bounds, panes, keepAssemblyIn } = proposal;
    // Normalize coordinates only for the SVG thumbnail. The engine bounds are used to display dimensions.
    const scale = 100 / Math.max(bounds.widthTicks, bounds.heightTicks);
    return {
      viewBox: `0 0 ${bounds.widthTicks * scale} ${bounds.heightTicks * scale}`,
      panes: panes.map(({ id, bounds: pane }) => ({
        id,
        x: (pane.leftTicks - bounds.leftTicks) * scale,
        y: (pane.topTicks - bounds.topTicks) * scale,
        width: pane.widthTicks * scale,
        height: pane.heightTicks * scale,
        measurement: `${centimetres(pane.widthTicks)} × ${centimetres(pane.heightTicks)}`,
        retained: keepAssemblyIn === id,
      })),
    };
  });

  protected changeAxis(value: string): void {
    if (value !== 'x' && value !== 'y') return;
    this.axis.set(value);
    this.assemblyChoice.set('');
  }

  protected changeCount(value: string): void {
    const count = this.count();
    this.countText.set(value);
    if (this.count() !== count) this.assemblyChoice.set('');
  }

  protected apply(event: Event): void {
    event.preventDefault();
    const result = this.proposal();
    if (result.kind === 'ready') this.confirmed.emit(result);
  }
}
