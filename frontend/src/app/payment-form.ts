import { Component, inject, input, OnInit, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { apiError, WorkshopApi } from './api';
import { today } from './labels';
import { Modal } from './modal';
import { Payment, PaymentInput } from './models';

@Component({
  selector: 'workshop-payment-form',
  imports: [FormsModule, Modal],
  template: `
    <workshop-modal [title]="payment() ? 'تعديل الدفعة' : 'تسجيل دفعة'" [busy]="busy()" (closed)="closed.emit()">
      <form #form="ngForm" class="form-stack" (ngSubmit)="save()">
        @if (error()) { <div class="alert alert-error" role="alert">{{ error() }}</div> }
        <div class="form-grid">
          <label>المبلغ (USD)<input class="input" name="amount" type="number" min="0.01" max="1000000000" step="0.01" required [(ngModel)]="draft.amount" /></label>
          <label>التاريخ<input class="input" name="date" type="date" required [(ngModel)]="draft.paymentDate" /></label>
        </div>
        <label>ملاحظة<textarea class="textarea" name="note" maxlength="500" [(ngModel)]="draft.note"></textarea></label>
        <footer class="form-actions">
          <button class="btn btn-primary" [disabled]="busy() || form.invalid">{{ busy() ? 'جارٍ الحفظ…' : 'حفظ الدفعة' }}</button>
          <button type="button" class="btn btn-ghost" [disabled]="busy()" (click)="closed.emit()">إلغاء</button>
        </footer>
      </form>
    </workshop-modal>
  `,
})
export class PaymentForm implements OnInit {
  readonly projectId = input.required<number>();
  readonly payment = input<Payment>();
  readonly saved = output<void>();
  readonly closed = output<void>();
  readonly busy = signal(false);
  readonly error = signal('');
  private readonly api = inject(WorkshopApi);
  draft: PaymentInput = { amount: null, paymentDate: today(), note: null };

  ngOnInit(): void {
    const payment = this.payment();
    if (payment) {
      this.draft = { amount: payment.amount, paymentDate: payment.paymentDate, note: payment.note };
    }
  }

  save(): void {
    if (this.busy()) return;
    this.error.set('');
    this.busy.set(true);
    this.api.savePayment(this.projectId(), { ...this.draft }, this.payment()?.id)
      .pipe(finalize(() => this.busy.set(false))).subscribe({
        next: () => this.saved.emit(),
        error: error => this.error.set(apiError(error)),
      });
  }
}
