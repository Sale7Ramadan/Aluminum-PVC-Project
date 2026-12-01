// الهدف: عرض المخطط المشتق في SVG مع قياسات مقروءة عند تغيّر مساحة العرض.
// Purpose: Render the derived SVG drawing and keep its measurements legible as the viewport changes.

import { ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, input, signal, viewChild, afterNextRender } from '@angular/core';
import type { LayoutGeometry } from '../../drawing-engine/geometry/derive-layout';
import { createDrawingSvgView, DRAWING_HEIGHT, DRAWING_WIDTH, fitsDrawingLabel } from './drawing-svg-view-model';

@Component({
  selector: 'workshop-drawing-svg',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './drawing-svg.html',
  styles: `
    :host { display: block; min-inline-size: 0; }
    .drawing-board {
      margin: 0;
      background: #f1f6fc;
      border-block-end: 1px solid var(--rule);
    }
    svg { display: block; inline-size: 100%; max-inline-size: 55rem; block-size: auto; margin-inline: auto; }
    .frame-outline, .drawing-divider, .drawing-dimension line {
      vector-effect: non-scaling-stroke;
    }
    .frame-outline { fill: #fff; stroke: #162537; stroke-width: 2.5; }
    .drawing-divider { stroke: var(--blueprint); stroke-width: 1.75; }
    .drawing-dimension line { stroke: var(--muted); stroke-width: 1; }
    .drawing-dimension text, .section-label { text-anchor: middle; dominant-baseline: central; }
    .drawing-dimension text { fill: #162537; font-weight: 700; }
    .section-label { fill: #21559b; font-weight: 650; }
    .dimensions { padding: 1rem clamp(.75rem, 3vw, 1.5rem); }
    table { inline-size: 100%; border-collapse: collapse; text-align: start; font-variant-numeric: tabular-nums; }
    caption { text-align: start; margin-block-end: .4rem; font-weight: 750; }
    :is(th, td) { padding: .4rem .25rem; text-align: start; }
    thead { color: var(--muted); }
    tbody tr { border-block-start: 1px solid var(--rule); }
    tbody th { font-weight: 600; }
  `,
})
export class DrawingSvg {
  readonly geometry = input.required<LayoutGeometry>();
  protected readonly scene = computed(() => createDrawingSvgView(this.geometry()));
  protected readonly viewBox = `0 0 ${DRAWING_WIDTH} ${DRAWING_HEIGHT}`;
  private readonly viewport = viewChild.required<ElementRef<SVGSVGElement>>('viewport');
  private readonly viewportWidth = signal(DRAWING_WIDTH);

  protected readonly fontSize = computed(() => {
    const width = this.viewportWidth();
    return Math.min(42, Math.max(12, 14 * DRAWING_WIDTH / width));
  });
  protected readonly fitsDrawingLabel = fitsDrawingLabel;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const observer = new ResizeObserver(([entry]) => {
        if (entry.contentRect.width > 0) this.viewportWidth.set(entry.contentRect.width);
      });
      observer.observe(this.viewport().nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }
}
