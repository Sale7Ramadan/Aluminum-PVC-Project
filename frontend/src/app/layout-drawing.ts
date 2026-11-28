import { Component, computed, input } from '@angular/core';
import { Layout } from './models';

@Component({
  selector: 'workshop-layout',
  template: `
    <figure class="blueprint" [attr.aria-label]="label()" dir="ltr">
      @if (size(); as bounds) {
        @if (layout(); as geometry) {
          <div class="drawing" [style.width.px]="bounds.width" [style.height.px]="bounds.height">
            <span class="dimension dimension-width">{{ width() }} cm</span>
            <span class="dimension dimension-height">{{ height() }} cm</span>
            <div class="frame" aria-hidden="true">
              @for (point of geometry.verticalDividers; track point) { <i class="divider-v" [style.left.%]="point"></i> }
              @for (point of geometry.horizontalDividers; track point) { <i class="divider-h" [style.top.%]="point"></i> }
            </div>
          </div>
        } @else { <p dir="rtl">صحّح بيانات التقسيمات ليظهر المخطط.</p> }
      } @else { <p dir="rtl">أدخل العرض والارتفاع لرسم القطعة.</p> }
    </figure>
  `,
})
export class LayoutDrawing {
  readonly width = input<number | null>(null);
  readonly height = input<number | null>(null);
  readonly layout = input<Layout | null>(null);
  readonly size = computed(() => {
    const w = this.width();
    const h = this.height();
    if (!w || !h || w <= 0 || h <= 0) return null;
    const scale = Math.min(192 / w, 150 / h);
    return { width: Math.max(5, w * scale), height: Math.max(5, h * scale) };
  });
  readonly label = computed(() => {
    const layout = this.layout();
    return layout && this.size()
      ? `مخطط بعرض ${this.width()} وارتفاع ${this.height()} سم، ${layout.verticalDividers.length} تقسيمات عمودية و${layout.horizontalDividers.length} أفقية`
      : 'مخطط القطعة';
  });
}
