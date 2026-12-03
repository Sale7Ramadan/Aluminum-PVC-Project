// الهدف: عرض جانبي القاطع ومعاينة الدمج ومحتوى الإزالة قبل الاعتماد.
// Purpose: Show the divider's adjacent branches, merge preview, and removal impact before confirmation.

import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import type { Bounds, DividerGeometry, LayoutGeometry } from '../../drawing-engine/geometry/derive-layout';
import type { DesignV2, Id } from '../../drawing-engine/model/design-v2';
import { sectionsIn } from '../../drawing-engine/model/section-tree';
import { Modal } from '../modal';
import { drawingRemovalTarget, reviewDrawingRemoval } from './drawing-divider-removal';
import type { DrawingRemovalCommit } from './drawing-divider-removal';
import { centimetres } from './drawing-measure-input';

@Component({
  selector: 'workshop-drawing-divider-removal-controls',
  imports: [Modal],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <workshop-modal title="إزالة القاطع ودمج الجهتين" (closed)="cancelled.emit()">
      <form class="form-stack" (submit)="apply($event)">
        @let current = target();
        @let proposal = review();
        @if (current) {
          <p class="remove-target">{{ current.label }}</p>
          @if (initial()?.kind === 'chooseSide') {
            <fieldset class="retained-sides">
              <legend>أي جهة بدك تحتفظ بمحتواها؟</legend>
              @for (side of current.sides; track side.section.id) {
                <label class="check-label side-choice">
                  <input class="radio radio-sm" name="keep-side" type="radio"
                    [attr.data-removal-side]="side.section.id" [attr.autofocus]="$first ? '' : null"
                    [checked]="kept() === side.section.id" (change)="kept.set(side.section.id)"/>
                  <span><strong>{{ side.label }}</strong><small>{{ side.contents }}</small></span>
                </label>
              }
            </fieldset>
          }
          @let scene = thumbnail();
          <figure class="removal-preview">
            <figcaption>
              {{ proposal && proposal.kind === 'ready' ? 'الشكل بعد الدمج' : 'القاطع والجهتان المتجاورتان' }}
              @if (proposal && proposal.kind === 'ready') {
                <span class="merged-size">
                  العرض <bdi dir="ltr">{{ format(proposal.commit.bounds.widthTicks) }}</bdi>
                  × الارتفاع <bdi dir="ltr">{{ format(proposal.commit.bounds.heightTicks) }}</bdi> سم
                </span>
              }
            </figcaption>
            <svg dir="ltr" [attr.viewBox]="scene.viewBox" aria-hidden="true">
              <rect class="frame" x="0" y="0" [attr.width]="scene.width" [attr.height]="scene.height" vector-effect="non-scaling-stroke"/>
              @for (pane of scene.configured; track pane.id) {
                <rect class="assembly" [attr.x]="pane.x" [attr.y]="pane.y" [attr.width]="pane.width" [attr.height]="pane.height"/>
              }
              @for (area of scene.areas; track $index) {
                <rect class="merge-area" [class.kept-area]="area.retained" [attr.x]="area.x" [attr.y]="area.y"
                  [attr.width]="area.width" [attr.height]="area.height" vector-effect="non-scaling-stroke"/>
              }
              @for (line of scene.lines; track line.id) {
                <line class="divider" [attr.x1]="line.x1" [attr.y1]="line.y1" [attr.x2]="line.x2" [attr.y2]="line.y2"
                  vector-effect="non-scaling-stroke"/>
              }
              @for (line of scene.removed; track line.id) {
                <line class="removed-divider" [attr.x1]="line.x1" [attr.y1]="line.y1"
                  [attr.x2]="line.x2" [attr.y2]="line.y2" vector-effect="non-scaling-stroke"/>
              }
            </svg>
            <ul class="removal-key">
              <li><span class="deleted-key"></span>قاطع رح ينشال</li>
              @if (proposal && proposal.kind === 'ready') { <li><span class="merged-key"></span>النطاق المدمج</li> }
            </ul>
          </figure>
        }
        @if (proposal && proposal.kind === 'ready') {
          @let impact = proposal.commit;
          @let scrollImpact = impact.removedDividers.length + impact.removedAssemblies.length
            + impact.affectedGroups.length + (impact.removedLocks ? 1 : 0) > 4;
          <section class="removal-impact" aria-labelledby="removal-impact-title">
            <h3 id="removal-impact-title">أثر الإزالة</h3>
            <ul [class.scroll-impact]="scrollImpact" [attr.tabindex]="scrollImpact ? 0 : null">
              @for (divider of impact.removedDividers; track divider.id) {
                <li>إزالة {{ divider.label }}</li>
              }
              @for (assembly of impact.removedAssemblies; track assembly.id) {
                <li>إزالة {{ assembly.label }}</li>
              }
              @if (impact.removedLocks) { <li>عدد القياسات اللي رح ينشال تثبيتها {{ impact.removedLocks }}</li> }
              @for (group of impact.affectedGroups; track group.id) {
                <li>
                  {{ group.label }} ·
                  {{ group.remaining ? 'بيبقى ' + group.remaining + ' من ' + group.before + ' بمجموعته' : 'بتنحلّ المجموعة' }}
                </li>
              }
            </ul>
          </section>
        }
        @if (proposal && proposal.kind === 'rejected') {
          <p class="removal-error" role="status">{{ proposal.message }}</p>
        }
        <div class="modal-action">
          <button type="button" class="btn" (click)="cancelled.emit()">إلغاء</button>
          <button type="submit" class="btn btn-primary" [disabled]="proposal?.kind !== 'ready'">أزل القاطع وادمج الجهتين</button>
        </div>
      </form>
    </workshop-modal>
  `,
  styles: `
    .remove-target { margin: 0; color: #17374b; font-weight: 750; }
    .retained-sides { min-inline-size: 0; }
    legend { font-size: .9rem; font-weight: 750; margin-block-end: .25rem; }
    .side-choice { min-block-size: 44px; border-block-end: 1px solid #dce7ef; padding: .25rem 0; }
    .side-choice span { display: grid; gap: .05rem; }
    .side-choice small { color: var(--muted); }
    .removal-preview { margin: 0; border: 1px solid #d4e0eb; border-radius: .65rem; overflow: hidden; }
    figcaption { display: flex; flex-wrap: wrap; justify-content: space-between; gap: .2rem .75rem; padding: .55rem .8rem; font-weight: 750; }
    .merged-size { color: #24565d; font-size: .83rem; font-variant-numeric: tabular-nums; }
    .removal-preview svg { display: block; inline-size: 100%; block-size: 8rem; padding: .7rem; background: #edf5fa; }
    .frame { fill: #f9fcff; stroke: #647d94; stroke-width: 1.5; }
    .assembly { fill: #bce4f3; }
    .merge-area { fill: #22578212; stroke: #436f8f; stroke-width: 1; }
    .merge-area.kept-area { fill: #2b775928; stroke: #267259; stroke-width: 2; }
    .divider { stroke: #637d95; stroke-width: 1.2; }
    .removed-divider { stroke: #ad4b20; stroke-width: 2; stroke-dasharray: 5 4; }
    .removal-key { display: flex; flex-wrap: wrap; gap: .25rem .85rem; padding: .45rem .8rem; font-size: .8rem; }
    .removal-key li { display: inline-flex; align-items: center; gap: .35rem; }
    .deleted-key { inline-size: 1.2rem; border-block-start: 2px dashed #ad4b20; }
    .merged-key { inline-size: .85rem; block-size: .65rem; background: #2b775928; border: 1px solid #267259; }
    .removal-impact, .removal-error { color: #813d20; background: #fff3e3; padding: .5rem .75rem; border-radius: .45rem; font-size: .88rem; }
    .removal-impact h3 { font-weight: 750; margin-block-end: .15rem; }
    .removal-impact ul { list-style: disc; padding-inline-start: 1.1rem; }
    .removal-impact .scroll-impact { max-block-size: 6.5rem; overflow: auto; }
    .removal-error { color: #8e2d24; background: #fff1ee; }
    .modal-action { flex-wrap: wrap; margin-block-start: 0; }
    .modal-action .btn { white-space: normal; height: auto; }
    @media (max-width: 480px) { .removal-preview svg { block-size: 6.5rem; } }
  `,
})
export class DrawingDividerRemovalControls {
  readonly design = input.required<DesignV2>();
  readonly geometry = input.required<LayoutGeometry>();
  readonly dividerId = input.required<Id>();
  readonly confirmed = output<DrawingRemovalCommit>();
  readonly cancelled = output<void>();
  protected readonly kept = signal<Id | undefined>(undefined);
  protected readonly format = centimetres;
  protected readonly target = computed(() => drawingRemovalTarget(this.design(), this.geometry(), this.dividerId()));
  protected readonly initial = computed(() => {
    const target = this.target();
    return target && reviewDrawingRemoval(this.design(), this.geometry(), target);
  });
  protected readonly review = computed(() => {
    const target = this.target();
    const kept = this.kept();
    if (!target) return { kind: 'rejected', message: 'حدّد قاطعاً صالحاً للإزالة من الرسم.' } as const;
    return kept ? reviewDrawingRemoval(this.design(), this.geometry(), target, kept) : this.initial();
  });

  protected readonly thumbnail = computed(() => {
    const target = this.target();
    const review = this.review();
    const commit = review?.kind === 'ready' ? review.commit : undefined;
    const { widthTicks, heightTicks } = this.design().extent;
    const scale = 100 / Math.max(widthTicks, heightTicks);
    const width = widthTicks * scale;
    const height = heightTicks * scale;
    const keptId = this.kept();
    const areas = commit ? [{ ...box(commit.bounds), retained: true }]
      : (target?.sides.map(side => ({ ...box(side.bounds), retained: side.section.id === keptId })) ?? []);
    const original = this.geometry();
    const shown = commit?.geometry ?? original;
    const configuredIds = new Set([...sectionsIn((commit?.design ?? this.design()).root)].flatMap(section =>
      section.kind === 'leaf' && section.assembly ? [section.id] : [],
    ));
    const removedIds = new Set(commit?.removedDividers.map(divider => divider.id) ?? [this.dividerId()]);
    return {
      viewBox: `-1 -1 ${width + 2} ${height + 2}`, width, height, areas,
      configured: shown.sections.filter(pane => configuredIds.has(pane.id)).map(pane => ({ id: pane.id, ...box(pane.bounds) })),
      lines: shown.dividers.map(line),
      removed: original.dividers.filter(divider => removedIds.has(divider.id)).map(line),
    };

    function box({ leftTicks, topTicks, widthTicks, heightTicks }: Bounds) {
      return { x: leftTicks * scale, y: topTicks * scale, width: widthTicks * scale, height: heightTicks * scale };
    }

    function line({ id, axis, coordinateTicks, startTicks, endTicks }: DividerGeometry) {
      const position = coordinateTicks * scale;
      const start = startTicks * scale;
      const end = endTicks * scale;
      return axis === 'x' ? { id, x1: position, y1: start, x2: position, y2: end }
        : { id, x1: start, y1: position, x2: end, y2: position };
    }
  });

  protected apply(event: Event): void {
    event.preventDefault();
    const review = this.review();
    if (review?.kind === 'ready') this.confirmed.emit(review.commit);
  }
}
