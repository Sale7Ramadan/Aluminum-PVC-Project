// الهدف: معاينة عينة قص مرجعية منفصلة عن أمر التصنيع وتسعير المشروع.
// Purpose: Preview an isolated reference calculation without changing pricing or work orders.
import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, signal } from '@angular/core';
import type { DesignV2 } from '../../drawing-engine/model/design-v2';
import { TICKS_PER_MM } from '../../drawing-engine/geometry/units';
import { planPS50 } from './drawing-cut-plan';

@Component({
  selector:'workshop-cut-study',
  changeDetection:ChangeDetectionStrategy.OnPush,
  template:`
    <details>
      <summary>دراسة قص سحّاب · PS50</summary>
      <section>
        <p>تجربة مستقلة بأبعاد الإطار فقط. تفترض شباكاً سحّاباً بدرف متساوية دون قواطع، وتتجاهل محتوى الخانات. راجع عيّنة الورشة قبل القص.</p>
        <p><bdi>{{ width() }} × {{ height() }}</bdi> ملم · قص طرفين 90° · <a href="https://altestgroup.com/pdf/system/14/en.pdf#page=71" target="_blank" rel="noopener noreferrer">كتالوج ALTEST ص 71–73</a></p>
        <label class="confirm"><input type="checkbox" [checked]="confirmed()" (change)="confirmed.set(!confirmed())"/> عرض مثال مستقل بهذه الأبعاد، غير معتمد للتصنيع</label>
        @if (confirmed()) {
        <div class="inputs">
          <label>عدد الدرف
            <select class="select" #n [value]="count()" (change)="count.set(+n.value)"><option>2</option><option>3</option><option>4</option></select>
          </label>
          <label>طول القضيب (ملم)<input class="input" type="number" min="1" #stockInput [value]="stock()" (input)="stock.set(stockInput.valueAsNumber)"/></label>
          <label>عرض القص (ملم)<input class="input" type="number" min="0.1" step="0.1" #saw [value]="kerf()" (input)="kerf.set(saw.valueAsNumber)"/></label>
          <label><input type="checkbox" #ten [checked]="thick()" (change)="thick.set(ten.checked)"/> بدائل زجاج 10 ملم</label>
        </div>
        @if (plan(); as result) {
          <p>خصم عرض الدرفة قبل القسمة · قطع واحد لكل طول، من دون تشذيب طرفي القضيب. القيم المعروضة مقربة إلى 0.01 ملم.</p>
          <table>
            <thead><tr><th>القطعة</th><th>الرمز</th><th>الطول (ملم)</th><th>العدد</th></tr></thead>
            <tbody>
              @for (row of result.rows; track row.name) {
                <tr><td>{{ row.name }}</td><td>{{ row.code }}</td><td>{{ round(row.length) }}</td><td>{{ row.count }}</td></tr>
              }
            </tbody>
          </table>
          <p>الزجاج · {{ count() }} ألواح · <bdi>{{ round(result.glass.width) }} × {{ round(result.glass.height) }}</bdi> ملم</p>
          <strong>توزيع مقترح على {{ result.bars.length }} قضبان</strong>
          @for (bar of result.bars; track $index) {
            <p>{{ $index + 1 }} · قطاع {{ bar.code }} · <bdi>{{ bar.cuts.map(round).join(' + ') }}</bdi> · الباقي {{ round(bar.remaining) }} ملم</p>
          }
          <button type="button" class="btn btn-sm" (click)="print()">طباعة الدراسة التجريبية</button>
        } @else {
          <p role="alert">راجع القياسات وطول القضيب وعرض المنشار. لا يمكن توزيع هذه الأطوال.</p>
        }
        }
      </section>
    </details>
  `,
  styles:`
    summary { cursor:pointer; font-weight:700; padding:.7rem; color:#134d59; background:#e8f4f5; }
    section { padding:.8rem; font-size:.85rem; }
    .inputs { display:flex; gap:.5rem; flex-wrap:wrap; align-items:center; }
    label { max-width:100%; }
    input,select { max-width:9rem; display:block; }
    input[type=checkbox] { display:inline; }
    table { width:100%; margin:.5rem 0; }
    td,th { padding:.35rem; border:1px solid #c6d3df; text-align:right; }
    p { margin:.35rem 0; }
    a { text-decoration:underline; }
    @media print { .confirm,button { display:none; } }
  `,
})
export class DrawingCutStudy {
  readonly design = input.required<DesignV2>();
  protected readonly confirmed = linkedSignal(() => {
    this.design();
    return false;
  });
  protected readonly count = linkedSignal(() => {
    const root = this.design().root;
    if (root.kind === 'leaf' && root.assembly?.kind === 'sliding' && root.assembly.axis === 'x') {
      const count = root.assembly.panels.length;
      if (count >= 2 && count <= 4) return count;
    }
    return 2;
  });
  protected readonly stock = signal(6000);
  protected readonly kerf = signal(3);
  protected readonly thick = signal(false);
  protected readonly width = computed(() => this.design().extent.widthTicks / TICKS_PER_MM);
  protected readonly height = computed(() => this.design().extent.heightTicks / TICKS_PER_MM);
  protected readonly round = (value: number) => Number(value.toFixed(2));
  protected readonly plan = computed(() => planPS50(this.width(), this.height(), this.count(), this.stock(), this.kerf(), this.thick()));

  protected print(): void {
    window.print();
  }
}
