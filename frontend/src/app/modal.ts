import { afterNextRender, Component, ElementRef, input, output, viewChild } from '@angular/core';
import { Icon } from './icon';

@Component({
  selector: 'workshop-modal',
  imports: [Icon],
  template: `
    <dialog #dialog class="modal workshop-modal" [attr.aria-labelledby]="titleId()" (cancel)="cancel($event)">
      <div class="modal-box" [class.modal-wide]="wide()">
        <header class="modal-heading">
          <h2 [id]="titleId()">{{ title() }}</h2>
          <button type="button" class="btn btn-ghost icon-button" aria-label="إغلاق" [disabled]="busy()" (click)="closed.emit()">
            <workshop-icon name="close"/>
          </button>
        </header>
        <ng-content/>
      </div>
    </dialog>
  `,
})
export class Modal {
  readonly title = input.required<string>();
  readonly titleId = input('modal-title');
  readonly wide = input(false);
  readonly busy = input(false);
  readonly closed = output<void>();
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    afterNextRender(() => this.dialog().nativeElement.showModal());
  }

  cancel(event: Event): void {
    event.preventDefault();
    if (!this.busy()) this.closed.emit();
  }
}
