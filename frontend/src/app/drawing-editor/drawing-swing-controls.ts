// الهدف: تحرير ترتيب الألواح والدرف المفصلية وقياس كل عنصر وجهة فتحه.
// Purpose: Edit the order and dimensions of fixed and hinged panels and their individual opening settings.

import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import type { Bounds } from '../../drawing-engine/geometry/derive-layout';
import type { Id } from '../../drawing-engine/model/design-v2';
import { centimetres } from './drawing-measure-input';
import type { SwingDraft, SwingDraftSummary, SwingPanelDraft } from './drawing-swing-edit';

@Component({
  selector: 'workshop-drawing-swing-controls',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let configuration = draft();
    @let dimension = configuration.axis === 'x' ? 'العرض' : 'الارتفاع';
    <section class="swing-settings" aria-label="ترتيب الألواح والدرف المفصلية">
      <label>ترتيب الألواح والدرف
        <select #axis class="select" data-swing-axis (change)="changeAxis(axis.value)">
          <option value="x" [selected]="configuration.axis === 'x'">أفقي من اليسار لليمين</option>
          <option value="y" [selected]="configuration.axis === 'y'">عمودي من الأعلى للأسفل</option>
        </select>
      </label>
      @if (configuration.axis === 'x') {
        <label>طي الدرف
          <select class="select" #fold [value]="configuration.foldSide ?? ''" (change)="changeFold(fold.value)">
            <option value="">مستقلة</option><option value="left">أكورديون لليسار</option><option value="right">أكورديون لليمين</option>
          </select>
        </label>
      }
      @let measures = summary();
      <div class="span-note">
        <div class="span-values">
          <span>عرض الخانة <bdi>{{ format(bounds().widthTicks, true) }} سم</bdi></span>
          <span>ارتفاع الخانة <bdi>{{ format(bounds().heightTicks, true) }} سم</bdi></span>
        </div>
        <div class="span-values">
          <span>
            {{ configuration.axis === 'x' ? 'مجموع العروض المدخلة' : 'مجموع الارتفاعات المدخلة' }}
            <bdi>{{ format(measures.totalTicks, true) }} سم</bdi>
          </span>
          @if (measures.remainingTicks > 0) {
            <span class="span-balance">المتبقّي <bdi>{{ format(measures.remainingTicks, true) }} سم</bdi></span>
          } @else if (measures.remainingTicks < 0) {
            <span class="span-balance">الزيادة <bdi>{{ format(-measures.remainingTicks, true) }} سم</bdi></span>
          } @else if (!measures.incompleteCount) {
            <span class="span-match">المجموع مطابق لقياس الخانة</span>
          }
        </div>
        @if (measures.incompleteCount) {
          <p>كمّل القياسات حتى تظهر كل العناصر بالمعاينة.</p>
        }
      </div>
      @for (panel of configuration.panels; track panel.key) {
        <fieldset class="swing-panel" [attr.data-swing-panel]="$index + 1">
          <legend>{{ panel.kind === 'hinged' ? 'درفة' : 'لوح ثابت' }} {{ $index + 1 }}</legend>
          <div class="form-grid panel-fields">
            <label>النوع
              <select #kind class="select" data-swing-kind (change)="changeKind(panel.key, kind.value)">
                <option value="hinged" [selected]="panel.kind === 'hinged'">درفة مفصلية</option>
                <option value="fixed" [selected]="panel.kind === 'fixed'">لوح ثابت</option>
              </select>
            </label>
            <label>{{ dimension }} (سم)
              <input #size class="input input-bordered" type="text" inputmode="decimal" dir="ltr" data-swing-length
                autocomplete="off" [value]="panel.length" (input)="updatePanel(panel.key, { length: size.value })"/>
            </label>
            @if (panel.kind === 'hinged') {
              <label>جهة المفصل
                <select #edge class="select" data-swing-hinge (change)="changeEdge(panel.key, edge.value)">
                  @for (option of edges(); track option.value) {
                    <option [value]="option.value" [selected]="panel.hingeEdge === option.value">{{ option.label }}</option>
                  }
                </select>
              </label>
              <label>اتجاه الفتح
                <select #direction class="select" data-swing-direction (change)="changeDirection(panel.key, direction.value)">
                  @for (option of directions(); track option.value) {
                    <option [value]="option.value" [selected]="panel.swing === option.value">{{ option.label }}</option>
                  }
                </select>
              </label>
            }
          </div>
          <div class="panel-actions">
            <button type="button" class="btn btn-ghost btn-sm" [disabled]="$first"
              [attr.aria-label]="'قدّم العنصر ' + ($index + 1)" (click)="movePanel($index, -1)">قدّم</button>
            <button type="button" class="btn btn-ghost btn-sm" [disabled]="$last"
              [attr.aria-label]="'أخّر العنصر ' + ($index + 1)" (click)="movePanel($index, 1)">أخّر</button>
            <button type="button" class="btn btn-ghost btn-sm remove-panel" [disabled]="configuration.panels.length === 1"
              [attr.aria-label]="'احذف العنصر ' + ($index + 1)" (click)="removePanel(panel.key)">حذف</button>
          </div>
        </fieldset>
      }
      <button type="button" class="btn btn-outline btn-sm add-panel" data-swing-add (click)="addPanel()">
        أضف لوح أو درفة
      </button>
    </section>
  `,
  styles: `
    :host { display: block; min-inline-size: 0; }
    .swing-settings { display: grid; gap: .65rem; }
    .swing-settings :is(input, select, button) { scroll-margin-block: .5rem 8rem; }
    .span-note {
      display: grid; gap: .2rem; padding: .4rem .65rem;
      border-inline-start: 3px solid #54758b; background: #edf5fa; color: #36556a; font-size: .84rem;
    }
    .span-values { display: flex; flex-wrap: wrap; column-gap: 1.2rem; }
    .span-note bdi { font-weight: 750; }
    .span-balance { color: #783d24; }
    .span-match { color: #285744; }
    .swing-panel {
      min-inline-size: 0; margin: 0; padding: .45rem .65rem .25rem;
      border: 1px solid #d4e0eb; border-radius: .55rem;
    }
    legend { color: #17374b; font-weight: 750; padding-inline: .3rem; }
    .panel-fields { align-items: end; gap: .5rem .65rem; }
    .panel-actions { display: flex; flex-wrap: wrap; gap: 0 .25rem; margin-block-start: .2rem; }
    .panel-actions button { min-inline-size: 2.75rem; }
    .remove-panel { margin-inline-start: auto; color: #8e3324; }
    .add-panel { justify-self: start; }
  `,
})
export class DrawingSwingControls {
  readonly draft = model.required<SwingDraft>();
  readonly bounds = input.required<Bounds>();
  readonly summary = input.required<SwingDraftSummary>();
  readonly edges = input.required<readonly { value: SwingPanelDraft['hingeEdge']; label: string }[]>();
  readonly directions = input.required<readonly { value: SwingPanelDraft['swing']; label: string }[]>();

  protected readonly format = centimetres;

  protected changeFold(side: string): void {
    this.draft.update(draft => ({ ...draft, foldSide: side === 'left' || side === 'right' ? side : undefined }));
  }

  protected changeAxis(axis: string): void {
    if (axis === 'x' || axis === 'y') this.draft.update(draft => ({ ...draft, axis, foldSide: axis === 'x' ? draft.foldSide : undefined }));
  }

  protected changeKind(key: Id, kind: string): void {
    if (kind === 'fixed' || kind === 'hinged') this.updatePanel(key, { kind });
  }

  protected changeEdge(key: Id, value: string): void {
    const edge = this.edges().find(edge => edge.value === value);
    if (edge) this.updatePanel(key, { hingeEdge: edge.value });
  }

  protected changeDirection(key: Id, value: string): void {
    const direction = this.directions().find(direction => direction.value === value);
    if (direction) this.updatePanel(key, { swing: direction.value });
  }

  protected updatePanel(key: Id, change: Partial<Omit<SwingPanelDraft, 'id' | 'key'>>): void {
    this.draft.update(draft => ({
      ...draft, panels: draft.panels.map(panel => panel.key === key ? { ...panel, ...change } : panel),
    }));
  }

  protected addPanel(): void {
    this.draft.update(draft => {
      const used = new Set(draft.panels.map(panel => panel.key));
      let number = draft.panels.length + 1;
      while (used.has('panel-' + number)) number++;
      const panel: SwingPanelDraft = {
        key: 'panel-' + number, kind: 'hinged', hingeEdge: 'left', swing: 'inward', length: '',
      };
      return { ...draft, panels: [...draft.panels, panel] };
    });
  }

  protected movePanel(index: number, offset: number): void {
    this.draft.update(draft => {
      const panels = [...draft.panels];
      const next = index + offset;
      if (next < 0 || next >= panels.length) return draft;
      [panels[index], panels[next]] = [panels[next], panels[index]];
      return { ...draft, panels };
    });
  }

  protected removePanel(key: Id): void {
    this.draft.update(draft => draft.panels.length === 1 ? draft
      : { ...draft, panels: draft.panels.filter(panel => panel.key !== key) });
  }
}
