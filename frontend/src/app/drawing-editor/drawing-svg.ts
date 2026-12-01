// الهدف: عرض طبقات SVG وربط النقر والمرور البصري بتحديد عناصر الرسم.
// Purpose: Render the SVG layers and connect pointer clicks and hover to element selection.

import { ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, input, linkedSignal, output, signal, viewChild, afterNextRender } from '@angular/core';
import type { LayoutGeometry } from '../../drawing-engine/geometry/derive-layout';
import type { OpeningGeometry } from '../../drawing-engine/geometry/derive-opening-layout';
import { findDrawingTarget, resolveDrawingHit, sameDrawingSelection } from './drawing-selection';
import type { DrawingPointer, DrawingSelection, DrawingTarget } from './drawing-selection';
import { createDrawingSvgView, DRAWING_HEIGHT, DRAWING_WIDTH, fitsDrawingLabel } from './drawing-svg-view-model';

@Component({
  selector: 'workshop-drawing-svg',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './drawing-svg.html',
  styles: `
    :host { display: block; min-inline-size: 0; }
    .drawing-inspector:empty { display: none; }
    :host(.with-properties) {
      display: grid; align-items: start; column-gap: 1rem;
      grid-template-columns: minmax(0, 1fr) clamp(15rem, 21vw, 18rem);
      grid-template-areas: "board properties" "dimensions properties";
    }
    :host(.with-properties) .drawing-board {
      grid-area: board; border: 1px solid var(--rule); border-start-start-radius: .85rem;
      border-start-end-radius: .85rem; overflow: hidden;
    }
    :host(.with-properties) .drawing-inspector { grid-area: properties; }
    :host(.with-properties) .dimensions {
      grid-area: dimensions; background: var(--color-base-100); border: 1px solid var(--rule);
      border-block-start: 0; border-end-start-radius: .85rem; border-end-end-radius: .85rem;
    }
    @media (max-width: 1050px) {
      :host(.with-properties) {
        grid-template-columns: minmax(0, 1fr); row-gap: .75rem;
        grid-template-areas: "board" "properties" "dimensions";
      }
      :host(.with-properties) :is(.drawing-board, .dimensions) { border: 1px solid var(--rule); border-radius: .85rem; }
    }
    .drawing-selection { pointer-events: none; }
    .selection-outline { fill: none; stroke: #177483; stroke-width: 2; vector-effect: non-scaling-stroke; }
    .selection-outline.selected { stroke: #985407; stroke-width: 3; }
    rect.selection-outline.selected-section { fill: #f4b546; fill-opacity: .18; }
    .can-select { cursor: pointer; }
    .drawing-board {
      margin: 0;
      background: #f1f6fc;
      border-block-end: 1px solid var(--rule);
    }
    svg { display: block; inline-size: 100%; max-inline-size: 55rem; block-size: auto; margin-inline: auto; }
    .profile-body { fill: #334959; stroke: #172d41; stroke-width: 1.5; }
    .profile-face { fill: #9aaeba; stroke: #627a8b; stroke-width: 1; }
    .section-face { fill: #e6f2fa; }
    .section-empty { fill: #f4f5f4; }
    .glass { fill: #cbe9fa; fill-opacity: .73; }
    .glass-reflection { fill: none; stroke: #f8fdff; stroke-width: 4; stroke-linecap: round; opacity: .84; }
    .sash-profile { fill: none; stroke: #577489; }
    .sash-edge { fill: none; stroke: #233e53; }
    .divider-border { stroke: #2e4659; }
    .divider-metal { stroke: #9aafbd; }
    .frame-inner-edge { fill: none; stroke: #233e53; stroke-width: 1.35; }
    .opening-mark {
      fill: none; stroke: #235878; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round;
    }
    .opening-tilt { stroke: #2a5c70; stroke-dasharray: 5 4; }
    .badge-ring { fill: #f8fcff; stroke: #235878; stroke-width: 1.15; }
    .badge-tilt .badge-ring { stroke-dasharray: 2.4 1.6; }
    .badge-dot { fill: #235878; }
    .badge-cross { fill: none; stroke: #235878; stroke-width: 1.6; stroke-linecap: round; }
    .drawing-dimension line { stroke: #536d83; stroke-width: 1; vector-effect: non-scaling-stroke; }
    .drawing-dimension text, .section-label { text-anchor: middle; dominant-baseline: central; }
    .drawing-dimension text { fill: #162537; font-weight: 750; }
    .section-label {
      fill: #142d42; font-weight: 700; paint-order: stroke; stroke: #f8fcff;
      stroke-width: 4; stroke-linejoin: round;
    }
    .drawing-key { padding: .8rem clamp(.75rem, 3vw, 1.5rem); border-block-start: 1px solid #dce7ef; }
    .drawing-key ul { display: flex; flex-wrap: wrap; gap: .45rem 1rem; margin: 0; padding: 0; list-style: none; }
    .drawing-key li { display: inline-flex; align-items: center; gap: .35rem; color: #30495c; font-size: .82rem; }
    .key-swatch, .key-line { inline-size: 1rem; }
    .key-swatch { block-size: .72rem; border: 1px solid #7892a4; border-radius: 2px; }
    .key-empty { background: #f4f5f4; }
    .key-glass { background: #cbe9fa; border-color: #577489; }
    .key-line { border-block-start: 2px solid #235878; }
    .key-tilt { border-block-start-style: dashed; }
    .key-arrow, .key-badge { color: #235878; font-weight: 800; }
    .key-badge { inline-size: .85rem; block-size: .85rem; display: grid; place-items: center; border: 1px solid; border-radius: 50%; font-size: .67rem; line-height: 1; }
    .dimensions { padding: 1rem clamp(.75rem, 3vw, 1.5rem); }
    table { inline-size: 100%; border-collapse: collapse; text-align: start; font-variant-numeric: tabular-nums; }
    caption { text-align: start; margin-block-end: .4rem; font-weight: 750; }
    :is(th, td) { padding: .4rem .25rem; text-align: start; vertical-align: top; }
    td:last-child { max-inline-size: 21rem; color: #30495c; }
    thead { color: var(--muted); }
    tbody tr { border-block-start: 1px solid var(--rule); }
    tbody th { font-weight: 600; }
  `,
})
export class DrawingSvg {
  readonly geometry = input.required<LayoutGeometry>();
  readonly openings = input<readonly OpeningGeometry[]>([]);
  readonly selection = input<DrawingSelection | null>(null);
  readonly selectionChange = output<DrawingSelection | null>();
  protected readonly scene = computed(() => createDrawingSvgView(this.geometry(), this.openings()));
  private readonly hover = linkedSignal<DrawingSelection | null>(() => {
    this.geometry();
    return null;
  });
  protected readonly canSelect = computed(() => this.hover() !== null);
  protected readonly outlines = computed(() => {
    const targets = this.scene().targets;
    const selection = this.selection();
    const hover = this.hover();
    const outlines: { target: DrawingTarget; selected: boolean }[] = [];
    const candidate = sameDrawingSelection(selection, hover) ? null : findDrawingTarget(targets, hover);
    if (candidate) outlines.push({ target: candidate, selected: false });
    const selected = findDrawingTarget(targets, selection);
    if (selected) outlines.push({ target: selected, selected: true });
    return outlines;
  });
  private lastPointerType = '';
  protected readonly viewBox = `0 0 ${DRAWING_WIDTH} ${DRAWING_HEIGHT}`;
  private readonly viewport = viewChild.required<ElementRef<SVGSVGElement>>('viewport');
  private readonly viewportWidth = signal(DRAWING_WIDTH);

  protected readonly fontSize = computed(() => {
    const width = this.viewportWidth();
    return Math.min(42, Math.max(12, 14 * DRAWING_WIDTH / width));
  });
  protected readonly fitsDrawingLabel = fitsDrawingLabel;

  protected pointerDown(event: PointerEvent): void {
    this.lastPointerType = event.pointerType;
    if (event.pointerType !== 'mouse') this.hover.set(null);
  }

  protected selectAt(event: MouseEvent): void {
    const kind = event instanceof PointerEvent && event.pointerType ? event.pointerType : this.lastPointerType;
    const pointer = this.drawingPointer(event, kind === 'touch' || kind === 'pen');
    this.selectionChange.emit(pointer ? resolveDrawingHit(this.scene().targets, pointer) : null);
  }

  protected hoverAt(event: PointerEvent): void {
    if (event.pointerType !== 'mouse' || event.buttons !== 0) return;
    const pointer = this.drawingPointer(event, false);
    const target = pointer ? resolveDrawingHit(this.scene().targets, pointer) : null;
    if (!sameDrawingSelection(this.hover(), target)) this.hover.set(target);
  }

  protected clearHover(): void {
    this.hover.set(null);
  }

  private drawingPointer(event: MouseEvent, coarse: boolean): DrawingPointer | null {
    const transform = this.viewport().nativeElement.getScreenCTM();
    if (!transform) return null;
    const scaleX = Math.hypot(transform.a, transform.b);
    const scaleY = Math.hypot(transform.c, transform.d);
    if (scaleX === 0 || scaleY === 0) return null;
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse());
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y, scaleX, scaleY, coarse } : null;
  }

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
