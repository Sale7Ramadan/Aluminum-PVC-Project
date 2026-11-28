import { CurrencyPipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { apiError, WorkshopApi } from './api';
import { Icon } from './icon';
import { categoryLabels, unitLabels } from './labels';
import { Modal } from './modal';
import { Material, MaterialCategory, MaterialInput } from './models';

@Component({
  imports: [CurrencyPipe, DecimalPipe, FormsModule, Icon, Modal],
  templateUrl: './materials.html',
})
export class Materials {
  private readonly api = inject(WorkshopApi);
  readonly materials = signal<Material[]>([]);
  readonly query = signal('');
  readonly category = signal<MaterialCategory | 'all'>('all');
  readonly categories = ['profile', 'glass', 'accessory'] as const;
  readonly units = ['meter', 'sqm', 'piece'] as const;
  readonly categoryNames = categoryLabels;
  readonly unitNames = unitLabels;
  readonly loading = signal(true);
  readonly error = signal('');
  readonly actionError = signal('');
  readonly editor = signal<{ id?: number; values: MaterialInput } | null>(null);
  readonly busy = signal(false);
  readonly togglePending = signal<number | null>(null);
  readonly saveError = signal('');
  readonly filtered = computed(() => this.materials().filter(m =>
    (this.category() === 'all' || m.category === this.category()) &&
    m.name.toLocaleLowerCase().includes(this.query().trim().toLocaleLowerCase())
  ));

  constructor() { this.load(); }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    this.api.materials().pipe(finalize(() => this.loading.set(false))).subscribe({
      next: rows => this.materials.set(rows),
      error: error => this.error.set(apiError(error)),
    });
  }

  edit(material?: Material): void {
    this.saveError.set('');
    const values: MaterialInput = material
      ? { name: material.name, category: material.category, unit: material.unit, costPrice: material.costPrice,
          sellPrice: material.sellPrice, calculationDivisor: material.calculationDivisor, isActive: material.isActive }
      : { name: '', category: 'profile', unit: 'meter', costPrice: 0, sellPrice: 0, calculationDivisor: 1, isActive: true };
    this.editor.set({ id: material?.id, values });
  }

  save(): void {
    const editor = this.editor();
    if (!editor || this.busy()) return;
    this.saveError.set('');
    this.busy.set(true);
    this.api.saveMaterial({ ...editor.values, name: editor.values.name.trim() }, editor.id)
      .pipe(finalize(() => this.busy.set(false))).subscribe({
        next: () => { this.editor.set(null); this.load(); },
        error: error => this.saveError.set(apiError(error)),
      });
  }

  toggle(material: Material): void {
    if (this.togglePending() !== null) return;
    this.actionError.set('');
    this.togglePending.set(material.id);
    this.api.setMaterialActive(material.id, !material.isActive)
      .pipe(finalize(() => this.togglePending.set(null))).subscribe({
        next: row => this.materials.update(rows => rows.map(m => m.id === row.id ? row : m)),
        error: error => this.actionError.set(apiError(error)),
      });
  }
}
