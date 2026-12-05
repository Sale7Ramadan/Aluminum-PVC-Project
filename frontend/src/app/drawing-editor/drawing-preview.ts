// الهدف: عرض عينات المحرّر وربط الرسم والخصائص والتقسيم والتاريخ بجلسة التحرير.
// Purpose: Display editor samples and connect drawing, property, split, and history controls to the edit session.

import {
  afterNextRender, ChangeDetectionStrategy, Component, computed, ElementRef, inject, Injector, linkedSignal, signal, viewChild,
} from '@angular/core';
import reference from '../../../../tests/fixtures/drawing-engine/v2-partial-divider.json';
import { Modal } from '../modal';
import { validateDesign } from '../../drawing-engine/constraints/validate-design';
import { deriveLayout } from '../../drawing-engine/geometry/derive-layout';
import { deriveOpeningLayout } from '../../drawing-engine/geometry/derive-opening-layout';
import type { SwingPanel } from '../../drawing-engine/model/assemblies';
import type { DesignV2, Id, LeafSection } from '../../drawing-engine/model/design-v2';
import { findSection } from '../../drawing-engine/model/section-tree';
import { readLayout } from '../../drawing-engine/serialization/layout-codec';
import {
  applyDrawingAlignment, applyDrawingAssembly, applyDrawingFullSpan, applyDrawingRemoval, applyDrawingSplit,
  applyDrawingTemplate, applyDrawingTransform,
  changeDrawingDimension, changeDrawingDimensions, changeDrawingDrag, changeDrawingHistory, changeDrawingSpanLock, createDrawingEditSession,
  displayedDrawing, displayedSnapGuide, drawingHistoryAvailability,
} from './drawing-edit-session';
import type { DrawingDragAction, DrawingHistoryDirection } from './drawing-edit-session';
import { DrawingProperties } from './drawing-properties';
import { sameDrawingSelection } from './drawing-selection';
import type { DrawingSelection } from './drawing-selection';
import type { DrawingDimensionEdit } from './drawing-dimension-edit';
import type { DrawingSpanLockEdit } from './drawing-span-lock';
import { DrawingAlignmentControls } from './drawing-alignment-controls';
import type { DrawingAlignmentCommit } from './drawing-alignment';
import { DrawingAssemblyControls } from './drawing-assembly-controls';
import type { DrawingAssemblyCommit } from './drawing-assembly-edit';
import { DrawingDividerRemovalControls } from './drawing-divider-removal-controls';
import type { DrawingRemovalCommit } from './drawing-divider-removal';
import type { DrawingFullSpanCommit } from './drawing-full-span';
import { DrawingFullSpanControls } from './drawing-full-span-controls';
import type { DrawingSplitPreview } from './drawing-split';
import { DrawingSplitControls } from './drawing-split-controls';
import { DrawingSvg } from './drawing-svg';
import type { DrawingMeasurementTarget } from './drawing-svg-view-model';
import { DrawingTransformControls } from './drawing-transform-controls';
import type { DrawingTransformCommit, DrawingTransformOperation } from './drawing-transform';
import { DrawingTemplateControls } from './drawing-template-controls';
import type { DrawingTemplateCommit } from './drawing-template-edit';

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
  imports: [
    DrawingSvg, DrawingProperties, DrawingSplitControls, DrawingFullSpanControls,
    DrawingAlignmentControls, DrawingDividerRemovalControls, DrawingAssemblyControls, DrawingTransformControls,
    DrawingTemplateControls, Modal,
  ],
  host: {
    '(document:click)': 'clearOutside($event)',
    '(document:keydown.escape)': 'escape()',
    '(document:keydown)': 'historyShortcut($event)',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="page-heading">
      <div>
        <h1>معاينة المخطط</h1>
        <p>المشاهدة من الداخل</p>
      </div>
      <div class="sample-choice">
        <label for="drawing-sample">عينة التجربة</label>
        <select id="drawing-sample" class="select" [value]="selected()" (change)="chooseSample($event)">
          @for (sample of sampleOptions; track sample.id) {
            <option [value]="sample.id">{{ sample.label }}</option>
          }
        </select>
      </div>
    </header>
    <div class="drawing-actions" role="group" aria-label="أدوات المخطّط" data-drawing-edit>
      <button #splitButton type="button" class="btn btn-sm btn-primary" [disabled]="!splitTarget() || editingBlocked()"
        (click)="openSplit()">تقسيم الخانة</button>
      <button #fullSpanButton type="button" class="btn btn-sm btn-outline" [disabled]="editingBlocked()"
        (click)="openFullSpan()">قاطع كامل المدى</button>
      <button type="button" class="btn btn-sm" [disabled]="!historyAvailability().undo"
        aria-keyshortcuts="Control+Z Meta+Z" (click)="changeHistory('undo')">تراجع</button>
      <button type="button" class="btn btn-sm" [disabled]="!historyAvailability().redo"
        aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y Meta+Y" (click)="changeHistory('redo')">إعادة</button>
      <button #copyButton type="button" class="btn btn-sm btn-outline" [disabled]="!canCopy() || editingBlocked()"
        [attr.title]="canCopy() ? null : 'قسّم المخطّط لخانتين حتى تقدر تنسخ بينهن'" (click)="openTransform('copy')">نسخ قسم</button>
      <button #mirrorButton type="button" class="btn btn-sm btn-outline" [disabled]="editingBlocked()"
        (click)="openTransform('mirror')">عكس المخطّط</button>
      <button #templatesButton type="button" class="btn btn-sm btn-outline" aria-haspopup="dialog" data-drawing-templates
        [disabled]="editingBlocked()" (click)="openTemplates()">قوالب البداية</button>
    </div>
    <div class="drawing-feedback" role="status" [class.feedback-error]="feedback()?.kind === 'error'">
      {{ feedback()?.text ?? (snapGuide() ? 'التقاط محاذاة مؤقت.' : '') }}
    </div>
    @let sample = drawing();
    @if (activeTool() === 'split') {
      @if (splitTarget(); as target) {
        <workshop-drawing-split-controls data-drawing-edit [design]="sample.design" [target]="target"
          (confirmed)="confirmSplit($event)" (cancelled)="closeTool()"/>
      }
    }
    @if (activeTool() === 'fullSpan') {
      <workshop-drawing-full-span-controls data-drawing-edit [design]="sample.design" [geometry]="sample.geometry"
        [initialScope]="splitTarget()?.id" (confirmed)="confirmFullSpan($event)" (cancelled)="closeTool()"/>
    }
    @if (activeTool() === 'alignment') {
      @if (selection(); as target) {
        <workshop-drawing-alignment-controls data-drawing-edit [design]="sample.design" [geometry]="sample.geometry"
          [dividerId]="target.id" (confirmed)="confirmAlignment($event)" (cancelled)="closeTool()"/>
      }
    }
    @if (activeTool() === 'removal') {
      @if (selection(); as target) {
        <workshop-drawing-divider-removal-controls data-drawing-edit [design]="sample.design" [geometry]="sample.geometry"
          [dividerId]="target.id" (confirmed)="confirmRemoval($event)" (cancelled)="closeTool()"/>
      }
    }
    @if (activeTool() === 'assembly') {
      @if (splitTarget(); as target) {
        <workshop-drawing-assembly-controls data-drawing-edit [design]="sample.design" [geometry]="sample.geometry"
          [target]="target" (confirmed)="confirmAssembly($event)" (cancelled)="closeTool()"/>
      }
    }
    @let tool = activeTool();
    @if (tool === 'copy' || tool === 'mirror') {
      <workshop-drawing-transform-controls data-drawing-edit [operation]="tool" [design]="sample.design"
        [geometry]="sample.geometry" [initialSource]="copySource()"
        (confirmed)="confirmTransform($event)" (cancelled)="closeTool()"/>
    }
    @if (tool === 'template') {
      <workshop-drawing-template-controls data-drawing-edit [design]="sample.design"
        (confirmed)="confirmTemplate($event)" (cancelled)="closeTool()"/>
    }
    @if (tool === 'dimension') {
      @if (measurementRequest(); as request) {
        <workshop-modal title="تعديل القياس من الرسم" data-drawing-edit (closed)="closeTool()">
          <workshop-drawing-properties #measurementEditor [design]="sample.design" [geometry]="sample.geometry" [selection]="selection()"
            [measurementFields]="request.fields" [editingBlocked]="editingBlocked()" [dimensionFeedback]="dimensionFeedback()"
            (selectionChange)="changeSelection($event)" (dimensionChange)="editDimension($event)"/>
          <div class="modal-action">
            <button class="btn" type="button" [disabled]="editingBlocked()" (click)="finishMeasurement(measurementEditor)">تم</button>
          </div>
        </workshop-modal>
      }
    }
    <workshop-drawing-svg class="with-properties" [geometry]="sample.geometry" [openings]="sample.openings"
      [selection]="selection()" [snapGuide]="snapGuide()" (selectionChange)="changeSelection($event)" (dragAction)="updateDrag($event)"
      (measurementRequested)="openMeasurement($event)">
      <workshop-drawing-properties drawingProperties class="surface" [design]="sample.design" [geometry]="sample.geometry"
        [selection]="selection()" [editingBlocked]="editingBlocked()" [dimensionFeedback]="dimensionFeedback()"
        [spanLockFeedback]="spanLockFeedback()" (spanLockChange)="editSpanLock($event)"
        (selectionChange)="changeSelection($event)" (dimensionChange)="editDimension($event)"
        (alignmentRequested)="openAlignment($event)" (removalRequested)="openRemoval($event)"
        (assemblyRequested)="openAssembly($event)"/>
    </workshop-drawing-svg>
  `,
  styles: `
    .sample-choice { display: grid; gap: .25rem; max-inline-size: 100%; }
    label { font-size: .85rem; font-weight: 700; }
    select { inline-size: 100%; }
    .drawing-actions { display: flex; flex-wrap: wrap; gap: .5rem; margin-block-end: .45rem; }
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
  protected readonly canCopy = computed(() => this.drawing().geometry.sectionCount > 1);
  protected readonly snapGuide = computed(() => displayedSnapGuide(this.session()));
  protected readonly editingBlocked = computed(() => Boolean(this.session().drag));
  protected readonly historyAvailability = computed(() => drawingHistoryAvailability(this.session()));
  protected readonly dimensionFeedback = computed(() => this.session().dimensionFeedback);
  protected readonly spanLockFeedback = computed(() => this.session().spanLockFeedback);
  private readonly svg = viewChild(DrawingSvg);
  private readonly properties = viewChild(DrawingProperties);
  private readonly splitButton = viewChild<ElementRef<HTMLButtonElement>>('splitButton');
  private readonly fullSpanButton = viewChild<ElementRef<HTMLButtonElement>>('fullSpanButton');
  private readonly copyButton = viewChild<ElementRef<HTMLButtonElement>>('copyButton');
  private readonly mirrorButton = viewChild<ElementRef<HTMLButtonElement>>('mirrorButton');
  private readonly templatesButton = viewChild<ElementRef<HTMLButtonElement>>('templatesButton');
  protected readonly selection = signal<DrawingSelection | null>(null);
  protected readonly activeTool = signal<
    'split' | 'fullSpan' | 'alignment' | 'removal' | 'assembly' | 'dimension' | 'template' | DrawingTransformOperation | null
  >(null);
  protected readonly measurementRequest = signal<DrawingMeasurementTarget | null>(null);
  protected readonly copySource = computed(() => {
    const target = this.selection();
    return target && target.kind !== 'divider' ? target.id : undefined;
  });
  protected readonly splitTarget = computed(() => {
    const selected = this.selection();
    if (selected?.kind !== 'section') return undefined;
    const section = findSection(this.shownDesign().root, selected.id)?.section;
    return section?.kind === 'leaf' ? section : undefined;
  });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected changeSelection(selection: DrawingSelection | null): void {
    if (sameDrawingSelection(this.selection(), selection)) return;
    this.selection.set(selection);
    this.session.update(session => session.dimensionFeedback || session.spanLockFeedback
      ? { ...session, dimensionFeedback: undefined, spanLockFeedback: undefined } : session);
  }

  protected editDimension(edit: DrawingDimensionEdit): void {
    if (sameDrawingSelection(this.selection(), edit.target)) {
      this.session.update(session => changeDrawingDimension(session, edit));
    }
  }

  protected openMeasurement(request: DrawingMeasurementTarget): void {
    if (this.editingBlocked() || this.activeTool()) return;
    this.changeSelection(request.target);
    this.session.update(session => session.dimensionFeedback ? { ...session, dimensionFeedback: undefined } : session);
    this.measurementRequest.set(request);
    this.activeTool.set('dimension');
  }

  protected finishMeasurement(editor: DrawingProperties): void {
    if (this.activeTool() !== 'dimension' || this.editingBlocked()) return;
    const edits = editor.pendingDimensionEdits();
    if (edits.length) {
      const result = changeDrawingDimensions(this.session(), edits);
      this.session.set(result);
      if (result.dimensionFeedback?.kind === 'rejected') {
        editor.focusDimensionField(result.dimensionFeedback.edit.field);
        return;
      }
    }
    this.closeTool();
  }

  protected editSpanLock(edit: DrawingSpanLockEdit): void {
    if (sameDrawingSelection(this.selection(), edit.target)) {
      this.session.update(session => changeDrawingSpanLock(session, edit));
    }
  }

  protected updateDrag(action: DrawingDragAction): void {
    this.session.update(session => changeDrawingDrag(session, action));
  }

  protected openSplit(): void {
    if (this.splitTarget() && !this.editingBlocked()) this.activeTool.set('split');
  }

  protected openFullSpan(): void {
    if (!this.editingBlocked()) this.activeTool.set('fullSpan');
  }

  protected openAlignment(dividerId: Id): void {
    if (!this.editingBlocked() && sameDrawingSelection(this.selection(), { kind: 'divider', id: dividerId })) {
      this.activeTool.set('alignment');
    }
  }

  protected openRemoval(dividerId: Id): void {
    if (!this.editingBlocked() && sameDrawingSelection(this.selection(), { kind: 'divider', id: dividerId })) {
      this.activeTool.set('removal');
    }
  }

  protected openAssembly(sectionId: Id): void {
    if (this.splitTarget()?.id === sectionId && !this.editingBlocked()) this.activeTool.set('assembly');
  }

  protected openTransform(operation: DrawingTransformOperation): void {
    if (!this.editingBlocked() && (operation === 'mirror' || this.canCopy())) this.activeTool.set(operation);
  }

  protected openTemplates(): void {
    if (!this.editingBlocked()) this.activeTool.set('template');
  }

  protected confirmSplit(preview: DrawingSplitPreview): void {
    const before = this.session();
    const after = applyDrawingSplit(before, preview);
    this.session.set(after);
    if (after.history !== before.history) {
      this.changeSelection({ kind: 'section', id: preview.keepAssemblyIn ?? preview.panes[0].id });
    }
    this.closeTool();
  }

  protected confirmFullSpan(preview: DrawingFullSpanCommit): void {
    const before = this.session();
    const after = applyDrawingFullSpan(before, preview);
    this.session.set(after);
    if (after.history !== before.history) this.changeSelection({ kind: 'divider', id: preview.dividerId });
    this.closeTool();
  }

  protected confirmAlignment(preview: DrawingAlignmentCommit): void {
    this.session.update(session => applyDrawingAlignment(session, preview));
    this.closeTool();
  }

  protected confirmRemoval(preview: DrawingRemovalCommit): void {
    const before = this.session();
    const after = applyDrawingRemoval(before, preview);
    this.session.set(after);
    if (after.history !== before.history) this.changeSelection({ kind: 'section', id: preview.selectionId });
    this.closeTool();
  }

  protected confirmAssembly(preview: DrawingAssemblyCommit): void {
    this.session.update(session => applyDrawingAssembly(session, preview));
    this.closeTool();
  }

  protected confirmTransform(preview: DrawingTransformCommit): void {
    const before = this.session();
    const after = applyDrawingTransform(before, preview);
    this.session.set(after);
    if (after.history !== before.history && preview.operation === 'copy') {
      this.changeSelection({ kind: 'section', id: preview.copiedSectionId });
    }
    this.closeTool();
  }

  protected confirmTemplate(preview: DrawingTemplateCommit): void {
    if (this.activeTool() !== 'template') return;
    const before = this.session();
    const after = applyDrawingTemplate(before, preview);
    this.session.set(after);
    if (after.history !== before.history) {
      this.changeSelection({ kind: 'frame', id: preview.design.root.id });
    }
    this.closeTool();
  }

  protected closeTool(): void {
    const tool = this.activeTool();
    const measurement = this.measurementRequest();
    this.activeTool.set(null);
    this.measurementRequest.set(null);
    afterNextRender(() => {
      if (tool === 'alignment') this.properties()?.focusAlignmentAction();
      else if (tool === 'removal') this.properties()?.focusRemovalAction();
      else if (tool === 'assembly') this.properties()?.focusAssemblyAction();
      else if (tool === 'fullSpan') this.fullSpanButton()?.nativeElement.focus();
      else if (tool === 'split') this.splitButton()?.nativeElement.focus();
      else if (tool === 'copy') this.copyButton()?.nativeElement.focus();
      else if (tool === 'mirror') this.mirrorButton()?.nativeElement.focus();
      else if (tool === 'template') this.templatesButton()?.nativeElement.focus();
      else if (tool === 'dimension' && measurement) this.svg()?.focusMeasurement(measurement.key);
    }, { injector: this.injector });
  }

  protected changeHistory(direction: DrawingHistoryDirection): void {
    const before = this.session();
    const after = changeDrawingHistory(before, direction);
    if (after === before) return;
    this.session.set(after);

    const selected = this.selection();
    if (!selected) return;
    const { design, geometry } = this.drawing();
    const exists = selected.kind === 'frame' ? design.root.id === selected.id
      : selected.kind === 'section' ? geometry.sections.some(section => section.id === selected.id)
      : geometry.dividers.some(divider => divider.id === selected.id);
    if (!exists) this.clearSelection();
  }

  protected historyShortcut(event: KeyboardEvent): void {
    if (this.activeTool() || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey === event.metaKey) return;
    const target = event.target;
    if (target instanceof Element && (target.closest('input, textarea, select') ||
      (target instanceof HTMLElement && target.isContentEditable))) return;

    const key = event.key.toLowerCase();
    const arabicKey = /[\u0600-\u06ff]/.test(key);
    const usesZ = key === 'z' || (arabicKey && event.code === 'KeyZ');
    const usesY = key === 'y' || (arabicKey && event.code === 'KeyY');
    if (!usesZ && !(usesY && !event.shiftKey)) return;

    const direction = usesZ && !event.shiftKey ? 'undo' : 'redo';
    if (!this.historyAvailability()[direction]) return;
    event.preventDefault();
    this.changeHistory(direction);
  }

  protected escape(): void {
    if (!this.activeTool() && !this.svg()?.cancelActiveDrag()) this.clearSelection();
  }

  private clearSelection(): void {
    this.changeSelection(null);
  }

  protected clearOutside(event: MouseEvent): void {
    if (this.activeTool() || !this.selection() || this.session().drag) return;
    const target = event.target;
    const inSelectionSurface = target instanceof Element && this.host.nativeElement.contains(target) &&
      target.closest('[data-drawing-surface], [data-drawing-picker], [data-drawing-edit]');
    if (!inSelectionSurface) this.clearSelection();
  }

  protected chooseSample(event: Event): void {
    const id = (event.target as HTMLSelectElement).value;
    if (Object.hasOwn(samples, id)) {
      this.svg()?.cancelActiveDrag();
      this.activeTool.set(null);
      this.measurementRequest.set(null);
      this.clearSelection();
      this.selected.set(id as SampleId);
    }
  }
}
