// الهدف: عرض تكوينات المكتبة وإتاحة اختيارها لتركيبها في الخانة.
// Purpose: Present the assembly library and let the user select a preset for placement.

import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, output } from '@angular/core';
import type { DrawingAssemblyPreset } from './drawing-assembly-catalog';
import { drawingAssemblyThumbnail } from './drawing-assembly-edit';
import { DrawingSvg } from './drawing-svg';

export interface AssemblyDragPoint {
  readonly clientX: number;
  readonly clientY: number;
  readonly coarse: boolean;
}

export type AssemblyLibraryDragAction =
  | { readonly kind: 'start'; readonly preset: DrawingAssemblyPreset; readonly point: AssemblyDragPoint }
  | { readonly kind: 'move' | 'drop'; readonly point: AssemblyDragPoint }
  | { readonly kind: 'cancel' };

interface PresetPointer {
  readonly id: number;
  readonly element: HTMLElement;
  readonly preset: DrawingAssemblyPreset;
  readonly start: AssemblyDragPoint;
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
      <h2 id="drawing-library-heading">مكتبة القطع</h2>
      <div class="library-options" role="group" aria-label="تكوينات المكتبة">
        @for (card of cards(); track card.preset.id) {
          @let preset = card.preset;
          @let active = preset.id === selected()?.id;
          <div class="library-card" [class.active]="active" [attr.data-library-preset]="preset.id"
            (pointerdown)="startPointer($event, preset)"
            (dragstart)="$event.preventDefault()" (click)="choose($event, preset)">
            <div class="library-thumbnail" aria-hidden="true">
              @if (card.thumbnail; as thumbnail) {
                <workshop-drawing-svg [geometry]="thumbnail.geometry" [openings]="thumbnail.openings"
                  [previewOnly]="true" [compactPreview]="true"/>
              }
            </div>
            <button type="button" class="btn btn-sm" [attr.aria-pressed]="active" [disabled]="disabled()">
              {{ preset.name }}
            </button>
          </div>
        }
      </div>
      <p class="library-hint" role="status">
        @if (selected(); as preset) {
          اختار خانة من الرسم أو الخصائص لتركيب «{{ preset.name }}».
        } @else {
          اسحب البطاقة لخانة، أو اختارها وبعدين حدّد الخانة.
        }
      </p>
      @if (selected() && canPlaceInSelection()) {
        <button type="button" class="btn btn-sm btn-outline" [disabled]="disabled()"
          (click)="placeInSelection.emit()">معاينة في الخانة المحددة</button>
      }
    </section>
  `,
  styles: `
    :host { display: block; min-inline-size: 0; }
    .library { display: grid; gap: .65rem; padding: .85rem; }
    h2 { font-size: 1rem; font-weight: 750; }
    .library-options { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 5.75rem), 1fr)); gap: .45rem; }
    .library-card { overflow: hidden; border: 1px solid var(--rule); border-radius: .55rem; cursor: grab; user-select: none; }
    .library-card:hover, .library-card.active { border-color: var(--color-primary); }
    .library-card.active { box-shadow: inset 0 0 0 1px var(--color-primary); background: #edf3fc; }
    .library-card:focus-within { outline: 2px solid var(--color-primary); outline-offset: 2px; }
    .library-thumbnail { touch-action: none; background: #ecf4f9; }
    .library-thumbnail > * { pointer-events: none; }
    .library-card .btn { width: 100%; white-space: normal; height: auto; padding: .25rem; background: transparent; border: 0; cursor: inherit; }
    .library-hint { color: #36566a; font-size: .85rem; }
  `,
})
export class DrawingAssemblyLibrary {
  readonly presets = input.required<readonly DrawingAssemblyPreset[]>();
  readonly selected = input<DrawingAssemblyPreset | null>(null);
  readonly canPlaceInSelection = input(false);
  readonly disabled = input(false);
  readonly chosen = output<DrawingAssemblyPreset>();
  readonly placeInSelection = output<void>();
  readonly dragAction = output<AssemblyLibraryDragAction>();

  protected readonly cards = computed(() => this.presets().map(preset => ({
    preset, thumbnail: drawingAssemblyThumbnail(preset.configuration),
  })));
  private pointer: PresetPointer | null = null;
  private suppressClick = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      if (this.pointer) this.releasePointer(this.pointer);
    });
  }

  protected choose(event: MouseEvent, preset: DrawingAssemblyPreset): void {
    if (!this.disabled() && !this.pointer?.started && (!this.suppressClick || event.detail === 0)) this.chosen.emit(preset);
  }

  protected startPointer(event: PointerEvent, preset: DrawingAssemblyPreset): void {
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
    this.pointer = { id: event.pointerId, element, preset, start: this.dragPoint(event), listeners, started: false };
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
      this.dragAction.emit({ kind: 'start', preset: pointer.preset, point });
    }
  };

  private readonly finishPointer = (event: PointerEvent): void => {
    const pointer = this.pointer;
    if (!pointer || pointer.id !== event.pointerId) return;
    this.releasePointer(pointer);
    if (pointer.started) this.dragAction.emit({ kind: 'drop', point: this.dragPoint(event) });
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

  private dragPoint(event: PointerEvent): AssemblyDragPoint {
    return { clientX: event.clientX, clientY: event.clientY, coarse: event.pointerType !== 'mouse' };
  }
}
