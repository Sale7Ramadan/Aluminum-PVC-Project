// الهدف: ربط عينات المحرّر بالسحب والالتقاط وتعديل القياسات من لوحة الخصائص.
// Purpose: Connect editor samples to dragging, snapping, and dimension editing from the inspector.

import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, linkedSignal, signal, viewChild } from '@angular/core';
import reference from '../../../../tests/fixtures/drawing-engine/v2-partial-divider.json';
import { validateDesign } from '../../drawing-engine/constraints/validate-design';
import { deriveLayout } from '../../drawing-engine/geometry/derive-layout';
import { deriveOpeningLayout } from '../../drawing-engine/geometry/derive-opening-layout';
import type { SwingPanel } from '../../drawing-engine/model/assemblies';
import type { DesignV2, LeafSection } from '../../drawing-engine/model/design-v2';
import { readLayout } from '../../drawing-engine/serialization/layout-codec';
import { changeDrawingDimension, changeDrawingDrag, createDrawingEditSession, displayedDrawing, displayedSnapGuide } from './drawing-edit-session';
import type { DrawingDragAction } from './drawing-edit-session';
import { DrawingProperties } from './drawing-properties';
import { sameDrawingSelection } from './drawing-selection';
import type { DrawingSelection } from './drawing-selection';
import type { DrawingDimensionEdit } from './drawing-dimension-edit';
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
            children: [{
              ...leaf('narrow'),
              assembly: { kind: 'fixed', id: 'narrow-glass', panel: { kind: 'fixed', id: 'narrow-panel' } },
            }, leaf('wide')],
          },
        ],
      },
    ],
  },
};

function swingLeaf(id: string, heightTicks: number, panel: SwingPanel): LeafSection {
  return {
    ...leaf(id),
    assembly: {
      kind: 'swing', id: id + '-assembly', axis: 'y',
      panels: [{ startTicks: 0, endTicks: heightTicks, panel }],
    },
  };
}

const swingHeight = 80_000_000;
const swingSample: DesignV2 = {
  schemaVersion: 2, unit: 'mm', kind: 'window',
  extent: { widthTicks: 230_000_000, heightTicks: 2 * swingHeight },
  alignmentGroups: [{ id: 'swing-alignment', axis: 'x', source: 'manual', dividerIds: ['swing-upper-divider', 'swing-lower-divider'] }],
  root: {
    id: 'swing-frame', kind: 'split', axis: 'y', dividers: [{ id: 'swing-horizontal', offsetTicks: swingHeight }],
    children: [
      {
        id: 'swing-upper', kind: 'split', axis: 'x', dividers: [{ id: 'swing-upper-divider', offsetTicks: 115_000_000 }],
        children: [
          swingLeaf('hinged-out', swingHeight, { id: 'hinged-out-panel', kind: 'hinged', hingeEdge: 'right', swing: 'outward' }),
          swingLeaf('tilt-in', swingHeight, { id: 'tilt-in-panel', kind: 'tilt', pivotEdge: 'bottom', swing: 'inward' }),
        ],
      },
      {
        id: 'swing-lower', kind: 'split', axis: 'x', dividers: [{ id: 'swing-lower-divider', offsetTicks: 115_000_000 }],
        children: [
          swingLeaf('tilt-out', swingHeight, { id: 'tilt-out-panel', kind: 'tilt', pivotEdge: 'top', swing: 'outward' }),
          swingLeaf('tilt-turn', swingHeight, {
            id: 'tilt-turn-panel', kind: 'tiltTurn', hingeEdge: 'left', tiltPivotEdge: 'bottom',
            turnSwing: 'inward', tiltSwing: 'outward',
          }),
        ],
      },
    ],
  },
};

const slideSample: DesignV2 = {
  schemaVersion: 2, unit: 'mm', kind: 'window',
  extent: { widthTicks: 200_000_000, heightTicks: 170_000_000 },
  alignmentGroups: [],
  root: {
    id: 'sliding-frame', kind: 'split', axis: 'y', dividers: [{ id: 'slides-divider', offsetTicks: 80_000_000 }],
    children: [
      {
        ...leaf('slide-horizontal'),
        assembly: {
          kind: 'sliding', id: 'slide-horizontal-assembly', axis: 'x', tracks: [{ id: 'slide-x-front' }],
          panels: [
            { startTicks: 0, endTicks: 110_000_000, panel: { kind: 'fixed', id: 'slide-x-fixed' } },
            { startTicks: 90_000_000, endTicks: 200_000_000,
              panel: { kind: 'sliding', id: 'slide-x-mobile', trackId: 'slide-x-front', direction: 'negative' } },
          ],
        },
      },
      {
        ...leaf('slide-vertical'),
        assembly: {
          kind: 'sliding', id: 'slide-vertical-assembly', axis: 'y', tracks: [{ id: 'slide-y-front' }, { id: 'slide-y-back' }],
          panels: [
            { startTicks: 0, endTicks: 53_000_000,
              panel: { kind: 'sliding', id: 'slide-y-mobile', trackId: 'slide-y-front', direction: 'both' } },
            { startTicks: 36_000_000, endTicks: 90_000_000,
              panel: { kind: 'fixed', id: 'slide-y-fixed', trackId: 'slide-y-back' } },
          ],
        },
      },
    ],
  },
};

function snapRow(id: string, dividerId: string, offsetTicks: number) {
  return {
    id, kind: 'split' as const, axis: 'x' as const,
    dividers: [{ id: dividerId, offsetTicks }],
    children: [leaf(id + '-left'), leaf(id + '-right')],
  };
}

const snapSample: DesignV2 = {
  schemaVersion: 2, unit: 'mm', kind: 'window',
  extent: { widthTicks: 180_000_000, heightTicks: 140_000_000 },
  root: {
    id: 'snap-frame', kind: 'split', axis: 'y',
    dividers: [{ id: 'snap-rows', offsetTicks: 70_000_000 }],
    children: [snapRow('snap-upper', 'snap-upper-cut', 80_000_000), snapRow('snap-lower', 'snap-lower-cut', 110_000_000)],
  },
  alignmentGroups: [],
};

function readSample(design: DesignV2, geometry = validateDesign(design)) {
  return { design, geometry, openings: deriveOpeningLayout(design.root, geometry) };
}

const samples = {
  window: {
    label: 'شباك بقاطع كامل وقاطع جزئي',
    read: () => {
      const layout = readLayout(JSON.stringify(reference.design));
      if (layout.schemaVersion !== 2) throw new Error('Expected a V2 drawing sample');
      return readSample(layout.design, layout.geometry);
    },
  },
  swing: { label: 'مفصلي وقلّاب وفتح وميل', read: () => readSample(swingSample) },
  sliding: { label: 'سحّاب أفقي وعمودي', read: () => readSample(slideSample) },
  door: { label: 'إطار باب غير مكوّن', read: () => readSample(door) },
  nested: { label: 'تقسيمات متداخلة ولوح ضيّق', read: () => readSample(nested) },
  snap: { label: 'محاذاة مؤقتة بين قاطعين', read: () => readSample(snapSample) },
};
type SampleId = keyof typeof samples;

@Component({
  imports: [DrawingSvg, DrawingProperties],
  host: { '(document:click)': 'clearOutside($event)', '(document:keydown.escape)': 'escape()' },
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
    <div class="drawing-feedback" role="status" [class.feedback-error]="feedback()?.kind === 'error'">
      {{ feedback()?.text ?? (snapGuide() ? 'التقاط محاذاة مؤقت.' : '') }}
    </div>
    @let sample = drawing();
    <workshop-drawing-svg class="with-properties" [geometry]="sample.geometry" [openings]="sample.openings"
      [selection]="selection()" [snapGuide]="snapGuide()" (selectionChange)="changeSelection($event)" (dragAction)="updateDrag($event)">
      <workshop-drawing-properties drawingProperties class="surface" [design]="sample.design" [geometry]="sample.geometry"
        [selection]="selection()" [editingBlocked]="editingBlocked()" [dimensionFeedback]="dimensionFeedback()"
        (selectionChange)="changeSelection($event)" (dimensionChange)="editDimension($event)"/>
    </workshop-drawing-svg>
  `,
  styles: `
    .sample-choice { display: grid; gap: .25rem; max-inline-size: 100%; }
    label { font-size: .85rem; font-weight: 700; }
    select { inline-size: 100%; }
    .drawing-feedback { block-size: 2.3rem; color: #24565d; font-size: .9rem; font-weight: 650; line-height: 1.3; }
    .drawing-feedback.feedback-error { color: #a12f25; }
  `,
})
export class DrawingPreview {
  protected readonly selected = signal<SampleId>('window');
  protected readonly sampleOptions = Object.entries(samples).map(([id, sample]) => ({ id, label: sample.label }));
  private readonly sample = computed(() => samples[this.selected()].read());
  private readonly session = linkedSignal(() => createDrawingEditSession(this.sample().design));
  private readonly shownDesign = computed(() => displayedDrawing(this.session()));
  protected readonly drawing = computed(() => {
    const design = this.shownDesign();
    const sample = this.sample();
    return design === sample.design ? sample : readSample(design, deriveLayout(design));
  });
  protected readonly feedback = computed(() => this.session().message);
  protected readonly snapGuide = computed(() => displayedSnapGuide(this.session()));
  protected readonly editingBlocked = computed(() => Boolean(this.session().drag));
  protected readonly dimensionFeedback = computed(() => this.session().dimensionFeedback);
  private readonly svg = viewChild(DrawingSvg);
  protected readonly selection = signal<DrawingSelection | null>(null);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected changeSelection(selection: DrawingSelection | null): void {
    if (sameDrawingSelection(this.selection(), selection)) return;
    this.selection.set(selection);
    this.session.update(session => session.dimensionFeedback ? { ...session, dimensionFeedback: undefined } : session);
  }

  protected editDimension(edit: DrawingDimensionEdit): void {
    if (sameDrawingSelection(this.selection(), edit.target)) {
      this.session.update(session => changeDrawingDimension(session, edit));
    }
  }

  protected updateDrag(action: DrawingDragAction): void {
    this.session.update(session => changeDrawingDrag(session, action));
  }

  protected escape(): void {
    if (!this.svg()?.cancelActiveDrag()) this.clearSelection();
  }

  private clearSelection(): void {
    this.changeSelection(null);
  }

  protected clearOutside(event: MouseEvent): void {
    if (!this.selection() || this.session().drag) return;
    const target = event.target;
    const inSelectionSurface = target instanceof Element && this.host.nativeElement.contains(target) &&
      target.closest('[data-drawing-surface], [data-drawing-picker], [data-drawing-edit]');
    if (!inSelectionSurface) this.clearSelection();
  }

  protected chooseSample(event: Event): void {
    const id = (event.target as HTMLSelectElement).value;
    if (Object.hasOwn(samples, id)) {
      this.svg()?.cancelActiveDrag();
      this.clearSelection();
      this.selected.set(id as SampleId);
    }
  }
}
