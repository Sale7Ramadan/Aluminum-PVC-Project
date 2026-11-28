import { Component, inject, input, OnInit, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { apiError, WorkshopApi } from './api';
import { markupLabels, statusLabels } from './labels';
import { Customer, Project, ProjectDetails, ProjectInput } from './models';
import { Modal } from './modal';

@Component({
  selector: 'workshop-project-form',
  imports: [FormsModule, Modal],
  template: `
    <workshop-modal [title]="project() ? 'تعديل المشروع' : 'مشروع جديد'" [busy]="busy()" (closed)="closed.emit()">
      <form #form="ngForm" class="form-stack" (ngSubmit)="save()">
        @if (error()) { <div class="alert alert-error" role="alert">{{ error() }}</div> }
        <label>اسم المشروع<input class="input" name="title" required maxlength="160" [(ngModel)]="draft.title" /></label>
        <div class="form-grid">
          <label>الزبون
            <select class="select" name="customer" aria-label="الزبون" required [(ngModel)]="draft.customerId">
              <option [ngValue]="null" disabled>اختر زبوناً</option>
              @for (customer of customers(); track customer.id) {
                <option [ngValue]="customer.id">{{ customer.name }}</option>
              }
            </select>
          </label>
          <label>حالة المشروع
            <select class="select" name="status" aria-label="حالة المشروع" [(ngModel)]="draft.status">
              @for (status of statuses; track status) { <option [value]="status">{{ statusNames[status] }}</option> }
            </select>
          </label>
          <label>ربح المشروع
            <select class="select" name="markup" aria-label="ربح المشروع" [(ngModel)]="draft.projectProfitType">
              @for (mode of markups; track mode) { <option [value]="mode">{{ markupNames[mode] }}</option> }
            </select>
          </label>
          @if (draft.projectProfitType !== 'none') {
            <label>{{ draft.projectProfitType === 'percent' ? 'نسبة الربح (%)' : 'قيمة الربح (USD)' }}
              <input class="input" name="profit" type="number" min="0" max="1000000" step="0.0001" required [(ngModel)]="draft.projectProfitValue" />
            </label>
          }
          <label>الخصم (USD)<input class="input" name="discount" type="number" min="0" max="1000000000" step="0.01" required [(ngModel)]="draft.discountAmount" /></label>
        </div>
        <label>ملاحظات<textarea class="textarea" name="notes" maxlength="2000" [(ngModel)]="draft.notes"></textarea></label>
        <details class="currency-settings">
          <summary>إعدادات العملة</summary>
          <p class="muted">عملة التسعير والدفعات هي USD. تُحفظ إعدادات العملة الثانوية لاستخدام مستقبلي.</p>
          <div class="form-grid">
            <label>رمز العملة الثانوية<input class="input" dir="ltr" name="currency" pattern="[A-Za-z]{3}" maxlength="3" [(ngModel)]="draft.secondaryCurrency" placeholder="EUR" /></label>
            <label>سعر الصرف<input class="input" name="rate" type="number" min="0.00000001" max="1000000000" step="0.00000001" required [(ngModel)]="draft.exchangeRate" /></label>
          </div>
        </details>
        <footer class="form-actions">
          <button class="btn btn-primary" [disabled]="busy() || form.invalid">{{ busy() ? 'جارٍ الحفظ…' : 'حفظ المشروع' }}</button>
          <button class="btn btn-ghost" type="button" [disabled]="busy()" (click)="closed.emit()">إلغاء</button>
        </footer>
      </form>
    </workshop-modal>
  `,
})
export class ProjectForm implements OnInit {
  readonly project = input<Project>();
  readonly customers = input.required<Customer[]>();
  readonly saved = output<ProjectDetails>();
  readonly closed = output<void>();
  readonly statusNames = statusLabels;
  readonly markupNames = markupLabels;
  readonly statuses = ['draft', 'in_progress', 'completed'] as const;
  readonly markups = ['none', 'percent', 'fixed'] as const;
  readonly busy = signal(false);
  readonly error = signal('');
  private readonly api = inject(WorkshopApi);
  draft: ProjectInput = {
    customerId: null, title: '', status: 'draft', currency: 'USD', exchangeRate: 1,
    secondaryCurrency: null, projectProfitType: 'none', projectProfitValue: 0, discountAmount: 0, notes: null,
  };

  ngOnInit(): void {
    const project = this.project();
    if (project) {
      const { customerId, title, status, currency, exchangeRate, secondaryCurrency,
        projectProfitType, projectProfitValue, discountAmount, notes } = project;
      this.draft = { customerId, title, status, currency, exchangeRate, secondaryCurrency,
        projectProfitType, projectProfitValue, discountAmount, notes };
    }
  }

  save(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    const body = { ...this.draft, title: this.draft.title.trim(),
      projectProfitValue: this.draft.projectProfitType === 'none' ? 0 : this.draft.projectProfitValue,
      secondaryCurrency: this.draft.secondaryCurrency?.trim().toUpperCase() || null };
    this.api.saveProject(body, this.project()?.id).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: value => this.saved.emit(value),
      error: error => this.error.set(apiError(error)),
    });
  }
}
