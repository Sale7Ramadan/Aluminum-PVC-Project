// الهدف: إتاحة صفحة مستقلة لاختبار رسم المخططات الهندسية وقياساتها بعينات محلية.
// Purpose: Provide a standalone page to verify engineering drawings and dimensions with local samples.

import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import reference from '../../../../tests/fixtures/drawing-engine/v2-partial-divider.json';
import { validateDesign } from '../../drawing-engine/constraints/validate-design';
import type { DesignV2, LeafSection } from '../../drawing-engine/model/design-v2';
import { readLayout } from '../../drawing-engine/serialization/layout-codec';
import { DrawingSvg } from './drawing-svg';

const leaf = (id: string): LeafSection => ({ id, kind: 'leaf', assembly: null });

const door: DesignV2 = {
  schemaVersion: 2, unit: 'mm', kind: 'door',
  extent: { widthTicks: 90_000_000, heightTicks: 210_000_000 },
  root: leaf('door-frame'), alignmentGroups: [],
};

const nested: DesignV2 = {
  schemaVersion: 2, unit: 'mm', kind: 'window',
  extent: { widthTicks: 190_000_000, heightTicks: 150_000_000 },
  alignmentGroups: [],
  root: {
    id: 'nested-frame', kind: 'split', axis: 'x',
    dividers: [{ id: 'main-divider', offsetTicks: 76_500_000 }],
    children: [
      leaf('left'),
      {
        id: 'right', kind: 'split', axis: 'y',
        dividers: [{ id: 'right-divider', offsetTicks: 38_200_000 }],
        children: [
          leaf('right-top'),
          {
            id: 'right-bottom', kind: 'split', axis: 'x',
            dividers: [{ id: 'narrow-divider', offsetTicks: 4_100_000 }],
            children: [leaf('narrow'), leaf('wide')],
          },
        ],
      },
    ],
  },
};

const samples = {
  window: {
    label: 'شباك بقاطع كامل وقاطع جزئي',
    read: () => {
      const layout = readLayout(JSON.stringify(reference.design));
      if (layout.schemaVersion !== 2) throw new Error('Expected a V2 drawing sample');
      return layout.geometry;
    },
  },
  door: { label: 'إطار باب بدون قواطع', read: () => validateDesign(door) },
  nested: { label: 'شباك بتقسيمات متداخلة', read: () => validateDesign(nested) },
};
type SampleId = keyof typeof samples;

@Component({
  imports: [DrawingSvg],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="page-heading">
      <div>
        <h1>معاينة المخطط</h1>
        <p>المشاهدة من الداخل</p>
      </div>
      <div class="sample-choice">
        <label for="drawing-sample">التصميم التجريبي</label>
        <select id="drawing-sample" class="select" [value]="selected()" (change)="chooseSample($event)">
          @for (sample of sampleOptions; track sample.id) {
            <option [value]="sample.id">{{ sample.label }}</option>
          }
        </select>
      </div>
    </header>
    <section class="surface" aria-label="الرسم والقياسات">
      <workshop-drawing-svg [geometry]="geometry()"/>
    </section>
  `,
  styles: `
    .sample-choice { display: grid; gap: .25rem; max-inline-size: 100%; }
    label { font-size: .85rem; font-weight: 700; }
    select { inline-size: 100%; }
    .surface { overflow: hidden; }
  `,
})
export class DrawingPreview {
  protected readonly selected = signal<SampleId>('window');
  protected readonly sampleOptions = Object.entries(samples).map(([id, sample]) => ({ id, label: sample.label }));
  protected readonly geometry = computed(() => samples[this.selected()].read());

  protected chooseSample(event: Event): void {
    const id = (event.target as HTMLSelectElement).value;
    if (Object.hasOwn(samples, id)) this.selected.set(id as SampleId);
  }
}
