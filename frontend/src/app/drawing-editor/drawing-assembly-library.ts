// الهدف: عرض بطاقات التجميعات والقواطع وإدارة اختيارها وسحبها إلى الرسم.
// Purpose: Present assembly and divider cards and manage their selection and dragging.

import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import type { DrawingAssemblyPreset } from './drawing-assembly-catalog';
import { drawingAssemblyThumbnail } from './drawing-assembly-edit';
import { DRAWING_DIVIDER_PRESETS } from './drawing-divider-placement';
import type { DrawingDividerPreset } from './drawing-divider-placement';
import { DrawingSvg } from './drawing-svg';

export type DrawingLibraryItem =
  | { readonly kind: 'assembly'; readonly preset: DrawingAssemblyPreset }
  | { readonly kind: 'divider'; readonly preset: DrawingDividerPreset };

export interface LibraryDragPoint {
  readonly clientX: number;
  readonly clientY: number;
  readonly coarse: boolean;
}

export type LibraryDragAction =
  | { readonly kind: 'start'; readonly item: DrawingLibraryItem; readonly point: LibraryDragPoint }
  | { readonly kind: 'move' | 'drop'; readonly point: LibraryDragPoint }
  | { readonly kind: 'cancel' };

interface PresetPointer {
  readonly id: number;
  readonly element: HTMLElement;
  readonly item: DrawingLibraryItem;
  readonly start: LibraryDragPoint;
  readonly listeners: AbortController;
  started: boolean;
}

const PLACEMENT_DRAG_THRESHOLD = 6;

@Component({
  selector: 'workshop-drawing-assembly-library',
  imports: [DrawingSvg],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:blur)': 'cancelDrag()' },
  template: `
    @if (railOnly()) {
      <div class="divider-rail" role="group" aria-label="اسحب القاطع أو الزجاج إلى الرسم">
        @if (glassItem(); as glass) {
          <button type="button" class="library-thumbnail" data-glass-cut aria-label="لوح زجاج ثابت"
            [disabled]="disabled()" [attr.aria-pressed]="selected()?.preset?.id === glass.preset.id"
            (pointerdown)="startPointer($event,glass)" (click)="choose($event,glass)">
            <svg viewBox="0 0 40 32" aria-hidden="true">
              <rect x="2" y="2" width="36" height="28" fill="#91d1ee" stroke="#274862" stroke-width="2"/>
              <path d="M7 17L18 6M9 23L25 7" stroke="white" stroke-width="3"/>
            </svg>
            زجاج ثابت
          </button>
        }
        @for (item of shortcuts; track item.preset.id) {
          @let vertical = item.preset.axis === 'x';
          @let partial = item.preset.span === 'partial';
          <button type="button" class="library-thumbnail" [attr.data-cut]="item.preset.id"
            [disabled]="disabled()" [attr.aria-label]="item.preset.name"
            [attr.title]="item.preset.name + ' · اسحب أو اضغط ثم اختر الموضع'"
            [attr.aria-pressed]="selected()?.preset?.id === item.preset.id"
            (pointerdown)="startPointer($event,item)" (click)="choose($event,item)">
            <svg viewBox="0 0 40 32" aria-hidden="true">
              <rect class="card-frame" x="2" y="2" width="36" height="28"/>
              @if (partial) {
                <path class="card-crossbar" [attr.d]="vertical ? 'M2 16H38' : 'M20 2V30'"/>
              }
              <path stroke="#03766d" stroke-width="3.5"
                [attr.d]="vertical ? (partial ? 'M20 2V16' : 'M20 2V30') : (partial ? 'M2 16H20' : 'M2 16H38')"/>
            </svg>
            {{ vertical ? 'عمودي' : 'أفقي' }} {{ partial ? 'جزئي' : 'كامل' }}
          </button>
        }
      </div>
    } @else {
    <div class="library">
      @let selection = selected();
      <nav aria-label="تصفية المكتبة">
        @for (tab of tabs; track tab) {
          <button type="button" [attr.aria-pressed]="filter() === tab" (click)="filter.set(tab)">{{ tab }}</button>
        }
      </nav>
      @if (filter() === 'القطع') {
        <div class="families" role="group" aria-label="نوع القطعة">
          @for (type of families; track type.name) {
            <button type="button" [attr.aria-pressed]="family() === type.name" (click)="family.set(type.name)">
              <svg viewBox="0 0 32 26" aria-hidden="true" stroke="currentColor" stroke-width="1.6" fill="none">
                <rect x="2" y="2" width="28" height="22" fill="#89d7fe40"/>
                <path [attr.d]="type.path"/>
              </svg>
              {{ type.name }}
            </button>
          }
        </div>
      }
      @if (!groups().length) { <p class="library-hint">اختر من القطع أو اضغط النجمة لحفظ قطعة.</p> }
      @for (group of groups(); track group.name) {
        <div class="library-group" role="group" [attr.aria-label]="group.name">
          <h3>{{ filter() === 'القطع' && family() !== 'قواطع' ? family() : group.name }}</h3>
          <div class="library-options">
            @for (card of group.cards; track card.item.preset.id) {
              @let item = card.item;
              @let active = selection !== null && item.preset.id === selection.preset.id;
              <div class="library-card" [class.active]="active" [attr.data-library-preset]="item.preset.id"
                (pointerdown)="startPointer($event, item)"
                (dragstart)="$event.preventDefault()" (click)="choose($event, item)">
                <button class="star" type="button" [attr.aria-label]="'تفضيل ' + item.preset.name"
                  [attr.aria-pressed]="favorites().includes(item.preset.id)" (pointerdown)="$event.stopPropagation()"
                  (click)="$event.stopPropagation(); favorite(item.preset.id)">★</button>
                <div class="library-thumbnail" aria-hidden="true">
                  <span class="slot">{{ card.slot }}</span>
                  @if (card.thumbnail; as thumbnail) {
                    <workshop-drawing-svg [geometry]="thumbnail.geometry" [openings]="thumbnail.openings"
                      [previewOnly]="true" [compactPreview]="true"/>
                  } @else if (item.kind === 'divider') {
                    @let vertical = item.preset.axis === 'x';
                    @let partial = item.preset.span === 'partial';
                    <svg viewBox="0 0 100 62" class="divider-card-icon" focusable="false">
                      <rect class="card-frame" x="8" y="8" width="84" height="46" rx="1"/>
                      @if (partial) {
                        <path class="card-crossbar" [attr.d]="vertical ? 'M8 31H92' : 'M50 8V54'"/>
                      }
                      <path class="card-cut"
                        [attr.d]="vertical ? (partial ? 'M50 8V31' : 'M50 8V54') : (partial ? 'M8 31H50' : 'M8 31H92')"/>
                    </svg>
                  }
                </div>
                <button type="button" class="btn btn-sm" [attr.aria-pressed]="active" [disabled]="disabled()">
                  {{ item.preset.name }}
                </button>
              </div>
            }
          </div>
        </div>
      }
      <p class="library-hint" role="status">
        @if (selected(); as item) {
          @if (item.kind === 'divider') {
            حدّد موضع «{{ item.preset.name }}» على الرسم.
          } @else {
            اختار خانة من الرسم أو الخصائص لتركيب «{{ item.preset.name }}».
          }
        } @else {
          اسحب البطاقة لخانة، أو اختارها وبعدين حدّد الخانة.
        }
      </p>
      @if (selected() && canPlaceInSelection()) {
        <button type="button" class="btn btn-sm btn-outline" [disabled]="disabled()"
          (click)="placeInSelection.emit()">
          {{ selected()?.kind === 'divider' ? 'استخدم منتصف الخانة المحددة' : 'معاينة في الخانة المحددة' }}
        </button>
      }
    </div>
    }
  `,
  styles: `
    :host { display: block; min-inline-size: 0; }
    .divider-rail { display:grid; padding:5px; gap:5px; }
    .divider-rail button { padding:6px 1px; font-size:.71rem; line-height:1.35; font-weight:700; color:#19384e; border:1px solid #c7d7df; border-radius:5px; background:white; cursor:grab; }
    .divider-rail button[aria-pressed=true] { box-shadow:inset 0 0 0 2px #006854; }
    .divider-rail svg { display:block; width:42px; margin:0 auto 4px; }
    .divider-rail button:hover,.divider-rail button[aria-pressed=true] { background:#d5f6ed; border-color:#057266; color:#005448; }
    .divider-rail button:disabled { opacity:.5; cursor:default; }
    @media(max-width:1050px) {
      .divider-rail { grid-template-columns:repeat(5,minmax(0,1fr)); }
      .divider-rail svg { width:28px; }
    }
    .library { container-type:inline-size; display: grid; gap: .65rem; }
    .library-group + .library-group { border-block-start: 1px solid var(--rule); padding-block-start: .5rem; }
    h3 { font-size: .78rem; font-weight: 750; margin-block-end: .3rem; }
    .library-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .3rem; }
    :host(.picture-library) :is(nav,.star,.slot,.library-hint,h3) { display:none; }
    :host(.picture-library) .families svg { width:clamp(30px,3vw,46px); }
    :host(.picture-library) .families button { min-height:56px; font-size:.8rem; }
    :host(.picture-library) .library-options { grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px; }
    :host(.picture-library) .library-card .btn { font-size:.82rem; font-weight:700; }
    @container(max-width:160px) {
      :host(.picture-library) .families { grid-template-columns:1fr 1fr; }
      :host(.picture-library) .library-options { grid-template-columns:1fr; }
    }
    .families { display:grid; grid-template-columns:repeat(3,1fr); gap:4px; }
    .families button { cursor:pointer; color:#26455e; background:#f5f8fb; border:1px solid #cedce5; border-radius:5px; padding:6px 0; font-weight:700; font-size:.72rem; }
    .families button[aria-pressed=true] { color:#005c58; background:#d9f5ef; border-color:#087770; }
    .families svg { width:30px; margin:0 auto 3px; display:block; }
    .families button:hover { border-color:#087770; }
    nav { display:flex; gap:4px; flex-wrap:wrap; }
    nav button { font-size:.78rem; padding:.35rem .55rem; background:#edf3fa; border-radius:.35rem; cursor:pointer; }
    nav button[aria-pressed=true] { color:white; background:#125957; }
    .star { position:absolute; top:0; left:0; z-index:2; width:26px; height:26px; background:#fffe; color:#53697b; cursor:pointer; border-radius:0 0 8px 0; }
    .star[aria-pressed=true] { color:#944a00; background:#ffe4a0; }
    .library-card { position:relative; overflow: hidden; border: 1px solid var(--rule); border-radius: .45rem; cursor: grab; user-select: none; }
    .library-card:hover, .library-card.active { border-color: var(--color-primary); }
    .library-card.active { box-shadow: inset 0 0 0 1px var(--color-primary); background: #edf3fc; }
    .library-card:focus-within { outline: 2px solid var(--color-primary); outline-offset: 2px; }
    .slot { position:absolute; inset: 2px 2px auto auto; z-index:1; font:bold 11px/17px Arial; width:17px; text-align:center; color:white; background:#18394d; border-radius:4px; pointer-events:none }
    @container (min-width: 242px) { .library-group:first-child .library-options {grid-template-columns:repeat(3,minmax(0,1fr))} }
    .library-thumbnail { position:relative; touch-action: none; background: #e8f3f8; }
    .library-thumbnail > * { pointer-events: none; }
    .divider-card-icon { display: block; inline-size: 100%; }
    .card-frame { fill: #f9fcff; stroke: #4d6378; stroke-width: 2; }
    .card-crossbar { stroke: #8095a9; stroke-width: 2; }
    @container (max-width: 144px) { .library-options { grid-template-columns:1fr; } }
    .card-cut { stroke: #c55808; stroke-width: 5; }
    .library-card .btn {
      width: 100%; min-block-size: 2.35rem; height: auto; padding: .2rem; white-space: normal;
      background: transparent; border: 0; cursor: inherit; font-size: .73rem; line-height: 1.35;
    }
    .library-hint { color: #36566a; font-size: .78rem; line-height: 1.45; }
    .library > .btn { white-space: normal; height: auto; min-block-size: 2.25rem; padding: .25rem; }
  `,
})
export class DrawingAssemblyLibrary {
  protected readonly glassItem = computed(() => {
    const preset = this.presets().find(item => item.configuration.kind === 'fixed');
    return preset ? {kind:'assembly', preset} as const : null;
  });

  startGlassDrag(event: PointerEvent, mm: number): void {
    const glass = this.glassItem();
    if (!glass) return;
    this.startPointer(event, {kind:'assembly', preset:{
      ...glass.preset, name:'زجاج ثابت · ' + mm + ' ملم', configuration:{kind:'fixed', glass:mm},
    }});
  }

  readonly railOnly = input(false);
  protected readonly shortcuts = DRAWING_DIVIDER_PRESETS.map(preset => ({kind:'divider', preset} as const));
  readonly presets = input.required<readonly DrawingAssemblyPreset[]>();
  readonly selected = input<DrawingLibraryItem | null>(null);
  readonly canPlaceInSelection = input(false);
  readonly disabled = input(false);
  readonly chosen = output<DrawingLibraryItem>();
  readonly placeInSelection = output<void>();
  readonly dragAction = output<LibraryDragAction>();

  showParts(): void {
    this.filter.set('القطع');
  }

  protected readonly tabs = ['القطع', 'المفضلة', 'الأخيرة'];
  protected readonly filter = signal('القطع');
  protected readonly family = signal('مفصلي');
  protected readonly families = [
    {name:'قواطع', path:'M16 2V24M2 13H30'},
    {name:'ثابت', path:'M9 13L16 6M10 19L22 7'},
    {name:'مفصلي', path:'M5 5L26 13L5 21'},
    {name:'سحّاب', path:'M16 2V24M5 13H13L10 10M13 13L10 16M27 13H19L22 10M19 13L22 16'},
    {name:'قلّاب', path:'M5 21L16 5L27 21'},
    {name:'أكورديون', path:'M3 13L10 6L16 19L22 6L29 13'},
  ];

  private category(item: DrawingLibraryItem): string {
    if (item.kind === 'divider') return 'قواطع';
    switch (item.preset.configuration.kind) {
      case 'sliding': return 'سحّاب';
      case 'fixed': return 'ثابت';
      case 'tilt':
      case 'tiltTurn': return 'قلّاب';
      case 'folding': return 'أكورديون';
      default: return 'مفصلي';
    }
  }
  protected readonly favorites = signal(this.readIds('favorites'));
  private readonly recent = signal(this.readIds('recent'));

  private readIds(key: string): string[] {
    try {
      const value = JSON.parse(localStorage.getItem('drawing.' + key) ?? '[]');
      return Array.isArray(value) ? value.filter(id => typeof id === 'string') : [];
    } catch {
      return [];
    }
  }

  private saveIds(key: string, ids: string[]): void {
    try { localStorage.setItem('drawing.' + key, JSON.stringify(ids)); }
    catch { /* Preferences still work for the open panel. */ }
  }

  protected favorite(id: string): void {
    const ids = this.favorites();
    this.favorites.set(ids.includes(id) ? ids.filter(key => key !== id) : [...ids, id]);
    this.saveIds('favorites', this.favorites());
  }

  remember(id: string): void {
    this.recent.set([id, ...this.recent().filter(key => key !== id)].slice(0, 8));
    this.saveIds('recent', this.recent());
  }

  protected readonly groups = computed(() => {
    if (this.filter() === 'القطع') {
      return this.catalog().map(group => ({
        name: group.name,
        cards: [...group.cards].filter(card => this.category(card.item) === this.family()),
      })).filter(group => group.cards.length);
    }
    const ids = this.filter() === 'المفضلة' ? this.favorites() : this.recent();
    return this.catalog().map(group => ({
      name: group.name,
      cards: [...group.cards].filter(card => ids.includes(card.item.preset.id))
        .sort((a, b) => ids.indexOf(a.item.preset.id) - ids.indexOf(b.item.preset.id)),
    })).filter(group => group.cards.length);
  });

  private readonly catalog = computed(() => [
    { name: 'الألواح والدرف', cards: this.presets().map((preset, index) => ({ slot: index + 1,
      item: { kind: 'assembly', preset } as const, thumbnail: drawingAssemblyThumbnail(preset.configuration),
    })) },
    ...(['partial', 'full'] as const).map(span => ({
      name: span === 'partial' ? 'القواطع الجزئية' : 'القواطع كاملة المدى',
      cards: DRAWING_DIVIDER_PRESETS.filter(preset => preset.span === span).map(preset => ({
        slot: this.presets().length + DRAWING_DIVIDER_PRESETS.indexOf(preset) + 1, item: { kind: 'divider', preset } as const, thumbnail: undefined,
      })),
    })),
  ]);
  private pointer: PresetPointer | null = null;
  private suppressClick = false;
  private releaseClickGuard?: AbortController;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      if (this.pointer) this.releasePointer(this.pointer);
      this.releaseClickGuard?.abort();
    });
  }

  protected choose(event: MouseEvent, item: DrawingLibraryItem): void {
    if (!this.disabled() && !this.pointer?.started && (!this.suppressClick || event.detail === 0)) this.chosen.emit(item);
  }

  protected startPointer(event: PointerEvent, item: DrawingLibraryItem): void {
    if (this.disabled() || this.pointer || !event.isPrimary || event.button !== 0) return;
    this.suppressClick = false;
    if (event.pointerType === 'touch' && !(event.target instanceof Element && event.target.closest('.library-thumbnail'))) return;
    const element = event.currentTarget as HTMLElement;
    const listeners = new AbortController();
    const options = { capture: true, passive: true, signal: listeners.signal };
    element.ownerDocument.addEventListener('pointermove', this.movePointer, options);
    element.ownerDocument.addEventListener('pointerup', this.finishPointer, options);
    element.ownerDocument.addEventListener('pointercancel', this.cancelPointer, options);
    element.ownerDocument.addEventListener('lostpointercapture', this.cancelPointer, options);
    this.pointer = { id: event.pointerId, element, item, start: this.dragPoint(event), listeners, started: false };
    element.setPointerCapture(event.pointerId);
  }

  private readonly movePointer = (event: PointerEvent): void => {
    const pointer = this.pointer;
    if (!pointer || pointer.id !== event.pointerId) return;
    const point = this.dragPoint(event);
    if (pointer.started) {
      this.dragAction.emit({ kind: 'move', point });
    } else if (Math.hypot(point.clientX - pointer.start.clientX, point.clientY - pointer.start.clientY) >= PLACEMENT_DRAG_THRESHOLD) {
      pointer.started = true;
      this.dragAction.emit({ kind: 'start', item: pointer.item, point });
    }
  };

  private readonly finishPointer = (event: PointerEvent): void => {
    const pointer = this.pointer;
    if (!pointer || pointer.id !== event.pointerId) return;
    this.releasePointer(pointer);
    if (pointer.started) {
      this.ignoreReleaseClick(pointer);
      this.dragAction.emit({ kind: 'drop', point: this.dragPoint(event) });
    }
  };

  private readonly cancelPointer = (event: PointerEvent): void => {
    if (this.pointer?.id === event.pointerId) this.cancelDrag();
  };

  cancelDrag(): void {
    const pointer = this.pointer;
    if (!pointer) return;
    this.releasePointer(pointer);
    if (pointer.started) this.dragAction.emit({ kind: 'cancel' });
  }

  private releasePointer(pointer: PresetPointer): void {
    this.pointer = null;
    this.suppressClick = pointer.started;
    pointer.listeners.abort();
    if (pointer.element.hasPointerCapture(pointer.id)) pointer.element.releasePointerCapture(pointer.id);
  }

  private ignoreReleaseClick(pointer: PresetPointer): void {
    this.releaseClickGuard?.abort();
    const guard = new AbortController();
    this.releaseClickGuard = guard;
    const document = pointer.element.ownerDocument;
    const options = { capture: true, signal: guard.signal };
    document.addEventListener('pointerdown', () => guard.abort(), options);
    document.addEventListener('click', event => {
      // A release can generate a click on the drawing or the source card.
      if (event.detail === 0 || (event instanceof PointerEvent && event.pointerId !== pointer.id)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      guard.abort();
    }, options);
    document.defaultView?.setTimeout(() => guard.abort(), 350);
  }

  private dragPoint(event: PointerEvent): LibraryDragPoint {
    return { clientX: event.clientX, clientY: event.clientY, coarse: event.pointerType !== 'mouse' };
  }
}
