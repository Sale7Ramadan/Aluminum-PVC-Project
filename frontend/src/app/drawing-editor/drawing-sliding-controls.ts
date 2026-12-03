// الهدف: تحرير محور السحّاب وترتيب مساراته ومقاسات ألواحه في وضع الإغلاق.
// Purpose: Edit the sliding axis, track depth, and nominal closed panel positions.

import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { spanOn } from '../../drawing-engine/geometry/derive-layout';
import type { Bounds } from '../../drawing-engine/geometry/derive-layout';
import type { Id } from '../../drawing-engine/model/design-v2';
import { centimetres } from './drawing-measure-input';
import type { SlidingDraft, SlidingPanelDraft } from './drawing-sliding-edit';

@Component({
  selector: 'workshop-drawing-sliding-controls',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let configuration = draft();
    <section class="sliding-settings" aria-label="إعداد السحّاب">
      <label>محور توزيع الألواح
        <select #axis id="sliding-axis" class="select" (change)="changeAxis(axis.value)">
          <option value="x" [selected]="configuration.axis === 'x'">أفقي</option>
          <option value="y" [selected]="configuration.axis === 'y'">عمودي</option>
        </select>
      </label>
      <p class="span-note">
        {{ configuration.axis === 'x' ? 'القياس من يسار الخانة' : 'القياس من أعلى الخانة' }}.
        طول المحور <bdi dir="ltr">{{ length() }}</bdi> سم.
      </p>

      <fieldset class="sliding-fieldset">
        <legend>المسارات من الداخل للخلف</legend>
        @for (track of configuration.tracks; track track.key) {
          @let inUse = occupiedTracks().has(track.key);
          <div class="track-row">
            <span>المسار {{ $index + 1 }} @if ($first) { <small>الأقرب للداخل</small> }</span>
            <div class="track-buttons">
              <button type="button" class="btn btn-ghost btn-sm track-forward"
                [attr.aria-label]="'قرّب المسار ' + ($index + 1) + ' للداخل'" [disabled]="$first"
                (click)="moveTrack($index, -1)">للأمام</button>
              <button type="button" class="btn btn-ghost btn-sm track-backward"
                [attr.aria-label]="'بعّد المسار ' + ($index + 1) + ' للخلف'" [disabled]="$last"
                (click)="moveTrack($index, 1)">للخلف</button>
              <button type="button" class="btn btn-ghost btn-sm track-remove"
                [attr.aria-label]="'أزل المسار ' + ($index + 1)" [disabled]="configuration.tracks.length === 1 || inUse"
                (click)="removeTrack(track.key)">حذف</button>
            </div>
          </div>
        }
        @if (configuration.tracks.length > 1 && occupiedTracks().size) {
          <p class="track-hint">إذا المسار مستخدم، انقل ألواحه قبل حذفه.</p>
        }
        <button type="button" class="btn btn-outline btn-sm add-track" (click)="addTrack()">أضف مساراً</button>
      </fieldset>

      <fieldset class="sliding-fieldset">
        <legend>الألواح بوضع الإغلاق</legend>
        @for (panel of configuration.panels; track panel.key) {
          <fieldset class="sliding-panel">
            <legend>اللوح {{ $index + 1 }}</legend>
            <div class="form-grid panel-fields">
              <label>النوع
                <select #kind class="select" data-sliding-kind (change)="changeKind(panel, kind.value)">
                  <option value="sliding" [selected]="panel.kind === 'sliding'">ضلفة سحّابة</option>
                  <option value="fixed" [selected]="panel.kind === 'fixed'">لوح ثابت</option>
                </select>
              </label>
              <label>المسار
                <select #track class="select" data-sliding-track
                  (change)="updatePanel(panel.key, { trackKey: track.value || null })">
                  @if (panel.kind === 'fixed') {
                    <option value="" [selected]="panel.trackKey === null">بلا مسار</option>
                  }
                  @for (track of configuration.tracks; track track.key) {
                    <option [value]="track.key" [selected]="panel.trackKey === track.key">المسار {{ $index + 1 }}</option>
                  }
                </select>
              </label>
              <label>البداية (سم)
                <input #start type="text" class="input" dir="ltr" inputmode="decimal" autocomplete="off" maxlength="64"
                  data-sliding-start [value]="panel.start" (input)="updatePanel(panel.key, { start: start.value })"/>
              </label>
              <label>النهاية (سم)
                <input #end type="text" class="input" dir="ltr" inputmode="decimal" autocomplete="off" maxlength="64"
                  data-sliding-end [value]="panel.end" (input)="updatePanel(panel.key, { end: end.value })"/>
              </label>
            </div>
            @if (panel.kind === 'sliding') {
              <label class="movement">اتجاه الحركة
                <select #direction class="select" data-sliding-direction (change)="changeDirection(panel.key, direction.value)">
                  <option value="negative" [selected]="panel.direction === 'negative'">{{ configuration.axis === 'x' ? 'لليسار' : 'للأعلى' }}</option>
                  <option value="positive" [selected]="panel.direction === 'positive'">{{ configuration.axis === 'x' ? 'لليمين' : 'للأسفل' }}</option>
                  <option value="both" [selected]="panel.direction === 'both'">بالاتجاهين</option>
                </select>
              </label>
            }
            <button type="button" class="btn btn-ghost btn-sm remove-panel"
              [attr.aria-label]="'أزل اللوح ' + ($index + 1)" (click)="removePanel(panel.key)">حذف اللوح</button>
          </fieldset>
        }
        <button type="button" class="btn btn-outline btn-sm add-panel" (click)="addPanel()">أضف لوحاً</button>
      </fieldset>
    </section>
  `,
  styles: `
    :host { display: block; min-inline-size: 0; }
    .sliding-settings { display: grid; gap: .65rem; }
    .sliding-settings :is(input, select, button) { scroll-margin-block: .5rem 7rem; }
    .span-note, .track-hint, small { color: var(--muted); font-size: .82rem; }
    .span-note { margin-block-start: -.35rem; }
    .sliding-fieldset { min-inline-size: 0; border-block-start: 1px solid #d4e0eb; padding-block-start: .3rem; }
    legend { color: #17374b; font-weight: 750; padding-inline-end: .5rem; }
    .track-row { display: flex; flex-wrap: wrap; align-items: center; gap: .15rem .5rem; border-block-end: 1px solid #e3ecf3; }
    .track-row span { flex: 1 0 max-content; }
    .track-buttons { display: flex; flex-wrap: wrap; }
    .track-buttons button { padding-inline: .45rem; }
    .track-hint { margin-block-start: .35rem; }
    .sliding-panel { min-inline-size: 0; padding-block: .3rem; border-block-end: 1px solid #e3ecf3; margin-block-start: .55rem; }
    .panel-fields { align-items: end; gap: .5rem .65rem; }
    .movement { margin-block-start: .4rem; }
    .add-track, .add-panel { margin-block-start: .55rem; }
    .remove-panel, .track-remove { color: #8e3324; }
    .track-remove:disabled { color: var(--muted); opacity: .55; }
    .remove-panel { margin-block-start: .25rem; }
  `,
})
export class DrawingSlidingControls {
  readonly draft = model.required<SlidingDraft>();
  readonly bounds = input.required<Bounds>();

  protected readonly length = computed(() => centimetres(spanOn(this.bounds(), this.draft().axis), true));
  protected readonly occupiedTracks = computed(() => new Set(this.draft().panels.flatMap(panel => panel.trackKey ? [panel.trackKey] : [])));

  protected changeAxis(axis: string): void {
    if (axis === 'x' || axis === 'y') this.draft.update(draft => ({ ...draft, axis }));
  }

  protected addTrack(): void {
    this.draft.update(draft => ({ ...draft, tracks: [...draft.tracks, { key: nextKey(draft.tracks, 'track') }] }));
  }

  protected moveTrack(index: number, offset: number): void {
    this.draft.update(draft => {
      const nextIndex = index + offset;
      if (nextIndex < 0 || nextIndex >= draft.tracks.length) return draft;
      const tracks = [...draft.tracks];
      const [track] = tracks.splice(index, 1);
      tracks.splice(nextIndex, 0, track);
      return { ...draft, tracks };
    });
  }

  protected removeTrack(key: Id): void {
    if (this.occupiedTracks().has(key)) return;
    this.draft.update(draft => draft.tracks.length === 1 ? draft
      : { ...draft, tracks: draft.tracks.filter(track => track.key !== key) });
  }

  protected addPanel(): void {
    this.draft.update(draft => {
      const track = draft.tracks.find(item => !this.occupiedTracks().has(item.key)) ?? draft.tracks[0];
      const panel: SlidingPanelDraft = {
        key: nextKey(draft.panels, 'panel'), kind: 'sliding', trackKey: track?.key ?? null,
        direction: 'both', start: '0', end: this.length(),
      };
      return { ...draft, panels: [...draft.panels, panel] };
    });
  }

  protected removePanel(key: Id): void {
    this.draft.update(draft => ({ ...draft, panels: draft.panels.filter(panel => panel.key !== key) }));
  }

  protected changeKind(panel: SlidingPanelDraft, kind: string): void {
    if (kind === 'fixed' || kind === 'sliding') {
      const trackKey = kind === 'sliding' && panel.trackKey === null
        ? this.draft().tracks[0]?.key ?? null : panel.trackKey;
      this.updatePanel(panel.key, { kind, trackKey });
    }
  }

  protected changeDirection(key: Id, direction: string): void {
    if (direction === 'negative' || direction === 'positive' || direction === 'both') this.updatePanel(key, { direction });
  }

  protected updatePanel(key: Id, change: Partial<Omit<SlidingPanelDraft, 'id' | 'key'>>): void {
    this.draft.update(draft => ({ ...draft, panels: draft.panels.map(panel => panel.key === key ? { ...panel, ...change } : panel) }));
  }
}

function nextKey(items: readonly { readonly key: Id }[], prefix: string): Id {
  const used = new Set(items.map(item => item.key));
  let index = 1;
  while (used.has(prefix + '-' + index)) index++;
  return prefix + '-' + index;
}
