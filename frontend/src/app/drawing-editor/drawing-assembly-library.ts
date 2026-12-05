// الهدف: عرض بطاقات التجميعات والقواطع وإدارة اختيارها وسحبها إلى الرسم.
// Purpose: Present assembly and divider cards and manage their selection and dragging.

import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, output } from '@angular/core';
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
    <section class="surface library" aria-labelledby="drawing-library-heading">
      @let selection = selected();
      <h2 id="drawing-library-heading">مكتبة القطع</h2>
      @for (group of groups(); track group.name) {
        <div class="library-group" role="group" [attr.aria-label]="group.name">
          <h3>{{ group.name }}</h3>
          <div class="library-options">
            @for (card of group.cards; track card.item.preset.id) {
              @let item = card.item;
              @let active = selection !== null && item.preset.id === selection.preset.id;
              <div class="library-card" [class.active]="active" [attr.data-library-preset]="item.preset.id"
                (pointerdown)="startPointer($event, item)"
                (dragstart)="$event.preventDefault()" (click)="choose($event, item)">
                <div class="library-thumbnail" aria-hidden="true">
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
    </section>
  `,
  styles: `
    :host { display: block; min-inline-size: 0; }
    .library { display: grid; gap: .65rem; padding: .85rem; }
    h2 { font-size: 1rem; font-weight: 750; }
    h3 { font-size: .85rem; font-weight: 700; margin-block-end: .35rem; }
    .library-options { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 5rem), 1fr)); gap: .45rem; }
    .library-card { overflow: hidden; border: 1px solid var(--rule); border-radius: .55rem; cursor: grab; user-select: none; }
    .library-card:hover, .library-card.active { border-color: var(--color-primary); }
    .library-card.active { box-shadow: inset 0 0 0 1px var(--color-primary); background: #edf3fc; }
    .library-card:focus-within { outline: 2px solid var(--color-primary); outline-offset: 2px; }
    .library-thumbnail { touch-action: none; background: #ecf4f9; }
    .library-thumbnail > * { pointer-events: none; }
    .divider-card-icon { display: block; inline-size: 100%; }
    .card-frame { fill: #f9fcff; stroke: #4d6378; stroke-width: 2; }
    .card-crossbar { stroke: #8095a9; stroke-width: 2; }
    .card-cut { stroke: #126f69; stroke-width: 3.5; }
    .library-card .btn { width: 100%; white-space: normal; height: auto; padding: .25rem; background: transparent; border: 0; cursor: inherit; }
    .library-hint { color: #36566a; font-size: .85rem; }
  `,
})
export class DrawingAssemblyLibrary {
  readonly presets = input.required<readonly DrawingAssemblyPreset[]>();
  readonly selected = input<DrawingLibraryItem | null>(null);
  readonly canPlaceInSelection = input(false);
  readonly disabled = input(false);
  readonly chosen = output<DrawingLibraryItem>();
  readonly placeInSelection = output<void>();
  readonly dragAction = output<LibraryDragAction>();

  protected readonly groups = computed(() => [
    { name: 'التجميعات', cards: this.presets().map(preset => ({
      item: { kind: 'assembly', preset } as const, thumbnail: drawingAssemblyThumbnail(preset.configuration),
    })) },
    { name: 'القواطع', cards: DRAWING_DIVIDER_PRESETS.map(preset => ({
      item: { kind: 'divider', preset } as const, thumbnail: undefined,
    })) },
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
