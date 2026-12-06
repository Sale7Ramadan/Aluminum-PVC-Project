// الهدف: اختيار نطاق القاطع ورؤية أجزائه الحالية والجديدة قبل اعتماد الإضافة.
// Purpose: Select a full-span scope and preview existing and new segments before applying.

import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';
import { Modal } from '../modal';
import { spanOn } from '../../drawing-engine/geometry/derive-layout';
import type { LayoutGeometry } from '../../drawing-engine/geometry/derive-layout';
import type { Axis, DesignV2, Id } from '../../drawing-engine/model/design-v2';
import { drawingFullSpanScopes, reviewDrawingFullSpan } from './drawing-full-span';
import type { DrawingFullSpanCommit, DrawingFullSpanPlacement, FullSpanAssemblyChoice } from './drawing-full-span';
import { centimetres } from './drawing-measure-input';

@Component({
  selector: 'workshop-drawing-full-span-controls',
  imports: [Modal],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <workshop-modal title="قاطع كامل المدى" (closed)="cancelled.emit()">
      <form class="form-stack" (submit)="apply($event)">
        <label>نطاق القاطع
          <select #scope id="full-span-scope" class="select" autofocus (change)="scopeId.set(scope.value)">
            @for (item of scopes(); track item.id) {
              <option [value]="item.id" [selected]="item.id === scopeId()">{{ item.name }}</option>
            }
          </select>
        </label>
        <div class="form-grid">
          <label>اتجاه القاطع
            <select #direction id="full-span-axis" class="select" [value]="axis()" (change)="changeAxis(direction.value)">
              <option value="x">عمودي</option>
              <option value="y">أفقي</option>
            </select>
          </label>
          <label>{{ axis() === 'x' ? 'المسافة من اليسار (سم)' : 'المسافة من الأعلى (سم)' }}
            <input #offset id="full-span-offset" class="input" dir="ltr" inputmode="decimal" autocomplete="off"
              maxlength="64" [value]="offsetText()" (input)="offsetText.set(offset.value)">
          </label>
        </div>

        @let plan = review();
        @let scene = thumbnail();
        <figure class="full-span-preview">
          <figcaption>معاينة النطاق</figcaption>
          <svg dir="ltr" [attr.viewBox]="scene.viewBox" aria-hidden="true">
            <rect class="frame" x="0" y="0" [attr.width]="scene.width" [attr.height]="scene.height" vector-effect="non-scaling-stroke"/>
            @if (scene.scope; as bounds) {
              <rect class="scope" [attr.x]="bounds.x" [attr.y]="bounds.y" [attr.width]="bounds.width"
                [attr.height]="bounds.height" vector-effect="non-scaling-stroke"/>
            }
            @for (line of scene.dividers; track line.id) {
              <line class="base-divider" [attr.x1]="line.x1" [attr.y1]="line.y1"
                [attr.x2]="line.x2" [attr.y2]="line.y2" vector-effect="non-scaling-stroke"/>
            }
            @for (part of scene.parts; track $index) {
              <line [class.new-cut]="part.kind === 'new'" [class.existing-cut]="part.kind === 'existing'"
                [attr.x1]="part.x1" [attr.y1]="part.y1" [attr.x2]="part.x2" [attr.y2]="part.y2"
                vector-effect="non-scaling-stroke"/>
            }
          </svg>
          @if (scene.parts.length) {
            <ul class="span-key">
              @if (scene.hasNew) { <li><span class="key-new"></span>جزء جديد</li> }
              @if (scene.hasExisting) { <li><span class="key-existing"></span>قاطع موجود رح يُستخدم</li> }
            </ul>
          }
        </figure>
        @if (plan?.path; as path) {
          @for (item of path.trace.targets; track $index) {
            @if (item.kind === 'new' && item.leaf.assembly) {
              <label>التجميعة في {{ names().get(item.leaf.id) }}
                <select #assembly class="select" [attr.data-assembly-section]="item.leaf.id"
                  [value]="choices().get(item.leaf.id) ?? ''" (change)="chooseAssembly(item.leaf.id, assembly.value)">
                  <option value="">اختار وين تبقى أو أزلها</option>
                  <option value="first">{{ axis() === 'x' ? 'احتفظ فيها عاليسار' : 'احتفظ فيها فوق' }}</option>
                  <option value="second">{{ axis() === 'x' ? 'احتفظ فيها عاليمين' : 'احتفظ فيها تحت' }}</option>
                  <option value="remove">أزل التجميعة</option>
                </select>
              </label>
            }
          }
        }
        @if (plan?.message; as message) {
          <p class="span-message" [class.error]="message.kind === 'error'" role="status">{{ message.text }}</p>
        }
        @if (plan?.commit?.removesAssembly) {
          <p class="span-warning">رح تنشال التجميعات اللي اخترت إزالتها. فيك ترجعها بزر التراجع.</p>
        }
        <div class="modal-action">
          <button type="button" class="btn" (click)="cancelled.emit()">إلغاء</button>
          <button type="submit" class="btn btn-primary" [disabled]="!plan?.commit">
            {{ plan?.commit?.removesAssembly ? 'أضف القاطع وأزل التجميعات' : 'أضف القاطع' }}
          </button>
        </div>
      </form>
    </workshop-modal>
  `,
  styles: `
    .form-grid { align-items: end; }
    .full-span-preview { margin: 0; border: 1px solid #d4e0eb; border-radius: .65rem; overflow: hidden; }
    .full-span-preview figcaption { padding: .55rem .8rem; font-weight: 750; }
    .full-span-preview svg { display: block; inline-size: 100%; block-size: 9rem; background: #edf5fa; padding: .75rem; }
    .frame { fill: #f9fcff; stroke: #637d95; stroke-width: 1.5; }
    .scope { fill: #dceef8; stroke: #3b7092; stroke-width: 1.8; }
    .base-divider { stroke: #7590a5; stroke-width: 1; }
    .new-cut { stroke: #a84d1e; stroke-width: 3; stroke-dasharray: 5 3; }
    .existing-cut { stroke: #1e5878; stroke-width: 3; }
    .span-key { display: flex; flex-wrap: wrap; gap: .25rem 1rem; padding: .5rem .8rem; font-size: .85rem; }
    .span-key li { display: inline-flex; align-items: center; gap: .4rem; }
    .span-key span { inline-size: 1.4rem; border-block-start: 3px solid #1e5878; }
    .span-key .key-new { border-block-start: 3px dashed #a84d1e; }
    .span-message, .span-warning { padding: .55rem .7rem; margin: 0; border-radius: .45rem; font-size: .9rem; }
    .span-message { color: #24565d; background: #eaf5fa; }
    .span-message.error { color: #8e2d24; background: #fff1ee; }
    .span-warning { color: #813d20; background: #fff3e3; }
    .modal-action { flex-wrap: wrap; margin-block-start: 0; }
    .modal-action .btn { white-space: normal; height: auto; }
    @media (max-width: 480px) {
      .full-span-preview svg { block-size: 7rem; }
    }
  `,
})
export class DrawingFullSpanControls {
  readonly design = input.required<DesignV2>();
  readonly geometry = input.required<LayoutGeometry>();
  readonly initialScope = input<Id>();
  readonly initialPlacement = input<DrawingFullSpanPlacement>();
  readonly confirmed = output<DrawingFullSpanCommit>();
  readonly cancelled = output<void>();

  protected readonly scopes = computed(() => drawingFullSpanScopes(this.design(), this.geometry()));
  protected readonly names = computed(() => new Map(this.scopes().map(({ id, name }) => [id, name])));
  protected readonly scopeId = linkedSignal(() => this.initialPlacement()?.scopeId ?? this.initialScope() ?? this.design().root.id);
  protected readonly axis = linkedSignal<Axis>(() => this.initialPlacement()?.axis ?? 'x');
  private readonly scope = computed(() => this.scopes().find(scope => scope.id === this.scopeId()));
  protected readonly offsetText = linkedSignal(() => {
    const scope = this.scope();
    if (!scope) return '';
    const axis = this.axis();
    const placement = this.initialPlacement();
    if (placement?.scopeId === scope.id && placement.axis === axis) {
      const originTicks = axis === 'x' ? scope.bounds.leftTicks : scope.bounds.topTicks;
      return centimetres(placement.atTicks - originTicks, true);
    }
    return centimetres(Math.floor(spanOn(scope.bounds, axis) / 2), true);
  });
  protected readonly choices = linkedSignal(() => {
    this.initialPlacement();
    this.scopeId();
    this.axis();
    this.offsetText();
    return new Map<Id, FullSpanAssemblyChoice>();
  });
  protected readonly review = computed(() => {
    const scope = this.scope();
    if (scope) return reviewDrawingFullSpan(this.design(), this.geometry(), scope, this.axis(), this.offsetText(), this.choices());
    return undefined;
  });

  protected readonly thumbnail = computed(() => {
    const { widthTicks, heightTicks } = this.design().extent;
    const scale = 100 / Math.max(widthTicks, heightTicks);
    const width = widthTicks * scale;
    const height = heightTicks * scale;
    const bounds = this.scope()?.bounds;
    const path = this.review()?.path;
    const axis = this.axis();
    const parts = path?.trace.targets.map(target => {
      const { leftTicks, topTicks, widthTicks, heightTicks } = target.bounds;
      const start = axis === 'x' ? topTicks : leftTicks;
      const length = axis === 'x' ? heightTicks : widthTicks;
      return { kind: target.kind, ...line(axis, path.atTicks, start, start + length) };
    }) ?? [];
    return {
      width, height, viewBox: `0 0 ${width} ${height}`,
      scope: bounds && { x: bounds.leftTicks * scale, y: bounds.topTicks * scale,
        width: bounds.widthTicks * scale, height: bounds.heightTicks * scale },
      dividers: this.geometry().dividers.map(divider => ({
        id: divider.id, ...line(divider.axis, divider.coordinateTicks, divider.startTicks, divider.endTicks),
      })),
      parts, hasNew: parts.some(part => part.kind === 'new'), hasExisting: parts.some(part => part.kind === 'existing'),
    };

    function line(axis: Axis, coordinate: number, start: number, end: number) {
      const position = coordinate * scale;
      const first = start * scale;
      const last = end * scale;
      return axis === 'x' ? { x1: position, y1: first, x2: position, y2: last }
        : { x1: first, y1: position, x2: last, y2: position };
    }
  });

  protected changeAxis(axis: string): void {
    if (axis === 'x' || axis === 'y') this.axis.set(axis);
  }

  protected chooseAssembly(id: Id, choice: string): void {
    this.choices.update(previous => {
      const next = new Map(previous);
      if (choice === 'first' || choice === 'second' || choice === 'remove') next.set(id, choice);
      else next.delete(id);
      return next;
    });
  }

  protected apply(event: Event): void {
    event.preventDefault();
    const commit = this.review()?.commit;
    if (commit) this.confirmed.emit(commit);
  }
}
