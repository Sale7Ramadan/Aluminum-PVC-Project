// الهدف: طباعة الرسم وقياسات المحاور والخانات للمراجعة في الورشة.
// Purpose: Print nominal frame, divider and opening dimensions for workshop review.
import { ChangeDetectionStrategy, Component, input, signal, ViewEncapsulation } from '@angular/core';
import type { DesignV2 } from '../../drawing-engine/model/design-v2';
import type { LayoutGeometry } from '../../drawing-engine/geometry/derive-layout';
import type { OpeningGeometry } from '../../drawing-engine/geometry/derive-opening-layout';
import { centimetres } from './drawing-measure-input';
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
        <workshop-drawing-svg [geometry]="layout" [openings]="openings()" [previewOnly]="true"/>
        @if (design().profileSlot || design().glassMm) {
          <p>اختيارات الرسم للتجربة فقط ·
            @if (design().profileSlot) { رقم القطاع 0{{ design().profileSlot }} }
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
        <h2>الخانات</h2>
        <table>
          <thead><tr><th>من اليسار</th><th>من الأعلى</th><th>العرض</th><th>الارتفاع</th></tr></thead>
          <tbody>
          @for (section of layout.sections; track section.id) {
            @if (section.kind === 'leaf') {
              @let box = section.bounds;
              <tr><td>{{ cm(box.leftTicks, true) }}</td><td>{{ cm(box.topTicks, true) }}</td>
                <td>{{ cm(box.widthTicks, true) }}</td><td>{{ cm(box.heightTicks, true) }}</td></tr>
            }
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
  protected readonly cm = centimetres;
  protected readonly printing = signal(false);

  protected print(): void {
    this.printing.set(true);
    requestAnimationFrame(() => {
      window.print();
    });
  }
}
