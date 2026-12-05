// الهدف: اختيار القواطع وإظهار أثر الربط أو فك العضوية قبل الاعتماد.
// Purpose: Select dividers and show the result of linking or unlinking before confirmation.

import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import type { DividerGeometry, LayoutGeometry } from '../../drawing-engine/geometry/derive-layout';
import type { DesignV2, Id, Ticks } from '../../drawing-engine/model/design-v2';
import { linksMultipleDividers } from '../../drawing-engine/operations/link-dividers';
import { Modal } from '../modal';
import { drawingAlignmentOptions, reviewDrawingLink, reviewDrawingUnlink } from './drawing-alignment';
import type { DrawingAlignmentCommit } from './drawing-alignment';
import { centimetres } from './drawing-measure-input';

@Component({
  selector: 'workshop-drawing-alignment-controls',
  imports: [Modal],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (options(); as options) {
      <workshop-modal [title]="options.group ? 'فكّ ارتباط القاطع' : 'ربط قواطع'" (closed)="cancelled.emit()">
        <form class="form-stack" (submit)="apply($event)">
          @if (options.group) {
            <div class="alignment-reference">
              <strong>{{ options.anchor.label }}</strong>
              <span>رح يبقى كل قاطع بموضعه الحالي.</span>
            </div>
            @if (unlinkNote(); as note) { <p class="alignment-note">{{ note }}</p> }
          } @else {
            <div class="alignment-reference">
              <strong>{{ options.anchor.label }} هو المرجع</strong>
              <span>موضعه <bdi dir="ltr">{{ format(options.anchor.coordinateTicks) }}</bdi> سم</span>
            </div>
            @if (options.candidates.length) {
              <fieldset class="alignment-pick">
                <legend>اختار القواطع اللي بدك تربطها بالمرجع</legend>
                <div class="alignment-options">
                  @for (divider of options.candidates; track divider.id) {
                    <label class="check-label">
                      <input class="checkbox checkbox-sm" type="checkbox" [attr.data-alignment-divider]="divider.id"
                        [attr.autofocus]="$first ? '' : null" [checked]="selected().has(divider.id)"
                        (change)="toggle(divider.id, $event)"/>
                      <span>{{ divider.label }}</span>
                      <span class="option-position"><bdi dir="ltr">{{ format(divider.coordinateTicks) }}</bdi> سم</span>
                    </label>
                  }
                </div>
              </fieldset>
            } @else {
              <p class="alignment-note">ما في قاطع مستقل بنفس الاتجاه لحتى تربطه بالمرجع.</p>
            }
          }
          @let plan = review();
          @let scene = thumbnail();
          <figure class="alignment-preview">
            <figcaption>{{ options.group ? 'مواضع القواطع بعد الفكّ' : 'معاينة المواضع بعد الربط' }}</figcaption>
            <svg dir="ltr" [attr.viewBox]="scene.viewBox" aria-hidden="true">
              <rect class="frame" x="0" y="0" [attr.width]="scene.width" [attr.height]="scene.height"
                vector-effect="non-scaling-stroke"/>
              @for (line of scene.previous; track line.id) {
                <line class="previous" [attr.x1]="line.x1" [attr.y1]="line.y1"
                  [attr.x2]="line.x2" [attr.y2]="line.y2" vector-effect="non-scaling-stroke"/>
              }
              @for (line of scene.lines; track line.id) {
                <line class="divider" [class.reference]="line.id === dividerId()" [class.member]="scene.members.has(line.id)"
                  [attr.x1]="line.x1" [attr.y1]="line.y1" [attr.x2]="line.x2" [attr.y2]="line.y2"
                  vector-effect="non-scaling-stroke"/>
              }
            </svg>
            @if (scene.previous.length) {
              <ul class="alignment-key">
                <li><span class="key-before"></span>الموضع السابق</li>
                <li><span class="key-reference"></span>المرجع</li>
                <li><span class="key-after"></span>الموضع بعد الربط</li>
              </ul>
            }
            @if (plan && plan.kind === 'ready' && plan.commit.changes.length) {
              <ul class="alignment-changes" [attr.tabindex]="plan.commit.changes.length > 4 ? 0 : null">
                @for (change of plan.commit.changes; track change.id) {
                  @let exact = format(change.before) === format(change.after);
                  <li>
                    <strong>{{ change.label }}</strong>
                    <span>من <bdi dir="ltr">{{ format(change.before, exact) }}</bdi>
                      إلى <bdi dir="ltr">{{ format(change.after, exact) }}</bdi> سم</span>
                  </li>
                }
              </ul>
            }
          </figure>
          @if (plan && plan.kind === 'ready' && !options.group && !plan.commit.changes.length) {
            <p class="alignment-note">القواطع المختارة على نفس الموضع. الربط رح يجمعها على قياسها الحالي.</p>
          }
          @if (plan && (plan.kind === 'rejected' || plan.kind === 'unchanged')) {
            <p class="alignment-note" [class.error]="plan.kind === 'rejected'" role="status">{{ plan.message }}</p>
          }
          <div class="modal-action">
            <button type="button" class="btn" (click)="cancelled.emit()">إلغاء</button>
            <button type="submit" class="btn btn-primary" [disabled]="plan?.kind !== 'ready'">
              {{ options.group ? 'فكّ ارتباط القاطع' : 'اربط القواطع' }}
            </button>
          </div>
        </form>
      </workshop-modal>
    }
  `,
  styles: `
    .alignment-reference {
      display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .25rem .75rem;
      padding: .55rem .8rem; color: #17374b; background: #edf5fa; border-inline-start: 3px solid #1e5878;
    }
    .alignment-reference span, .alignment-note { font-size: .9rem; }
    .alignment-pick { min-inline-size: 0; }
    .alignment-pick legend { font-size: .9rem; font-weight: 750; margin-block-end: .25rem; }
    .alignment-options { max-block-size: 11rem; overflow: auto; padding: .2rem .4rem; }
    .alignment-options label { flex-wrap: wrap; border-block-end: 1px solid #dce7ef; margin: 0; padding-block: .3rem; }
    .option-position { margin-inline-start: auto; color: var(--muted); font-variant-numeric: tabular-nums; }
    .alignment-preview { margin: 0; border: 1px solid #d4e0eb; border-radius: .65rem; overflow: hidden; }
    figcaption { padding: .55rem .8rem; font-weight: 750; }
    .alignment-preview svg { display: block; inline-size: 100%; block-size: 9rem; padding: .75rem; background: #edf5fa; }
    .frame { fill: #f9fcff; stroke: #637d95; stroke-width: 1.5; }
    .divider { stroke: #7590a5; stroke-width: 1.2; }
    .divider.member { stroke: #16705f; stroke-width: 3; }
    .divider.reference { stroke: #1e5878; stroke-width: 3; }
    .previous { stroke: #a84d1e; stroke-width: 2; stroke-dasharray: 5 4; }
    .alignment-key { display: flex; flex-wrap: wrap; gap: .2rem .85rem; padding: .45rem .8rem; font-size: .8rem; }
    .alignment-key li { display: inline-flex; align-items: center; gap: .35rem; }
    .alignment-key span { inline-size: 1.1rem; border-block-start: 3px solid #1e5878; }
    .alignment-key .key-before { border-block-start: 3px dashed #a84d1e; }
    .alignment-key .key-after { border-color: #16705f; }
    .alignment-changes { max-block-size: 8rem; overflow: auto; padding: 0 .8rem .4rem; font-size: .88rem; }
    .alignment-changes li { display: flex; flex-wrap: wrap; gap: .1rem .8rem; border-block-start: 1px solid #dce7ef; padding-block: .3rem; }
    .alignment-note { color: #24565d; background: #eaf5fa; padding: .55rem .7rem; border-radius: .45rem; }
    .alignment-note.error { color: #8e2d24; background: #fff1ee; }
    .modal-action { flex-wrap: wrap; margin-block-start: 0; }
    @media (max-width: 480px) {
      .alignment-preview svg { block-size: 7rem; }
    }
  `,
})
export class DrawingAlignmentControls {
  readonly design = input.required<DesignV2>();
  readonly geometry = input.required<LayoutGeometry>();
  readonly dividerId = input.required<Id>();
  readonly confirmed = output<DrawingAlignmentCommit>();
  readonly cancelled = output<void>();

  protected readonly format = centimetres;
  protected readonly selected = signal<ReadonlySet<Id>>(new Set());
  protected readonly options = computed(() => drawingAlignmentOptions(this.design(), this.geometry(), this.dividerId()));
  protected readonly review = computed(() => {
    const options = this.options();
    if (!options) return undefined;
    return options.group
      ? reviewDrawingUnlink(this.design(), this.geometry(), this.dividerId())
      : reviewDrawingLink(this.design(), this.geometry(), this.dividerId(), [...this.selected()]);
  });

  protected readonly unlinkNote = computed(() => {
    const group = this.options()?.group;
    const plan = this.review();
    if (!group || plan?.kind !== 'ready') return undefined;
    const remaining = plan.commit.design.alignmentGroups.find(next => next.id === group.id);
    return !remaining || !linksMultipleDividers(remaining)
      ? 'بعد الفكّ، كل قاطع رح يتحرّك لحاله.'
      : 'القواطع الباقية بتضل مرتبطة ببعض.';
  });

  protected readonly thumbnail = computed(() => {
    const { widthTicks, heightTicks } = this.design().extent;
    const scale = 100 / Math.max(widthTicks, heightTicks);
    const width = widthTicks * scale;
    const height = heightTicks * scale;
    const plan = this.review();
    const commit = plan?.kind === 'ready' ? plan.commit : undefined;
    const original = this.geometry().dividers;
    const group = this.options()?.group;
    const remaining = commit?.design.alignmentGroups.find(item => item.id === group?.id && linksMultipleDividers(item));
    const members = new Set(group ? (commit ? remaining?.dividerIds : group.dividerIds) : this.selected());
    const moved = new Set(commit?.changes.map(change => change.id));
    for (const id of moved) members.add(id);
    return {
      width, height, viewBox: `0 0 ${width} ${height}`, members,
      previous: original.filter(divider => moved.has(divider.id)).map(project),
      lines: (commit?.geometry.dividers ?? original).map(project),
    };

    function project({ id, axis, coordinateTicks, startTicks, endTicks }: DividerGeometry) {
      const position = coordinateTicks * scale;
      const start = startTicks * scale;
      const end = endTicks * scale;
      return axis === 'x' ? { id, x1: position, y1: start, x2: position, y2: end }
        : { id, x1: start, y1: position, x2: end, y2: position };
    }
  });

  protected toggle(id: Id, event: Event): void {
    const checked = (event.currentTarget as HTMLInputElement).checked;
    this.selected.update(selection => {
      const next = new Set(selection);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  protected apply(event: Event): void {
    event.preventDefault();
    const review = this.review();
    if (review?.kind === 'ready') this.confirmed.emit(review.commit);
  }
}
