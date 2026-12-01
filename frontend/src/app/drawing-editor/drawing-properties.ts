// الهدف: عرض خصائص العنصر المحدد بالعربية وتوفير قائمة اختيار بديلة للماوس واللمس ولوحة المفاتيح.
// Purpose: Display Arabic properties for the selected element and offer an accessible selection list.

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { LayoutGeometry } from '../../drawing-engine/geometry/derive-layout';
import type { DesignV2, Section } from '../../drawing-engine/model/design-v2';
import { findSection } from '../../drawing-engine/model/section-tree';
import type { DrawingSelection } from './drawing-selection';
import { centimetres } from './drawing-svg-view-model';

const number = new Intl.NumberFormat('ar-SY-u-nu-arab', { useGrouping: false });
const measure = (ticks: number) => centimetres(ticks, true) + ' سم';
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
        [value]="selectedKey()" (change)="choose(picker.value)" (keydown)="navigate($event, picker)">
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
          <h3>{{ item.title }}</h3>
          <dl>
            @for (row of item.rows; track row.label) {
              <div><dt>{{ row.label }}</dt><dd>{{ row.value }}</dd></div>
            }
          </dl>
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
    h3 { color: #17374b; font-weight: 750; margin-block: 1.1rem .4rem; }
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
  `,
})
export class DrawingProperties {
  readonly design = input.required<DesignV2>();
  readonly geometry = input.required<LayoutGeometry>();
  readonly selection = input<DrawingSelection | null>(null);
  readonly selectionChange = output<DrawingSelection | null>();

  protected readonly frameOption = computed(() => ({
    key: 'frame', kind: 'frame' as const, id: this.design().root.id, label: 'الإطار الخارجي',
  }));

  protected readonly sections = computed(() => this.geometry().sections.filter(item => item.kind === 'leaf')
    .map(({ id }, index) => ({
      key: 'section-' + index, kind: 'section' as const, id, label: 'الخانة ' + number.format(index + 1),
    })));

  protected readonly dividers = computed(() => this.geometry().dividers.map(({ id, axis }, index) => ({
    key: 'divider-' + index, kind: 'divider' as const, id,
    label: `القاطع ${axis === 'x' ? 'العمودي' : 'الأفقي'} ${number.format(index + 1)}`,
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
      const rows = [
        { label: 'الاتجاه', value: vertical ? 'عمودي' : 'أفقي' },
        { label: 'طول القاطع', value: measure(divider.endTicks - divider.startTicks) },
        { label: vertical ? 'الموضع من اليسار' : 'الموضع من الأعلى', value: measure(divider.coordinateTicks) },
        { label: 'حالة الارتباط', value: group ? (group.source === 'manual' ? 'مرتبط يدوياً' : 'فاصل كامل المدى') : 'مستقل' },
      ];
      if (group) rows.push({ label: 'فواصل المجموعة', value: number.format(group.dividerIds.length) });
      return { title: option.label, rows };
    }

    const { bounds } = geometry.sections.find(item => item.id === option.id)!;
    const section = option.kind === 'frame' ? design.root : findSection(design.root, option.id)!.section;
    const rows = [
      { label: 'العرض', value: measure(bounds.widthTicks) },
      { label: 'الارتفاع', value: measure(bounds.heightTicks) },
      { label: 'تثبيت العرض', value: lockStatus(section.fixedSpan?.x) },
      { label: 'تثبيت الارتفاع', value: lockStatus(section.fixedSpan?.y) },
    ];
    if (option.kind === 'section') rows.push({ label: 'التجميعة', value: assemblyName(section) });
    return { title: option.label, rows };
  });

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
