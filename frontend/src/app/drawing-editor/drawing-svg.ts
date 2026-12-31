// الهدف: ربط التكبير والإزاحة والسحب والتقاط المحاذاة بعارض SVG.
// Purpose: Connect viewport controls, divider dragging, and snap guides to the SVG viewer.

import { resolveProfiles } from './drawing-systems';
import { centimetres } from './drawing-measure-input';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, input, linkedSignal, output, signal, viewChild, afterNextRender } from '@angular/core';
import type { LayoutGeometry } from '../../drawing-engine/geometry/derive-layout';
import type { OpeningGeometry } from '../../drawing-engine/geometry/derive-opening-layout';
import type { DesignV2, Id } from '../../drawing-engine/model/design-v2';

import {
  createDividerDragAnchor, dividerDragPosition, dividerPlacementPosition, dividerSnapTolerance,
  exceedsDividerDragThreshold, projectDividerPlacement,
} from './drawing-drag-pointer';
import type { DividerDragAnchor } from './drawing-drag-pointer';
import { resolveDividerPlacement } from './drawing-divider-placement';
import type { DrawingDividerPlacement, DrawingDividerPoint, DrawingDividerPreset } from './drawing-divider-placement';
import type { DrawingDragAction, DrawingDragPreview } from './drawing-edit-session';
import { projectDrawingSnapGuide } from './drawing-snap-guides';
import type { DrawingSnapGuide } from './drawing-snap-guides';
import { findDrawingTarget, resolveDrawingHit, sameDrawingSelection } from './drawing-selection';
import type { DrawingPointer, DrawingSelection, DrawingTarget } from './drawing-selection';
import {
  drawingTags, dimensionAxes, createDrawingSvgView, drawingDividerPositionButton, drawingMeasurementButtons, DRAWING_WIDTH, fitsDrawingLabel,
} from './drawing-svg-view-model';
import type { DrawingMeasurementTarget } from './drawing-svg-view-model';
import {
  INITIAL_VIEWPORT, MAX_VIEWPORT_ZOOM, reframeViewport, viewFraction, viewportBox, visibleDividerGrip,
} from './drawing-viewport';
import { DrawingViewportGestures } from './drawing-viewport-gestures';

const ZOOM_STEP = .25;
const PAN_STEP = .15;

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
    '[class.compact-preview]': 'compactPreview()',
    '[class.workspace-view]': 'workspaceView()',
    '[attr.inert]': "previewOnly() ? '' : null",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './drawing-svg.html',
  styles: `
    :host { display: block; min-inline-size: 0; }
    :host(.workspace-view.with-properties.basic-view) {
      grid-template-columns:minmax(0,1fr);
      grid-template-areas:"board";
    }
    :host(.workspace-view.basic-view) :is(.drawing-inspector,.dimensions,.drawing-key) {display:none;}
    :host(.workspace-view.basic-view) .drawing-viewport { max-inline-size:min(78rem, max(43rem,96vh)); }
    :host(.workspace-view.basic-view) .drawing-canvas { background-size:2rem 2rem; }
    .drawing-inspector:empty { display: none; }
    :host(.preview-only) :is(.drawing-key, .dimensions) { display: none; }
    :host(.compact-preview) :is(.drawing-dimension, .section-label) { display: none; }
    :host(.compact-preview) svg { aspect-ratio: 8 / 5; }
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
    :host(.workspace-view) {
      column-gap: 0;
      align-items: stretch;
      grid-template-columns: minmax(0, 1fr) clamp(12.75rem, 15vw, 15rem);
    }
    :host(.workspace-view) :is(.drawing-board, .dimensions) {
      border: 0;
      border-radius: 0;
      min-inline-size: 0;
    }
    :host(.workspace-view) .drawing-board {
      display: flex;
      flex-direction: column;
      background: #edf3f8;
    }
    :host(.workspace-view) .drawing-canvas {
      flex: 1;
      display: grid;
      align-items: center;
      min-inline-size: 0;
      min-block-size: clamp(22rem, 33vw, 30rem);
      background-color: #152838;
      background-image: linear-gradient(#96aebd26 1px, transparent 1px),
        linear-gradient(90deg, #96aebd26 1px, transparent 1px);
      background-size: 1.4rem 1.4rem;
    }
    :host(.workspace-view) .drawing-viewport { inline-size: 100%; max-inline-size: min(76rem, max(55rem, 108vh)); }
    .aiming, .aiming * { cursor:crosshair !important; }
    .aim-banner { flex-wrap:wrap; justify-content:center; display:flex; align-items:center; gap:.45rem; background:#fff; padding:4px 9px; color:#074f49; font-size:.85rem; font-weight:700; border-radius:5px; pointer-events:none; }
    .aim-banner svg { width:31px; height:26px; }
    @media(max-width:650px) { .aim-banner { font-size:.76rem; } }
    .aim-banner { min-height:38px; }
    .aim-banner bdi { color:#fff; background:#006659; padding:2px 6px; border-radius:4px; }
    :host(.workspace-view) .drawing-inspector {
      min-inline-size: 0;
      padding: 0.9rem;
      border-inline-start: 1px solid var(--rule);
      background: var(--color-base-100);
    }
    @media(min-width:1051px) {
      :host(.workspace-view) .drawing-inspector { min-height:0; height:0; min-block-size:100%; overflow-y:auto; scrollbar-gutter:stable; }
    }
    :host(.workspace-view) .dimensions {
      border-block-start: 1px solid var(--rule);
      border-block-end: 1px solid var(--rule);
    }
    :host(.workspace-view) .viewport-toolbar {
      justify-content: space-between;
      flex-direction: row-reverse;
      border: 0;
      background: #162e43;
      color: #f1f6fb;
    }
    :host(.workspace-view) .viewport-toolbar .btn {
      border-color: #465e74;
      background: #203d54;
      color: #f1f6fb;
    }
    :host(.workspace-view) .viewport-toolbar .btn:enabled:hover { background: #34546c; }
    :host(.workspace-view) .viewport-toolbar .btn:disabled { color: #a1b2c1; }
    :host(.workspace-view) .viewport-toolbar .btn:focus-visible { outline-color: #a9d5f1; }
    :host(.workspace-view) :is(.zoom-level, .measurement-hint) { color: #e1edf5; }
    @media (max-width: 1050px) {
      :host(.workspace-view) {
        grid-template-columns: minmax(0, 1fr);
        row-gap: 0;
        grid-template-areas: "board" "properties" "dimensions";
      }
      :host(.workspace-view:not(.properties-open)) .drawing-inspector { display: none; }
      :host(.workspace-view) .drawing-inspector {
        border-inline-start: 0;
        border-block-start: 1px solid var(--rule);
      }
      :host(.workspace-view) .drawing-canvas { min-block-size: 0; }
      :host(.workspace-view.with-catalog) .dimensions { overflow-x: auto; }
    }
    @media (max-width: 520px) {
      :host(.workspace-view) .viewport-toolbar {
        justify-content: flex-start;
        flex-direction: row;
      }
      :host(.workspace-view) .viewport-controls .btn { min-block-size: 2.75rem; }
    }
    .drawing-selection { pointer-events: none; }
    .assembly-drop-highlight { pointer-events: none; fill: #07845712; stroke: #148858; stroke-width: 1; }
    .assembly-drop-highlight.drop-target { fill: #07845738; stroke: #006240; stroke-width: 3; }
    .divider-placement-guide { pointer-events: none; stroke: #006954; stroke-width: 5; stroke-dasharray: 10 3; }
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
    .drawing-viewport { position: relative; max-inline-size: 55rem; margin-inline: auto; overflow: hidden; }
    :host(:not(.preview-only)) .drawing-viewport { touch-action: none; }
    .drawing-viewport.pan-mode { cursor: grab; }
    .drawing-viewport.view-moving { cursor: grabbing; }
    .viewport-toolbar {
      display: flex; flex-wrap: wrap; align-items: center; gap: .3rem .65rem;
      padding: .45rem .65rem; border-block-end: 1px solid #dce7ef; background: var(--color-base-100);
    }
    .viewport-controls { display: inline-flex; flex-wrap: wrap; align-items: center; gap: .2rem; }
    .viewport-controls .btn { min-inline-size: 44px; padding-inline: .48rem; }
    .zoom-level { min-inline-size: 3.1rem; text-align: center; font-variant-numeric: tabular-nums; color: #30495c; }
    .zoom-step, .pan-arrow { font-size: 1.15rem; }
    .measurement-hint { color: #36566a; font-size: .82rem; }
    .measurement-hit {
      position: absolute; z-index: 1; transform: translate(-50%, -50%); border: 0;
      border-radius: .35rem; background: transparent; padding: 0; cursor: pointer; touch-action: none;
    }
    .measurement-hit:is(:hover, :focus-visible) { outline: 2px solid #15667a; outline-offset: -2px; background: #3a8d9f12; }
    .divider-position {
      z-index: 3; border: 1px solid #a86d30; background: #fff7e9; color: #623c17;
      font-size: .88rem; font-weight: 750; white-space: nowrap; box-shadow: 0 1px 3px #172d4126;
    }
    .divider-position:is(:hover, :focus-visible) { background: #fff0d6; }
    .divider-hit {
      position: absolute; z-index: 2; inline-size: 44px; block-size: 44px; transform: translate(-50%, -50%);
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
    svg[data-drawing-surface] { display: block; inline-size: 100%; block-size: auto; user-select: none; }
    .mode-picker { display:flex; gap:2px; background:#102333; padding:3px; border-radius:6px; }
    .mode-picker button { min-height:36px; padding:6px 9px; font-size:.8rem; cursor:pointer; color:#deeef7; border-radius:4px; }
    .mode-picker button[aria-pressed=true] { color:#123446; background:#b8ede4; font-weight:700; }
    .seam { fill:none; stroke:#1a303e; stroke-width:1; opacity:.75; }
    .real .opening-mark,.real .opening-badge,.real .fold-mark,.real .glass-reflection { display:none; }
    :host(.workspace-view) .shop .glass,:host(.workspace-view) .shop .profile-face { fill:#f4f8fa; }
    .shop .glass { fill-opacity:1; }
    .shop .opening-mark { stroke:#162e43; }
    .real .glass { fill-opacity:.85; }
    .shop .sash-profile { fill:none; stroke:#cdd6dd; }
    .shop .glass-reflection { display:none; }
    .profile-body { fill: #334959; stroke: #172d41; stroke-width: 1.5; }
    .profile-face { fill: #9aaeba; stroke: #627a8b; stroke-width: 1; }
    .section-face { fill: #e6f2fa; }
    .section-empty { fill: #f4f5f4; }
    .glass { fill: #cbe9fa; fill-opacity: .73; }
    .glass-reflection { fill: none; stroke: #f8fdff; stroke-width: 4; stroke-linecap: round; opacity: .84; }
    .sash-profile { fill: none; stroke: #a7bdcb; }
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
    :host(.workspace-view) .drawing-dimension line { stroke:#c4d9e7; }
    :host(.workspace-view) .drawing-dimension text { fill:white; }
    :host(.workspace-view) .profile-face { fill:#bdd1dc; }
    :host(.workspace-view) .glass { fill:#90d4f7; }
    .annotations { pointer-events:none; fill:#203d54; font-weight:700; text-anchor:middle; }
    :host(.workspace-view) .annotations { fill:#edf8ff; }
    .annotations line { stroke:currentColor; stroke-width:1; vector-effect:non-scaling-stroke; }
    .annotations { color:#465f72; }
    :host(.workspace-view) .annotations { color:#adc8d8; }
    .annotations .centre { stroke:#e77616; stroke-dasharray:6 4; stroke-width:1.6; }
    .id-tag { fill:white; font-weight:750; text-anchor:middle; dominant-baseline:central; pointer-events:none; }
    .id-tag rect { stroke:white; stroke-width:1; }
    .viewport-controls button[aria-pressed=true] { background:#08685f; color:white; }
    .axis-summary { display:flex; flex-wrap:wrap; justify-content:center; gap:.5rem; padding:.4rem; background:#e5f5f4; color:#174654; font-size:.86rem; }
    .opening-mark { vector-effect:non-scaling-stroke; }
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
  private static nextId = 0;
  protected readonly prefix = 'window-' + DrawingSvg.nextId++;
  protected readonly mode = signal('هندسي');
  protected readonly modes = ['واقعي', 'هندسي', 'ورشة'];

  protected switchMode(mode: string): void {
    this.mode.set(mode);
    this.showDimensions.set(mode !== 'واقعي');
    this.showNumbers.set(mode === 'ورشة');
    this.showCentre.set(false);
  }

  protected seams(box: {x:number; y:number; width:number; height:number}, depth: number): string {
    const { x, y, width, height } = box;
    return ['M',x,y,'l',-depth,-depth,'M',x+width,y,'l',depth,-depth,
      'M',x,y+height,'l',-depth,depth,'M',x+width,y+height,'l',depth,depth].join(' ');
  }
  readonly design = input<DesignV2>();
  protected readonly colours: Record<string, string> = {
    'أبيض':'#f7f8fa', 'فضي':'#a8bac9', 'أسود':'#272d32', 'برونزي':'#916443', 'خشبي':'#b5723f',
    'أزرق':'#74c4ed', 'شفاف':'#e3f6ff', 'دخاني':'#7993a4', 'أخضر':'#8ad0b7', 'مصنفر':'#f7fcff',
  };
  protected paint(value?:string):string | undefined {
    if (value && /^#[0-9a-f]{6}$/i.test(value)) return value;
    return this.colours[value ?? ''];
  }
  protected readonly finishes = computed(() => resolveProfiles(this.design()));
  readonly geometry = input.required<LayoutGeometry>();
  readonly previewOnly = input(false);
  readonly compactPreview = input(false);
  readonly workspaceView = input(false);
  readonly assemblyDropTargets = input<ReadonlySet<Id> | null>(null);
  readonly assemblyDropTarget = input<Id | null>(null);
  readonly libraryDragActive = input(false);
  readonly dividerTool = input<DrawingDividerPreset | null>(null);
  protected readonly dividerPlacementArmed = computed(() => !!this.dividerTool());
  private readonly aim = linkedSignal<DrawingDividerPoint | null>(() => {
    this.dividerTool();
    this.geometry();
    this.view();
    return null;
  });
  protected readonly candidate = computed(() => {
    const tool = this.dividerTool();
    const point = this.aim();
    if (!tool || !point || this.panMode()) return null;
    return resolveDividerPlacement(this.geometry(), tool, point);
  });
  protected readonly formatPosition = centimetres;
  readonly dividerPlacement = input<DrawingDividerPlacement | null>(null);
  readonly openings = input<readonly OpeningGeometry[]>([]);
  readonly selection = input<DrawingSelection | null>(null);
  readonly snapGuide = input<DrawingSnapGuide | null>(null);
  readonly marked = input<readonly Id[]>([]);
  readonly quickMenu = output<{ target: DrawingSelection; x: number; y: number }>();
  protected context(event: MouseEvent): void {
    if (this.previewOnly() || this.viewControlsLocked()) return;
    const pointer = this.drawingPointer(event, false);
    const target = pointer && resolveDrawingHit(this.scene().targets, pointer);
    if (!target) return;
    event.preventDefault();
    this.quickMenu.emit({ target, x: event.clientX, y: event.clientY });
  }

  readonly selectionChange = output<DrawingSelection | null>();
  readonly dragAction = output<DrawingDragAction>();
  readonly measurementRequested = output<DrawingMeasurementTarget>();
  readonly dividerPlacementPicked = output<DrawingDividerPoint | null>();
  protected readonly scene = computed(() => createDrawingSvgView(this.geometry(), this.openings(), this.finishes()));
  protected readonly assemblyDropSections = computed(() => {
    const eligible = this.assemblyDropTargets();
    return eligible ? this.scene().sections.filter(section => eligible.has(section.id)) : [];
  });
  protected readonly snapLine = computed(() => {
    const guide = this.snapGuide();
    return guide ? projectDrawingSnapGuide(guide, this.projection()) : null;
  });
  protected readonly dividerPlacementLine = computed(() => {
    const placement = this.dividerPlacement() ?? this.candidate();
    return placement && projectDividerPlacement(placement, this.projection());
  });
  private readonly hover = linkedSignal<DrawingSelection | null>(() => {
    this.geometry();
    return null;
  });
  protected readonly canSelect = computed(() => this.hover() !== null);
  protected readonly canDrag = computed(() => this.hover()?.kind === 'divider');
  protected readonly dragging = signal(false);
  private readonly rootId = computed(() => this.geometry().sections[0].id);
  protected readonly view = linkedSignal(() => {
    this.rootId();
    return INITIAL_VIEWPORT;
  });
  protected readonly panMode = signal(false);
  protected readonly viewMoving = signal(false);
  readonly panning = this.panMode.asReadonly();
  readonly viewControlsLocked = computed(() => this.dragging() || this.viewMoving());
  protected readonly zoomPercent = computed(() => Math.round(this.view().zoom * 100));
  protected readonly maxZoom = MAX_VIEWPORT_ZOOM;
  protected readonly dividerGrip = computed(() => {
    if (this.panMode() || this.dividerPlacementArmed() || this.libraryDragActive()) return null;
    const target = findDrawingTarget(this.scene().targets, this.selection());
    if (target?.kind !== 'divider') return null;
    const point = visibleDividerGrip(this.view(), target);
    return point ? { id: target.id, point, fraction: viewFraction(this.view(), point) } : null;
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
  private readonly viewGestures = new DrawingViewportGestures();
  protected readonly viewBox = computed(() => {
    if (this.compactPreview()) {
      const frame = this.scene().frame;
      const margin = frame.profile + 9;
      return `${frame.x - margin} ${frame.y - margin} ${frame.width + 2 * margin} ${frame.height + 2 * margin}`;
    }
    const { x, y, width, height } = viewportBox(this.view());
    return `${x} ${y} ${width} ${height}`;
  });
  private readonly viewport = viewChild.required<ElementRef<SVGSVGElement>>('viewport');
  private readonly surface = viewChild.required<ElementRef<HTMLDivElement>>('surface');
  private readonly viewportWidth = signal(DRAWING_WIDTH);

  protected readonly fontSize = computed(() => {
    const width = this.viewportWidth();
    return Math.min(42, Math.max(13, 16 * DRAWING_WIDTH / width)) / this.view().zoom;
  });
  protected readonly showDimensions = signal(true);
  protected readonly showNumbers = signal(false);
  protected readonly showCentre = signal(false);
  protected readonly annotationSize = computed(() => Math.min(17, this.fontSize()));
  protected readonly tags = computed(() => drawingTags(this.scene(), this.annotationSize(), this.fontSize()));
  protected readonly axes = computed(() => dimensionAxes(this.geometry(), this.scene().frame, this.annotationSize()));
  protected readonly selectedDistances = computed(() => {
    const selected = this.selection();
    if (selected?.kind !== 'divider') return null;
    const layout = this.geometry();
    const bar = layout.dividers.find(item => item.id === selected.id);
    if (!bar) return null;
    const frame = layout.sections[0].bounds;
    const vertical = bar.axis === 'x';
    const total = vertical ? frame.widthTicks : frame.heightTicks;
    return (vertical ? 'يسار ' : 'أعلى ') + centimetres(bar.coordinateTicks) + ' سم · ' +
      (vertical ? 'يمين ' : 'أسفل ') + centimetres(total - bar.coordinateTicks) + ' سم';
  });
  protected readonly fitsDrawingLabel = fitsDrawingLabel;
  protected readonly handleSize = computed(() => 44 * viewportBox(this.view()).width / this.viewportWidth());
  protected readonly measurementButtons = computed(() => {
    if (this.dividerPlacementArmed() || !this.showDimensions() || this.previewOnly() || this.panMode() || this.dragging() || this.viewMoving()) return [];
    return drawingMeasurementButtons(this.scene(), this.fontSize(), viewportBox(this.view()), this.viewportWidth());
  });
  protected readonly dividerPositionButton = computed(() => {
    if (!this.showDimensions() || this.previewOnly() || this.dragging() || this.viewMoving()) return null;
    const grip = this.dividerGrip();
    const divider = grip && this.scene().dividers.find(item => item.id === grip.id);
    return grip && divider
      ? drawingDividerPositionButton(
        divider, grip.point, viewportBox(this.view()), this.viewportWidth(), this.fontSize(),
        { measurements: this.measurementButtons(), dividers: this.scene().dividers },
      )
      : null;
  });

  private readonly hostElement = inject<ElementRef<HTMLElement>>(ElementRef);

  assemblyTargetAt(point: Pick<MouseEvent, 'clientX' | 'clientY'>, coarse: boolean): Id | null {
    const pointer = this.libraryPointerAt(point, coarse);
    const hit = pointer && resolveDrawingHit(this.scene().targets, pointer);
    return hit?.kind === 'section' ? hit.id : null;
  }

  dividerPointAt(point: Pick<MouseEvent, 'clientX' | 'clientY'>, coarse: boolean): DrawingDividerPoint | null {
    const pointer = this.libraryPointerAt(point, coarse);
    if (!pointer) return null;
    const projection = this.projection();
    const hit = resolveDrawingHit(this.scene().targets, pointer);
    return {
      xTicks: dividerPlacementPosition('x', pointer, projection),
      yTicks: dividerPlacementPosition('y', pointer, projection),
      sectionId: hit?.kind === 'section' ? hit.id : null,
    };
  }

  private libraryPointerAt(point: Pick<MouseEvent, 'clientX' | 'clientY'>, coarse: boolean): DrawingPointer | null {
    // Recheck a stationary pointer after the rendered viewport zooms, pans, or resizes.
    this.viewBox();
    this.viewportWidth();
    const viewport = this.viewport().nativeElement;
    const visibleElement = viewport.ownerDocument.elementFromPoint(point.clientX, point.clientY);
    if (!this.surface().nativeElement.contains(visibleElement)) return null;
    return this.drawingPointer(point, coarse);
  }

  navigateLibraryPlacement(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    switch (event.key) {
      case '+':
      case '=': this.stepZoom(1); break;
      case '-': this.stepZoom(-1); break;
      case 'ArrowLeft': this.panBy(-1, 0); break;
      case 'ArrowRight': this.panBy(1, 0); break;
      case 'ArrowUp': this.panBy(0, -1); break;
      case 'ArrowDown': this.panBy(0, 1); break;
      default: return;
    }
    event.preventDefault();
  }

  focusMeasurement(key: string): void {
    const host = this.hostElement.nativeElement;
    const buttons = Array.from(host.querySelectorAll<HTMLButtonElement>('[data-drawing-measure]'));
    const button = buttons.find(item => item.dataset.drawingMeasure === key)
      ?? host.querySelector<HTMLButtonElement>('[data-viewport-zoom]:not(:disabled)');
    button?.focus();
  }

  protected openMeasurement(event: MouseEvent, { key, target, fields }: DrawingMeasurementTarget): void {
    event.stopPropagation();
    if (this.gesture || this.viewGestures.active || this.previewOnly() || (event.detail > 0 && this.suppressClick)) return;
    if (this.dividerPlacementArmed() && event.detail > 0) {
      this.dividerPlacementPicked.emit(this.dividerPointAt(event, this.lastPointerType !== 'mouse'));
      return;
    }
    this.measurementRequested.emit({ key, target, fields });
  }

  protected stepZoom(direction: number): void {
    if (this.gesture || this.viewGestures.active) return;
    this.view.update(view => reframeViewport(view, view.zoom + direction * ZOOM_STEP));
  }

  protected resetView(): void {
    if (this.gesture || this.viewGestures.active) return;
    this.view.set(INITIAL_VIEWPORT);
    this.panMode.set(false);
  }

  setPanMode(active: boolean): void {
    if (this.gesture || this.viewGestures.active || this.panMode() === active) return;
    this.panMode.set(active);
    this.clearHover();
  }

  protected panBy(x: number, y: number): void {
    if (this.gesture || this.viewGestures.active) return;
    this.view.update(view => reframeViewport(view, view.zoom, { x: 0, y: 0 }, { x: -x * PAN_STEP, y: -y * PAN_STEP }));
  }

  protected pointerDown(event: PointerEvent): void {
    if (event.button !== 0 || this.previewOnly()) return;
    if (event.isPrimary && !this.viewGestures.active) this.suppressClick = false;
    this.lastPointerType = event.pointerType;
    if (event.pointerType === 'touch' || this.panMode()) {
      const { point } = this.surfacePoint(event);
      if (this.viewGestures.begin(event.pointerId, point, event.pointerType, this.panMode())) {
        this.cancelDividerDrag();
        this.suppressClick = true;
        this.viewMoving.set(true);
        this.clearHover();
        const viewport = this.viewport().nativeElement;
        for (const id of this.viewGestures.capturedIds) {
          if (!viewport.hasPointerCapture(id)) viewport.setPointerCapture(id);
        }
        return;
      }
    }
    if (!event.isPrimary || this.gesture || this.viewGestures.active || this.panMode() ||
        this.dividerPlacementArmed() || this.libraryDragActive() ||
        (event.target instanceof Element && event.target.closest('[data-drawing-measure]'))) return;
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
    if (this.suppressClick || this.panMode() || this.viewGestures.active) {
      this.suppressClick = false;
      event.stopPropagation();
      return;
    }
    const kind = event instanceof PointerEvent && event.pointerType ? event.pointerType : this.lastPointerType;
    const coarse = kind === 'touch' || kind === 'pen';
    if (this.dividerPlacementArmed()) {
      this.dividerPlacementPicked.emit(this.dividerPointAt(event, coarse));
      return;
    }
    const pointer = this.drawingPointer(event, coarse);
    this.selectionChange.emit(pointer ? resolveDrawingHit(this.scene().targets, pointer) : null);
  }

  protected pointerMove(event: PointerEvent): void {
    this.updateViewportGesture(event);
    if (this.viewGestures.active || this.panMode()) return;
    const gesture = this.gesture;
    if (!gesture) {
      if (this.dividerPlacementArmed()) {
        this.aim.set(this.dividerPointAt(event, event.pointerType !== 'mouse'));
        this.hover.set(null);
        return;
      }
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
    const movedView = this.viewGestures.owns(event.pointerId);
    if (movedView) this.updateViewportGesture(event);
    this.viewGestures.end(event.pointerId);
    this.viewMoving.set(this.viewGestures.active);
    if (movedView) return;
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
    if (event.type === 'lostpointercapture' && event.target !== this.viewport().nativeElement) return;
    this.viewGestures.end(event.pointerId);
    this.viewMoving.set(this.viewGestures.active);
    if (event.pointerId === this.gesture?.pointerId) this.cancelDividerDrag();
  }

  cancelActiveDrag(): boolean {
    const captured = this.viewGestures.reset();
    this.viewMoving.set(false);
    if (captured.length) {
      const viewport = this.viewport().nativeElement;
      for (const id of captured) {
        if (viewport.hasPointerCapture(id)) viewport.releasePointerCapture(id);
      }
    }
    const panning = this.panMode();
    this.panMode.set(false);
    return this.cancelDividerDrag() || captured.length > 0 || panning;
  }

  private cancelDividerDrag(): boolean {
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
    if (gesture && !this.viewGestures.owns(gesture.pointerId) && gesture.viewport.hasPointerCapture(gesture.pointerId)) {
      gesture.viewport.releasePointerCapture(gesture.pointerId);
    }
  }

  private updateViewportGesture(event: PointerEvent): void {
    if (event.pointerType !== 'touch' && !this.viewGestures.active) return;
    const { point, size } = this.surfacePoint(event);
    if (size.width && size.height) this.view.update(view => this.viewGestures.move(event.pointerId, point, size, view));
  }

  private surfacePoint(event: MouseEvent) {
    const rect = this.viewport().nativeElement.getBoundingClientRect();
    return { point: { x: event.clientX - rect.left, y: event.clientY - rect.top }, size: rect };
  }

  private readonly navigateFromWheel = (event: WheelEvent): void => {
    const zooming = event.ctrlKey || event.metaKey;
    if ((!zooming && !this.libraryDragActive()) || this.previewOnly()) return;
    event.preventDefault();
    if (this.gesture || this.viewGestures.active) return;
    const { point, size } = this.surfacePoint(event);
    if (!size.width || !size.height) return;
    const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? size.height : 1;
    if (!zooming) {
      const horizontal = event.deltaX || (event.shiftKey ? event.deltaY : 0);
      const vertical = event.shiftKey ? 0 : event.deltaY;
      this.view.update(view => reframeViewport(view, view.zoom, { x: 0, y: 0 }, {
        x: -horizontal * units / size.width, y: -vertical * units / size.height,
      }));
      return;
    }
    const anchor = { x: point.x / size.width, y: point.y / size.height };
    this.view.update(view => reframeViewport(view, view.zoom * Math.exp(-event.deltaY * units / 300), anchor));
  };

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
    this.aim.set(null);
    this.hover.set(null);
  }

  private drawingPointer(event: Pick<MouseEvent, 'clientX' | 'clientY'>, coarse: boolean): DrawingPointer | null {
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
      if (this.compactPreview()) return;
      const observer = new ResizeObserver(([entry]) => {
        if (entry.contentRect.width > 0) this.viewportWidth.set(entry.contentRect.width);
      });
      const viewport = this.viewport().nativeElement;
      const surface = this.surface().nativeElement;
      observer.observe(viewport);
      if (!this.previewOnly()) surface.addEventListener('wheel', this.navigateFromWheel, { passive: false });
      destroyRef.onDestroy(() => {
        surface.removeEventListener('wheel', this.navigateFromWheel);
        observer.disconnect();
        this.releaseGesture();
      });
    });
  }
}
