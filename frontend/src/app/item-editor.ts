import { CurrencyPipe, DecimalPipe } from '@angular/common';
import { Component, DestroyRef, inject, input, OnInit, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { catchError, finalize, map, of, Subject, switchMap, timer } from 'rxjs';
import { apiError, WorkshopApi } from './api';
import { Icon } from './icon';
import { LayoutDrawing } from './layout-drawing';
import { markupLabels, unitLabels, usageLabels, usagesByUnit } from './labels';
import { Modal } from './modal';
import { Item, ItemInput, Layout, Markup, Material, MaterialSelection, MaterialUnit } from './models';

const emptyLayout: Layout = { verticalDividers: [], horizontalDividers: [] };
const invalidLayout = 'استخدم نسباً مختلفة بين 0 و100، بحد أقصى 20 تقسيماً لكل اتجاه ومنزلتين عشريتين.';

@Component({
  selector: 'workshop-item-editor',
  imports: [CurrencyPipe, DecimalPipe, FormsModule, Icon, LayoutDrawing, Modal],
  templateUrl: './item-editor.html',
})
export class ItemEditor implements OnInit {
  readonly projectId = input.required<number>();
  readonly materials = input.required<Material[]>();
  readonly item = input<Item>();
  readonly saved = output<void>();
  readonly closed = output<void>();
  readonly unitNames = unitLabels;
  readonly usageNames = usageLabels;
  readonly markupNames = markupLabels;
  readonly markups = ['none', 'percent', 'fixed'] as const;
  readonly usageByUnit = usagesByUnit;
  readonly busy = signal(false);
  readonly saveError = signal('');
  readonly layout = signal<Layout | null>(emptyLayout);
  readonly layoutError = signal('');
  readonly quote = signal<Item | null>(null);
  readonly previewError = signal('');
  readonly previewBusy = signal(false);
  private readonly api = inject(WorkshopApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly previews = new Subject<ItemInput | null>();
  layoutText = JSON.stringify(emptyLayout, null, 2);
  dividerInputs = { verticalDividers: '', horizontalDividers: '' };
  draft: {
    itemName: string; quantity: number | null; widthCm: number | null; heightCm: number | null;
    itemProfitType: Markup; itemProfitValue: number | null; materials: MaterialSelection[];
  } = { itemName: '', quantity: 1, widthCm: null, heightCm: null, itemProfitType: 'none', itemProfitValue: 0, materials: [] };

  ngOnInit(): void {
    const item = this.item();
    if (item) {
      this.draft = {
        itemName: item.itemName, quantity: item.quantity, widthCm: item.widthCm, heightCm: item.heightCm,
        itemProfitType: item.itemProfitType, itemProfitValue: item.itemProfitValue,
        materials: item.materials.map(({ materialId, usage, multiplier }) => ({ materialId, usage, multiplier })),
      };
      this.layoutText = JSON.stringify(item.layoutJson, null, 2);
      this.layout.set(item.layoutJson);
      this.syncDividerInputs(item.layoutJson);
      this.quote.set(item);
    }

    this.previews.pipe(
      switchMap(body => {
        if (!body) return of({ quote: null, error: '' });
        return timer(250).pipe(
          switchMap(() => this.api.previewItem(this.projectId(), body, this.item()?.id)),
          map(quote => ({ quote, error: '' })),
          catchError(error => of({ quote: null, error: apiError(error) })),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(({ quote, error }) => {
      this.quote.set(quote);
      this.previewError.set(error);
      this.previewBusy.set(false);
    });
  }

  availableMaterials(): Material[] {
    return this.materials().filter(m => m.isActive && !this.draft.materials.some(line => line.materialId === m.id));
  }

  materialName(id: number): string {
    return this.materials().find(m => m.id === id)?.name
      ?? this.item()?.materials.find(m => m.materialId === id)?.materialName
      ?? String(id);
  }

  materialUnit(id: number): MaterialUnit {
    return this.item()?.materials.find(m => m.materialId === id)?.unit
      ?? this.materials().find(m => m.id === id)?.unit
      ?? 'piece';
  }

  addMaterial(picker: HTMLSelectElement): void {
    const id = Number(picker.value);
    picker.value = '';
    if (!id || this.draft.materials.length >= 100) return;
    const usage = this.usageByUnit[this.materialUnit(id)][0];
    this.draft.materials.push({ materialId: id, usage, multiplier: 1 });
    this.schedulePreview();
  }

  removeMaterial(id: number): void {
    this.draft.materials = this.draft.materials.filter(m => m.materialId !== id);
    this.schedulePreview();
  }

  setDividers(axis: keyof Layout, raw: string): void {
    this.dividerInputs[axis] = raw;
    try {
      const next = {
        verticalDividers: parseDividerInput(this.dividerInputs.verticalDividers),
        horizontalDividers: parseDividerInput(this.dividerInputs.horizontalDividers),
      };
      this.layoutText = JSON.stringify(next, null, 2);
      this.layout.set(next);
      this.layoutError.set('');
    } catch {
      this.layout.set(null);
      this.layoutError.set(invalidLayout);
    }
    this.schedulePreview();
  }

  setLayoutText(text: string): void {
    this.layoutText = text;
    try {
      const data: unknown = JSON.parse(text);
      const next = readLayout(data);
      this.layout.set(next);
      this.syncDividerInputs(next);
      this.layoutError.set('');
    } catch {
      this.layout.set(null);
      this.layoutError.set(invalidLayout);
    }
    this.schedulePreview();
  }

  private syncDividerInputs(layout: Layout): void {
    this.dividerInputs = {
      verticalDividers: layout.verticalDividers.join(', '),
      horizontalDividers: layout.horizontalDividers.join(', '),
    };
  }

  schedulePreview(): void {
    const body = this.buildRequest();
    this.quote.set(null);
    this.previewError.set('');
    this.previewBusy.set(body !== null);
    this.previews.next(body);
  }

  save(): void {
    const body = this.buildRequest();
    const name = this.draft.itemName.trim();
    if (!body || !name || !this.quote() || this.busy()) return;
    this.saveError.set('');
    this.busy.set(true);
    this.api.saveItem(this.projectId(), { ...body, itemName: name }, this.item()?.id)
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.busy.set(false))).subscribe({
        next: () => this.saved.emit(),
        error: error => this.saveError.set(apiError(error)),
      });
  }

  private buildRequest(): ItemInput | null {
    const layout = this.layout();
    const { quantity, widthCm, heightCm, itemProfitType, materials } = this.draft;
    const itemProfitValue = itemProfitType === 'none' ? 0 : this.draft.itemProfitValue;
    if (!layout || !quantity || !Number.isInteger(quantity) || quantity < 1 || quantity > 10000 ||
        !widthCm || widthCm < 0.01 || widthCm > 10000 || !heightCm || heightCm < 0.01 || heightCm > 10000 ||
        itemProfitValue === null || itemProfitValue < 0 || itemProfitValue > 1000000 ||
        materials.length === 0 || materials.some(m => !m.multiplier || m.multiplier < 0.0001 || m.multiplier > 10000)) {
      return null;
    }
    return { itemName: this.draft.itemName.trim() || 'معاينة', quantity, widthCm, heightCm, itemProfitType,
      itemProfitValue, layoutJson: layout, materials: materials.map(material => ({ ...material })) };
  }
}

function parseDividerInput(raw: string): number[] {
  if (!raw.trim()) return [];
  const points = raw.split(/[,،]/).map(point => point.trim());
  return readPositions(points.map(point => /^\d+(\.\d{1,2})?$/.test(point) ? Number(point) : null));
}

function readLayout(data: unknown): Layout {
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).some(key => key !== 'verticalDividers' && key !== 'horizontalDividers')) {
    throw new Error('Invalid divider layout');
  }
  const { verticalDividers = [], horizontalDividers = [] } = data as Partial<Layout>;
  return { verticalDividers: readPositions(verticalDividers), horizontalDividers: readPositions(horizontalDividers) };
}

function readPositions(points: unknown): number[] {
  if (!Array.isArray(points) || points.length > 20 || new Set(points).size !== points.length ||
      points.some(p => typeof p !== 'number' || p <= 0 || p >= 100 || Number(p.toFixed(2)) !== p)) {
    throw new Error('Invalid divider position');
  }
  return [...points].sort((a, b) => a - b);
}
