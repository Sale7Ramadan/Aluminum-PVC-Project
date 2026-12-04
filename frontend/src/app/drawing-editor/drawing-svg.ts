// الهدف: ربط السحب بالماوس واللمس وإظهار دليل الالتقاط فوق المخطط.
// Purpose: Handle pointer dragging and render its active alignment guide.

import { ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, input, linkedSignal, output, signal, viewChild, afterNextRender } from '@angular/core';
import type { LayoutGeometry } from '../../drawing-engine/geometry/derive-layout';
import type { OpeningGeometry } from '../../drawing-engine/geometry/derive-opening-layout';
import type { Id } from '../../drawing-engine/model/design-v2';
import { createDividerDragAnchor, dividerDragPosition, dividerSnapTolerance, exceedsDividerDragThreshold } from './drawing-drag-pointer';
import type { DividerDragAnchor } from './drawing-drag-pointer';
import type { DrawingDragAction, DrawingDragPreview } from './drawing-edit-session';
import { projectDrawingSnapGuide } from './drawing-snap-guides';
import type { DrawingSnapGuide } from './drawing-snap-guides';
import { findDrawingTarget, resolveDrawingHit, sameDrawingSelection } from './drawing-selection';
import type { DrawingPointer, DrawingSelection, DrawingTarget } from './drawing-selection';
import { createDrawingSvgView, DRAWING_HEIGHT, DRAWING_WIDTH, fitsDrawingLabel } from './drawing-svg-view-model';

interface PointerDrag {
  readonly pointerId: number;
  readonly viewport: SVGSVGElement;
  readonly dividerId: Id;
  readonly anchor: DividerDragAnchor;
  started: boolean;
}

@Component({
  selector: 'workshop-drawing-svg',
  host: {
    '(window:blur)': 'cancelActiveDrag()',
    '[class.preview-only]': 'previewOnly()',
    '[attr.inert]': "previewOnly() ? '' : null",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './drawing-svg.html',
  styles: `
    :host { display: block; min-inline-size: 0; }
    .drawing-inspector:empty { display: none; }
    :host(.preview-only) :is(.drawing-key, .dimensions) { display: none; }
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
    .drawing-snap-guide {
      stroke: #0e7588; stroke-width: 2; stroke-dasharray: 5 4;
      vector-effect: non-scaling-stroke; pointer-events: none;
    }
    .selection-outline { fill: none; stroke: #177483; stroke-width: 2; vector-effect: non-scaling-stroke; }
    .selection-outline.selected { stroke: #985407; stroke-width: 3; }
    rect.selection-outline.selected-section { fill: #f4b546; fill-opacity: .18; }
    .can-select { cursor: pointer; }
    .can-drag, .divider-hit { cursor: grab; }
    .drag-in-progress, .drawing-viewport:has(.drag-in-progress) .divider-hit { cursor: grabbing; }
    .drawing-viewport { position: relative; max-inline-size: 55rem; margin-inline: auto; }
    .divider-hit {
      position: absolute; inline-size: 44px; block-size: 44px; transform: translate(-50%, -50%);
      touch-action: none; user-select: none;
    }
    .divider-grip-visual { pointer-events: none; }
    .divider-grip { fill: #fff; stroke: #985407; stroke-width: 1.5; vector-effect: non-scaling-stroke; pointer-events: none; }
    .divider-grip-mark { fill: #985407; pointer-events: none; }
    .drawing-board {
      margin: 0;
      background: #f1f6fc;
      border-block-end: 1px solid var(--rule);
    }
    svg { display: block; inline-size: 100%; block-size: auto; user-select: none; }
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
  readonly previewOnly = input(false);
  readonly openings = input<readonly OpeningGeometry[]>([]);
  readonly selection = input<DrawingSelection | null>(null);
  readonly snapGuide = input<DrawingSnapGuide | null>(null);
  readonly selectionChange = output<DrawingSelection | null>();
  readonly dragAction = output<DrawingDragAction>();
  protected readonly scene = computed(() => createDrawingSvgView(this.geometry(), this.openings()));
  protected readonly snapLine = computed(() => {
    const guide = this.snapGuide();
    return guide ? projectDrawingSnapGuide(guide, this.projection()) : null;
  });
  private readonly hover = linkedSignal<DrawingSelection | null>(() => {
    this.geometry();
    return null;
  });
  protected readonly canSelect = computed(() => this.hover() !== null);
  protected readonly canDrag = computed(() => this.hover()?.kind === 'divider');
  protected readonly dragging = signal(false);
  protected readonly selectedDivider = computed(() => {
    const target = findDrawingTarget(this.scene().targets, this.selection());
    return target?.kind === 'divider' ? target : null;
  });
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
  private gesture: PointerDrag | null = null;
  private suppressClick = false;
  private animationFrame: number | null = null;
  private pendingPreview: DrawingDragPreview | null = null;
  protected readonly viewBox = `0 0 ${DRAWING_WIDTH} ${DRAWING_HEIGHT}`;
  protected readonly drawingWidth = DRAWING_WIDTH;
  protected readonly drawingHeight = DRAWING_HEIGHT;
  private readonly viewport = viewChild.required<ElementRef<SVGSVGElement>>('viewport');
  private readonly viewportWidth = signal(DRAWING_WIDTH);

  protected readonly fontSize = computed(() => {
    const width = this.viewportWidth();
    return Math.min(42, Math.max(12, 14 * DRAWING_WIDTH / width));
  });
  protected readonly fitsDrawingLabel = fitsDrawingLabel;
  protected readonly handleSize = computed(() => 44 * DRAWING_WIDTH / this.viewportWidth());

  protected pointerDown(event: PointerEvent): void {
    if (!event.isPrimary || event.button !== 0 || this.gesture) return;
    this.suppressClick = false;
    this.lastPointerType = event.pointerType;
    const coarse = event.pointerType !== 'mouse';
    if (coarse) this.clearHover();

    const handle = event.target instanceof Element
      ? event.target.closest('[data-divider-handle]')?.getAttribute('data-divider-handle')
      : null;
    if (coarse && !handle) return;
    this.suppressClick = Boolean(handle);
    const pointer = this.drawingPointer(event, coarse);
    if (!pointer) return;
    const hit = handle ? { kind: 'divider', id: handle } : resolveDrawingHit(this.scene().targets, pointer);
    if (hit?.kind !== 'divider') return;

    const divider = this.geometry().dividers.find(divider => divider.id === hit.id);
    if (!divider) return;
    const viewport = this.viewport().nativeElement;
    this.gesture = {
      pointerId: event.pointerId, dividerId: divider.id, viewport, started: false,
      anchor: createDividerDragAnchor(divider.axis, divider.coordinateTicks, pointer, this.clientPoint(event), coarse, this.projection()),
    };
    viewport.setPointerCapture(event.pointerId);
  }

  protected selectAt(event: MouseEvent): void {
    if (this.suppressClick) {
      this.suppressClick = false;
      event.stopPropagation();
      return;
    }
    const kind = event instanceof PointerEvent && event.pointerType ? event.pointerType : this.lastPointerType;
    const pointer = this.drawingPointer(event, kind === 'touch' || kind === 'pen');
    this.selectionChange.emit(pointer ? resolveDrawingHit(this.scene().targets, pointer) : null);
  }

  protected pointerMove(event: PointerEvent): void {
    const gesture = this.gesture;
    if (!gesture) {
      this.hoverAt(event);
      return;
    }
    if (event.pointerId !== gesture.pointerId) return;
    const preview = this.updateDrag(gesture, event);
    if (!preview) return;

    this.pendingPreview = preview;
    if (this.animationFrame !== null) return;
    this.animationFrame = requestAnimationFrame(() => {
      const preview = this.pendingPreview;
      this.animationFrame = null;
      this.pendingPreview = null;
      if (preview && this.gesture?.started) this.dragAction.emit(preview);
    });
  }

  protected pointerUp(event: PointerEvent): void {
    const gesture = this.gesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const preview = this.updateDrag(gesture, event);
    this.releaseGesture();
    if (!gesture.started) return;

    if (!preview) {
      this.dragAction.emit({ kind: 'cancel' });
      return;
    }
    // Evaluate the release coordinate even if the most recent animation frame has not run yet.
    this.dragAction.emit(preview);
    this.dragAction.emit({ kind: 'finish' });
  }

  protected pointerInterrupted(event: PointerEvent): void {
    if (event.pointerId === this.gesture?.pointerId) this.cancelActiveDrag();
  }

  cancelActiveDrag(): boolean {
    const gesture = this.gesture;
    if (!gesture) return false;
    this.releaseGesture();
    if (gesture.started) this.dragAction.emit({ kind: 'cancel' });
    return true;
  }

  private updateDrag(gesture: PointerDrag, event: PointerEvent): DrawingDragPreview | null {
    if (!gesture.started && !exceedsDividerDragThreshold(gesture.anchor, this.clientPoint(event))) return null;
    const pointer = this.drawingPointer(event, gesture.anchor.coarse);
    if (!pointer) return null;
    if (!gesture.started) {
      gesture.started = true;
      this.suppressClick = true;
      this.dragging.set(true);
      this.clearHover();
      this.selectionChange.emit({ kind: 'divider', id: gesture.dividerId });
      this.dragAction.emit({ kind: 'begin', dividerId: gesture.dividerId });
    }
    const projection = this.projection();
    return {
      kind: 'preview',
      atTicks: dividerDragPosition(gesture.anchor, pointer, projection),
      toleranceTicks: dividerSnapTolerance(gesture.anchor.axis, pointer, projection),
    };
  }

  private releaseGesture(): void {
    const gesture = this.gesture;
    this.gesture = null;
    this.dragging.set(false);
    if (this.animationFrame !== null) cancelAnimationFrame(this.animationFrame);
    this.animationFrame = null;
    this.pendingPreview = null;
    if (gesture?.viewport.hasPointerCapture(gesture.pointerId)) gesture.viewport.releasePointerCapture(gesture.pointerId);
  }

  private clientPoint(event: MouseEvent) {
    return { x: event.clientX, y: event.clientY };
  }

  private projection() {
    return { frame: this.scene().frame, extent: this.geometry().sections[0].bounds };
  }

  private hoverAt(event: PointerEvent): void {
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
      destroyRef.onDestroy(() => {
        observer.disconnect();
        this.releaseGesture();
      });
    });
  }
}
