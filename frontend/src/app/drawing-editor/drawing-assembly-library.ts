// الهدف: عرض تكوينات المكتبة وإتاحة اختيارها لتركيبها في الخانة.
// Purpose: Present the assembly library and let the user select a preset for placement.

import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { DrawingAssemblyPreset } from './drawing-assembly-catalog';

@Component({
  selector: 'workshop-drawing-assembly-library',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="surface library" aria-labelledby="drawing-library-heading">
      <h2 id="drawing-library-heading">مكتبة القطع</h2>
      <div class="library-options" role="group" aria-label="تكوينات المكتبة">
        @for (preset of presets(); track preset.id) {
          @let active = preset.id === selected()?.id;
          <button type="button" class="btn" [class.btn-primary]="active" [class.btn-outline]="!active"
            [attr.aria-pressed]="active" [disabled]="disabled()" (click)="chosen.emit(preset)">
            {{ preset.name }}
          </button>
        }
      </div>
      <p class="library-hint" role="status">
        @if (selected(); as preset) {
          اختار خانة من الرسم أو الخصائص لتركيب «{{ preset.name }}».
        } @else {
          اختار تكوين، وبعدين حدّد الخانة.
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
    .library-options { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 10.5rem), 1fr)); gap: .45rem; }
    .library-options .btn { justify-content: start; white-space: normal; text-align: start; height: auto; }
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
}
