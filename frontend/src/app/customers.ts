import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { apiError, WorkshopApi } from './api';
import { Icon } from './icon';
import { Modal } from './modal';
import { Customer, CustomerInput } from './models';

@Component({
  imports: [FormsModule, Icon, Modal],
  templateUrl: './customers.html',
})
export class Customers {
  private readonly api = inject(WorkshopApi);
  readonly customers = signal<Customer[]>([]);
  readonly query = signal('');
  readonly filtered = computed(() => {
    const term = this.query().trim().toLocaleLowerCase();
    return this.customers().filter(c => c.name.toLocaleLowerCase().includes(term) || c.phone?.includes(term));
  });
  readonly loading = signal(true);
  readonly error = signal('');
  readonly editor = signal<{ id?: number; values: CustomerInput } | null>(null);
  readonly busy = signal(false);
  readonly saveError = signal('');

  constructor() { this.load(); }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    this.api.customers().pipe(finalize(() => this.loading.set(false))).subscribe({
      next: rows => this.customers.set(rows),
      error: error => this.error.set(apiError(error)),
    });
  }

  edit(customer?: Customer): void {
    this.saveError.set('');
    const values = customer ? { name: customer.name, phone: customer.phone, address: customer.address, notes: customer.notes }
      : { name: '', phone: null, address: null, notes: null };
    this.editor.set({ id: customer?.id, values });
  }

  save(): void {
    const editor = this.editor();
    if (!editor || this.busy()) return;
    this.saveError.set('');
    this.busy.set(true);
    const values = { ...editor.values, name: editor.values.name.trim() };
    this.api.saveCustomer(values, editor.id).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => { this.editor.set(null); this.load(); },
      error: error => this.saveError.set(apiError(error)),
    });
  }
}
