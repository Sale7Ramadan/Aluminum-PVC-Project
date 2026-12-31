// الهدف: طباعة الرسم وقياسات المحاور والخانات للمراجعة في الورشة.
// Purpose: Print nominal frame, divider and opening dimensions for workshop review.
import { ChangeDetectionStrategy, Component, computed, input, signal, ViewEncapsulation } from '@angular/core';
import { dividersIn, findSection } from '../../drawing-engine/model/section-tree';
import { systemOf, resolveProfiles } from './drawing-systems';
import type { Finish, DesignV2 } from '../../drawing-engine/model/design-v2';
import type { LayoutGeometry } from '../../drawing-engine/geometry/derive-layout';
import type { OpeningGeometry } from '../../drawing-engine/geometry/derive-opening-layout';
import { centimetres } from './drawing-measure-input';
import { describePanel } from './drawing-opening-view-model';
import { DrawingSvg } from './drawing-svg';

@Component({
  selector: 'workshop-drawing-sheet',
  imports: [DrawingSvg],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: { '(window:afterprint)': 'printing.set(false)' },
  template: `
    <button type="button" class="btn sheet-print" [disabled]="disabled()" (click)="print()">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <path d="M6 8V2h12v6M6 18H2V8h20v10h-4M6 14h12v8H6zM17 11h2"/>
      </svg>طباعة القياسات
    </button>
    @if (printing()) {
      @let layout = geometry();
      @let frame = layout.sections[0].bounds;
      <article class="workshop-print" dir="rtl">
        <h1>مِقياس · ورقة قياسات الرسم</h1>
        <strong>مشاهدة من الداخل · بالسنتيمتر · قياسات هندسية قبل خصم البروفيلات، لا تستخدم للقص النهائي.</strong>
        <workshop-drawing-svg [design]="design()" [geometry]="layout" [openings]="openings()" [previewOnly]="true"/>
        @if ((design().profileSlot && !design().profileSystem) || design().glassMm) {
          <p>اختيارات الرسم للتجربة فقط ·
            @if (design().profileSlot && !design().profileSystem) { رقم القطاع {{ (design().profileSlot ?? 0) < 10 ? '0' : '' }}{{ design().profileSlot }} }
            @if (design().glassMm) { · سماكة الزجاج {{ design().glassMm }} ملم }
          </p>
        }
        <p>العرض {{ cm(frame.widthTicks, true) }} · نصف العرض {{ cm(frame.widthTicks / 2, true) }} · الارتفاع {{ cm(frame.heightTicks, true) }} · نصف الارتفاع {{ cm(frame.heightTicks / 2, true) }}</p>
        <p>محيط الإطار {{ cm(layout.perimeterTicks, true) }} · مجموع أطوال القواطع {{ cm(layout.dividerLengthTicks, true) }}</p>
        @if (layout.dividers.length) {
          <h2>القواطع · كل جزء على حدة</h2>
          <table>
            <thead><tr><th>القاطع</th><th>الطول</th><th>المحور من الطرفين</th><th>البداية والنهاية</th></tr></thead>
            <tbody>
            @for (bar of layout.dividers; track bar.id) {
              @let vertical = bar.axis === 'x';
              <tr>
                <td>{{ $index + 1 }} · {{ vertical ? 'عمودي' : 'أفقي' }}</td>
                <td>{{ cm(bar.endTicks - bar.startTicks, true) }}</td>
                <td>{{ vertical ? 'يسار' : 'أعلى' }} {{ cm(bar.coordinateTicks, true) }} ·
                  {{ vertical ? 'يمين' : 'أسفل' }} {{ cm((vertical ? frame.widthTicks : frame.heightTicks) - bar.coordinateTicks, true) }}</td>
                <td>من {{ vertical ? 'الأعلى' : 'اليسار' }} {{ cm(bar.startTicks, true) }} إلى {{ cm(bar.endTicks, true) }}</td>
              </tr>
            }
            </tbody>
          </table>
        }
        @if (specs().length) {
          <h2>مواصفات العناصر والإكسسوارات</h2>
          @for (row of specs(); track $index) { <p>{{ row }}</p> }
        }
        <h2>الخانات</h2>
        <table>
          <thead><tr><th>الخانة</th><th>من اليسار</th><th>من الأعلى</th><th>العرض</th><th>الارتفاع</th><th>الألواح والدرف</th></tr></thead>
          <tbody>
          @for (section of leaves(); track section.id) {
              @let box = section.bounds;
              <tr><td>{{ $index + 1 }}</td><td>{{ cm(box.leftTicks, true) }}</td><td>{{ cm(box.topTicks, true) }}</td>
                <td>{{ cm(box.widthTicks, true) }}</td><td>{{ cm(box.heightTicks, true) }}</td>
                <td>{{ panelNames().get(section.id) ?? 'غير مكوّنة' }}</td></tr>
          }
          </tbody>
        </table>
      </article>
    }
  `,
  styles: `
    workshop-drawing-sheet .sheet-print { background:#09685d; color:white; border:0; }
    .workshop-print { display:none; }
    @media print {
      body:has(workshop-cut-study details[open]):not(:has(.workshop-print)) *:has(workshop-cut-study) { display:contents !important; }
      body:has(workshop-cut-study details[open]):not(:has(.workshop-print)) *:not(:has(workshop-cut-study),workshop-cut-study,workshop-cut-study *) { display:none !important; }
      body:has(.workshop-print) { background:white; margin:0; }
      .workshop-print :is(h1,h2,p) { margin: .4rem 0; }
      .workshop-print h1 { font-size:17pt; font-weight:800; }
      body:has(.workshop-print) *:has(.workshop-print) { display:contents !important; }
      body:has(.workshop-print) *:not(:has(.workshop-print), .workshop-print, .workshop-print *) { display:none !important; }
      .workshop-print { display:block; color:black; font-size:10pt; }
      .workshop-print workshop-drawing-svg { display:block; max-width:15cm; margin:auto; }
      .workshop-print table { width:100%; border-collapse:collapse; }
      .workshop-print :is(th,td) { border:1px solid #8095a9; padding:4px; text-align:center; }
      .workshop-print tr { break-inside:avoid; }
      .workshop-print h2 { break-after:avoid; font-size:13pt; }
    }
  `,
})
export class DrawingSheet {
  readonly design = input.required<DesignV2>();
  readonly geometry = input.required<LayoutGeometry>();
  readonly openings = input.required<readonly OpeningGeometry[]>();
  readonly disabled = input(false);
  protected readonly leaves = computed(() => this.geometry().sections.filter(section => section.kind === 'leaf'));
  protected readonly panelNames = computed(() => new Map(this.openings().map(opening => {
    const names = opening.panels.map(({ panel }, index) => {
      const prefix = panel.kind === 'fixed' ? '' : 'د' + (index + 1) + ' ';
      return prefix + describePanel(panel, opening.axis);
    });
    return [opening.sectionId, names.join('، ')] as const;
  })));
  protected readonly specs = computed(() => {
    const rows: string[] = [];
    function add(name: string, finish?: Finish) {
      if (!finish) return;
      const text = [finish.profile && "مقطع عرض " + finish.profile, finish.bead && "حلية " + finish.bead, finish.code && 'قطاع ' + finish.code, finish.finishName ?? finish.colour, ...(finish.extras ?? []), finish.glassRef, finish.glass && finish.glass + ' ملم',
        finish.tint?.startsWith("#") ? undefined : finish.tint, finish.handle && 'مقبض ' + finish.handle, finish.mesh && 'شبك ناموس', finish.shutter && 'رول شتر']
        .filter(Boolean).join(' · ');
      if (text) rows.push(name + ' — ' + text);
    }
    const design = this.design();
    const parts = resolveProfiles(design);
    const saved = design.workshopSystem;
    if (saved) rows.push('افتراضيات الورشة · إطار '+saved.frame.code+' · قاطع '+saved.divider.code+' · درفة '+saved.sash.code+' · سحّاب '+saved.sliding.code+' · حلية '+saved.bead.code);
    const system = systemOf(design);
    if (system) rows.push('نظام عرض تجريبي · ' + system.name);
    add('الإطار', parts.get(design.root.id));

    this.geometry().dividers.forEach((bar, i) => add('قاطع ' + (i + 1), parts.get(bar.id)));
    this.leaves().forEach((leaf, i) => {
      const section = findSection(design.root, leaf.id)?.section;
      if (section?.kind !== 'leaf') return;
      const label = 'خانة ' + (i + 1);
      add(label, section.finish);
      const assembly = section.assembly;
      if (!assembly) return;
      if (assembly.kind === 'swing' && assembly.foldSide) rows.push(label + (assembly.foldSide === 'left' ? ' أكورديون لليسار' : ' أكورديون لليمين'));
      if (assembly.kind === 'fixed') add(label + ' لوح ثابت', parts.get(assembly.panel.id));
      else assembly.panels.forEach(({ panel }, j) => add(label + ' / ' + (j + 1), parts.get(panel.id)));
    });
    return rows;
  });
  protected readonly cm = centimetres;
  protected readonly printing = signal(false);

  protected print(): void {
    this.printing.set(true);
    requestAnimationFrame(() => {
      window.print();
    });
  }
}
