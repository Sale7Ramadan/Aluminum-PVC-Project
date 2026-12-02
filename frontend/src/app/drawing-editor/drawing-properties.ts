// الهدف: عرض خصائص العنصر المحدد وتحرير قياساته بالسنتيمتر من لوحة عربية.
// Purpose: Display selected drawing properties in Arabic and edit measurements in centimetres.

import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';
import type { LayoutGeometry } from '../../drawing-engine/geometry/derive-layout';
import type { DesignV2, Section, Ticks } from '../../drawing-engine/model/design-v2';
import { findSection } from '../../drawing-engine/model/section-tree';
import { sameDrawingSelection } from './drawing-selection';
import type { DrawingSelection } from './drawing-selection';
import type { DrawingDimensionEdit, DrawingDimensionField } from './drawing-dimension-edit';
import type { DrawingDimensionFeedback } from './drawing-edit-session';
import { centimetres, isUnchangedDrawingMeasurement } from './drawing-measure-input';

type PropertyRow =
  | { readonly label: string; readonly value: string; readonly ticks?: never; readonly field?: never }
  | { readonly label: string; readonly ticks: Ticks; readonly field?: DrawingDimensionField };

function measurementRow(label: string, field: DrawingDimensionField, ticks: Ticks, locked = false): PropertyRow {
  return { label, ticks, field: locked ? undefined : field };
}
const lockStatus = (ticks: number | undefined) => ticks === undefined ? 'غير مثبّت' : 'مثبّت';
const swingNames = { hinged: 'تجميعة مفصلية', tilt: 'تجميعة قلّابة', tiltTurn: 'تجميعة فتح وميل' };

function assemblyName(section: Section): string {
  const assembly = section.kind === 'leaf' ? section.assembly : null;
  if (!assembly) return 'غير مكوّنة';
  if (assembly.kind === 'fixed') return 'لوح ثابت';
  if (assembly.kind === 'sliding') return 'تجميعة سحّابة';

  const mechanisms = new Set(assembly.panels.map(({ panel }) => panel.kind).filter(kind => kind !== 'fixed'));
  const [kind] = mechanisms;
  return mechanisms.size === 1 ? swingNames[kind] : 'تجميعة بأنواع فتح متعددة';
}

@Component({
  selector: 'workshop-drawing-properties',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <aside class="properties" aria-label="خصائص الرسم">
      <h2>الخصائص</h2>
      <label for="drawing-target">العنصر المحدد</label>
      <select #picker id="drawing-target" class="select" data-drawing-picker
        [value]="selectedKey()" [disabled]="editingBlocked()" (change)="choose(picker.value)" (keydown)="navigate($event, picker)">
        <option value="">اختر عنصراً</option>
        <option [value]="frameOption().key">{{ frameOption().label }}</option>
        @if (sections().length) {
          <optgroup label="الخانات">
            @for (option of sections(); track option.key) {
              <option [value]="option.key">{{ option.label }}</option>
            }
          </optgroup>
        }
        @if (dividers().length) {
          <optgroup label="القواطع">
            @for (option of dividers(); track option.key) {
              <option [value]="option.key">{{ option.label }}</option>
            }
          </optgroup>
        }
      </select>
      <div class="property-content" aria-live="polite">
        @if (details(); as item) {
          <div class="property-heading" data-drawing-edit>
            <h3>{{ item.title }}</h3>
            <button class="btn btn-sm btn-ghost precision-toggle" type="button"
              [attr.aria-pressed]="exact()" [disabled]="editingBlocked()" (click)="togglePrecision()">
              {{ exact() ? 'عرض مختصر' : 'إظهار الدقة الكاملة' }}
            </button>
          </div>
          <dl>
            @for (row of item.rows; track row.label) {
              @if (row.field; as field) {
                @let error = fieldError(field);
                <div class="editable-row" data-drawing-edit>
                  <dt><label [for]="fieldId(field)">{{ row.label }} (سم)</label></dt>
                  <dd>
                    <form class="measure-form" (submit)="apply($event, field, measurement.value)">
                      <input #measurement class="input" type="text" inputmode="decimal" dir="ltr"
                        autocomplete="off" spellcheck="false" maxlength="64" [id]="fieldId(field)"
                        [value]="drafts()[field] ?? format(row.ticks, exact())" [disabled]="editingBlocked()"
                        [attr.aria-invalid]="error ? 'true' : null"
                        [attr.aria-describedby]="error ? fieldId(field) + '-error' : null"
                        (input)="writeDraft(field, measurement.value)" (keydown.enter)="apply($event, field, measurement.value)"
                        (keydown.escape)="cancelDraft($event, field)"/>
                      <button class="btn btn-sm" type="submit" [disabled]="editingBlocked()"
                        [attr.aria-label]="'تطبيق ' + row.label">تطبيق</button>
                    </form>
                    @if (error) {
                      <p class="measure-error" [id]="fieldId(field) + '-error'">{{ error }}</p>
                    }
                  </dd>
                </div>
              } @else {
                <div>
                  <dt>{{ row.label }}</dt>
                  <dd>
                    @if (row.ticks !== undefined) {
                      <bdi dir="ltr">{{ format(row.ticks, exact()) }}</bdi> سم
                    } @else {
                      {{ row.value }}
                    }
                  </dd>
                </div>
              }
            }
          </dl>
          @if (activeFeedback(); as result) {
            @if (result.kind !== 'rejected') {
              <p class="measure-notice">{{ result.text }}</p>
            }
          }
        } @else {
          <p>اضغط على الإطار أو على خانة أو قاطع لعرض خصائصه.</p>
        }
      </div>
    </aside>
  `,
  styles: `
    :host { display: block; min-inline-size: 0; }
    .properties { padding: 1rem; min-inline-size: 0; }
    h2 { margin-block-end: 1rem; font-size: 1.15rem; font-weight: 750; }
    h3 { color: #17374b; font-weight: 750; margin: 0; }
    .property-heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .15rem .4rem; margin-block: .75rem .4rem; }
    .precision-toggle { color: #24565d; min-block-size: 44px; }
    label { display: block; margin-block-end: .35rem; color: var(--muted); font-size: .88rem; font-weight: 650; }
    select { inline-size: 100%; min-block-size: 44px; }
    p { margin-block-start: 1rem; color: var(--muted); font-size: .92rem; }
    dl { margin: 0; font-size: .9rem; }
    dl div {
      display: flex; justify-content: space-between; gap: .5rem; padding-block: .55rem;
      border-block-start: 1px solid var(--rule);
    }
    dt { color: var(--muted); }
    dd { margin: 0; text-align: end; font-weight: 650; }
    dl .editable-row { display: block; }
    .editable-row dd { text-align: start; }
    .measure-form { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .45rem; align-items: center; }
    .measure-form :is(input, button) { min-block-size: 44px; }
    .measure-form input { min-inline-size: 0; width: 100%; font-variant-numeric: tabular-nums; }
    .measure-form input[aria-invalid="true"] { border-color: #a12f25; }
    .measure-error, .measure-notice { margin-block-start: .35rem; font-size: .84rem; }
    .measure-error { color: #a12f25; }
    .measure-notice { color: #24565d; }
  `,
})
export class DrawingProperties {
  readonly design = input.required<DesignV2>();
  readonly geometry = input.required<LayoutGeometry>();
  readonly selection = input<DrawingSelection | null>(null);
  readonly selectionChange = output<DrawingSelection | null>();
  readonly dimensionChange = output<DrawingDimensionEdit>();
  readonly dimensionFeedback = input<DrawingDimensionFeedback>();
  readonly editingBlocked = input(false);
  protected readonly exact = linkedSignal(() => {
    this.selection();
    return false;
  });
  protected readonly format = centimetres;
  protected readonly drafts = linkedSignal<Partial<Record<DrawingDimensionField, string>>>(() => {
    this.design();
    this.selection();
    this.editingBlocked();
    return {};
  });

  protected readonly activeFeedback = computed(() => {
    const feedback = this.dimensionFeedback();
    return feedback && sameDrawingSelection(feedback.edit.target, this.selection()) ? feedback : undefined;
  });

  protected readonly frameOption = computed(() => ({
    key: 'frame', kind: 'frame' as const, id: this.design().root.id, label: 'الإطار الخارجي',
  }));

  protected readonly sections = computed(() => this.geometry().sections.filter(item => item.kind === 'leaf')
    .map(({ id }, index) => ({
      key: 'section-' + index, kind: 'section' as const, id, label: 'الخانة ' + String(index + 1),
    })));

  protected readonly dividers = computed(() => this.geometry().dividers.map(({ id, axis }, index) => ({
    key: 'divider-' + index, kind: 'divider' as const, id,
    label: `القاطع ${axis === 'x' ? 'العمودي' : 'الأفقي'} ${String(index + 1)}`,
  })));

  private readonly options = computed(() => [this.frameOption(), ...this.sections(), ...this.dividers()]);
  private readonly selectedOption = computed(() => {
    const selection = this.selection();
    return selection ? this.options().find(option => option.id === selection.id && option.kind === selection.kind) : undefined;
  });
  protected readonly selectedKey = computed(() => this.selectedOption()?.key ?? '');

  protected readonly details = computed(() => {
    const option = this.selectedOption();
    if (!option) return null;
    const geometry = this.geometry();
    const design = this.design();

    if (option.kind === 'divider') {
      const divider = geometry.dividers.find(item => item.id === option.id)!;
      const group = design.alignmentGroups.find(item => item.dividerIds.includes(option.id));
      const vertical = divider.axis === 'x';
      const rows: PropertyRow[] = [
        { label: 'الاتجاه', value: vertical ? 'عمودي' : 'أفقي' },
        { label: 'طول القاطع', ticks: divider.endTicks - divider.startTicks },
        measurementRow(vertical ? 'الموضع من اليسار' : 'الموضع من الأعلى', 'position', divider.coordinateTicks),
        { label: 'حالة الارتباط', value: group ? (group.source === 'manual' ? 'مرتبط يدوياً' : 'فاصل كامل المدى') : 'مستقل' },
      ];
      if (group) rows.push({ label: 'فواصل المجموعة', value: String(group.dividerIds.length) });
      return { title: option.label, rows };
    }

    const { bounds } = geometry.sections.find(item => item.id === option.id)!;
    const section = option.kind === 'frame' ? design.root : findSection(design.root, option.id)!.section;
    const rows: PropertyRow[] = [
      measurementRow('العرض', 'width', bounds.widthTicks, section.fixedSpan?.x !== undefined),
      measurementRow('الارتفاع', 'height', bounds.heightTicks, section.fixedSpan?.y !== undefined),
      { label: 'تثبيت العرض', value: lockStatus(section.fixedSpan?.x) },
      { label: 'تثبيت الارتفاع', value: lockStatus(section.fixedSpan?.y) },
    ];
    if (option.kind === 'section') rows.push({ label: 'التجميعة', value: assemblyName(section) });
    return { title: option.label, rows };
  });

  protected togglePrecision(): void {
    const exact = this.exact();
    const rows = this.details()?.rows ?? [];
    this.drafts.update(drafts => {
      const next = { ...drafts };
      for (const row of rows) {
        if (!row.field) continue;
        const draft = next[row.field];
        if (draft !== undefined && isUnchangedDrawingMeasurement(draft, row.ticks, exact)) delete next[row.field];
      }
      return next;
    });
    this.exact.set(!exact);
  }

  protected fieldId(field: DrawingDimensionField): string {
    return 'drawing-measurement-' + field;
  }

  protected fieldError(field: DrawingDimensionField): string | null {
    const feedback = this.activeFeedback();
    return feedback?.kind === 'rejected' && feedback.edit.field === field && feedback.edit.text === this.drafts()[field]
      ? feedback.text : null;
  }

  protected writeDraft(field: DrawingDimensionField, value: string): void {
    this.drafts.update(drafts => ({ ...drafts, [field]: value }));
  }

  protected apply(event: Event, field: DrawingDimensionField, text: string): void {
    event.preventDefault();
    const target = this.selection();
    if (!target || this.editingBlocked()) return;
    const row = this.details()?.rows.find(row => row.field === field);
    if (!row || row.ticks === undefined) return;
    if (isUnchangedDrawingMeasurement(text, row.ticks, this.exact())) {
      this.clearDraft(field);
      return;
    }
    this.writeDraft(field, text);
    this.dimensionChange.emit({ target, field, text });
  }

  protected cancelDraft(event: Event, field: DrawingDimensionField): void {
    event.preventDefault();
    event.stopPropagation();
    this.clearDraft(field);
  }

  private clearDraft(field: DrawingDimensionField): void {
    this.drafts.update(drafts => {
      const next = { ...drafts };
      delete next[field];
      return next;
    });
  }

  protected choose(key: string): void {
    const option = this.options().find(item => item.key === key);
    this.selectionChange.emit(option ? { kind: option.kind, id: option.id } : null);
  }

  protected navigate(event: KeyboardEvent, picker: HTMLSelectElement): void {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const last = picker.options.length - 1;
    let index: number;
    switch (event.key) {
      case 'ArrowUp': index = Math.max(0, picker.selectedIndex - 1); break;
      case 'ArrowDown': index = Math.min(last, picker.selectedIndex + 1); break;
      case 'Home': index = 0; break;
      case 'End': index = last; break;
      default: return;
    }
    event.preventDefault();
    this.choose(picker.options[index].value);
  }
}
