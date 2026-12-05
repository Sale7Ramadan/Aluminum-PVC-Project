// الهدف: إدارة جلسة الرسم وأدواتها انطلاقاً من التصميم وهندسته الأولية.
// Purpose: Manage the drawing session and its tools from the supplied design and geometry.

import {
  afterNextRender, afterRenderEffect, ChangeDetectionStrategy, Component, computed, ElementRef, inject, Injector, input, linkedSignal, signal, viewChild,
} from '@angular/core';
import type { OnChanges, SimpleChanges } from '@angular/core';
import { Modal } from '../modal';
import { deriveLayout } from '../../drawing-engine/geometry/derive-layout';
import type { LayoutGeometry } from '../../drawing-engine/geometry/derive-layout';
import { deriveOpeningLayout } from '../../drawing-engine/geometry/derive-opening-layout';
import { currentDesign } from '../../drawing-engine/history/design-history';
import type { DesignV2, Id } from '../../drawing-engine/model/design-v2';
import { findSection } from '../../drawing-engine/model/section-tree';
import { snapshotKey } from '../../drawing-engine/model/snapshot';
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
import { BUILT_IN_ASSEMBLY_PRESETS } from './drawing-assembly-catalog';
import type { DrawingAssemblyPreset } from './drawing-assembly-catalog';
import { DrawingAssemblyControls } from './drawing-assembly-controls';
import { prepareDrawingAssemblyPreset } from './drawing-assembly-edit';
import type { DrawingAssemblyCommit } from './drawing-assembly-edit';
import { DrawingAssemblyLibrary } from './drawing-assembly-library';
import type { AssemblyDragPoint, AssemblyLibraryDragAction } from './drawing-assembly-library';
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

type DrawingTool = 'split' | 'fullSpan' | 'alignment' | 'removal' | 'assembly' | 'dimension' | 'template' | DrawingTransformOperation;

@Component({
  selector: 'workshop-drawing-workspace',
  imports: [
    DrawingSvg, DrawingProperties, DrawingSplitControls, DrawingFullSpanControls,
    DrawingAlignmentControls, DrawingDividerRemovalControls, DrawingAssemblyControls, DrawingTransformControls,
    DrawingTemplateControls, DrawingAssemblyLibrary, Modal,
  ],
  host: {
    '(document:click)': 'clearOutside($event)',
    '(document:keydown.escape)': 'escape()',
    '(document:keydown)': 'handleKeydown($event)',
    '(window:scroll)': 'refreshAssemblyDropTarget()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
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
      <button type="button" class="btn btn-sm btn-outline" aria-controls="drawing-assembly-library"
        [attr.aria-expanded]="libraryOpen()" [disabled]="editingBlocked()" (click)="toggleLibrary()">مكتبة القطع</button>
    </div>
    <div class="drawing-feedback" role="status" [class.feedback-error]="!assemblyDrag() && feedback()?.kind === 'error'">
      @if (assemblyDrag(); as drag) {
        <span>أفلت داخل خانة مميّزة. استخدم + و− للتكبير والأسهم لإزاحة الرسم.</span>
        <span class="assembly-drag-label" aria-hidden="true" [style.left.px]="drag.point.clientX"
          [style.top.px]="drag.point.clientY">{{ drag.preset.name }}</span>
      } @else {
        {{ feedback()?.text ?? (snapGuide() ? 'التقاط محاذاة مؤقت.' : '') }}
      }
    </div>
    @let layout = drawing();
    @if (activeTool() === 'split') {
      @if (splitTarget(); as target) {
        <workshop-drawing-split-controls data-drawing-edit [design]="layout.design" [target]="target"
          (confirmed)="confirmSplit($event)" (cancelled)="closeTool()"/>
      }
    }
    @if (activeTool() === 'fullSpan') {
      <workshop-drawing-full-span-controls data-drawing-edit [design]="layout.design" [geometry]="layout.geometry"
        [initialScope]="splitTarget()?.id" (confirmed)="confirmFullSpan($event)" (cancelled)="closeTool()"/>
    }
    @if (activeTool() === 'alignment') {
      @if (selection(); as target) {
        <workshop-drawing-alignment-controls data-drawing-edit [design]="layout.design" [geometry]="layout.geometry"
          [dividerId]="target.id" (confirmed)="confirmAlignment($event)" (cancelled)="closeTool()"/>
      }
    }
    @if (activeTool() === 'removal') {
      @if (selection(); as target) {
        <workshop-drawing-divider-removal-controls data-drawing-edit [design]="layout.design" [geometry]="layout.geometry"
          [dividerId]="target.id" (confirmed)="confirmRemoval($event)" (cancelled)="closeTool()"/>
      }
    }
    @if (activeTool() === 'assembly') {
      @if (splitTarget(); as target) {
        <workshop-drawing-assembly-controls data-drawing-edit [design]="layout.design" [geometry]="layout.geometry"
          [target]="target" [preset]="assemblyPreset()" (confirmed)="confirmAssembly($event)" (cancelled)="closeTool()"/>
      }
    }
    @let tool = activeTool();
    @if (tool === 'copy' || tool === 'mirror') {
      <workshop-drawing-transform-controls data-drawing-edit [operation]="tool" [design]="layout.design"
        [geometry]="layout.geometry" [initialSource]="copySource()"
        (confirmed)="confirmTransform($event)" (cancelled)="closeTool()"/>
    }
    @if (tool === 'template') {
      <workshop-drawing-template-controls data-drawing-edit [design]="layout.design"
        (confirmed)="confirmTemplate($event)" (cancelled)="closeTool()"/>
    }
    @if (tool === 'dimension') {
      @if (measurementRequest(); as request) {
        <workshop-modal title="تعديل القياس من الرسم" data-drawing-edit (closed)="closeTool()">
          <workshop-drawing-properties #measurementEditor [design]="layout.design" [geometry]="layout.geometry" [selection]="selection()"
            [measurementFields]="request.fields" [editingBlocked]="editingBlocked()" [dimensionFeedback]="dimensionFeedback()"
            (selectionChange)="changeSelection($event)" (dimensionChange)="editDimension($event)"/>
          <div class="modal-action">
            <button class="btn" type="button" [disabled]="editingBlocked()" (click)="finishMeasurement(measurementEditor)">تم</button>
          </div>
        </workshop-modal>
      }
    }
    <div class="drawing-layout" [class.with-library]="libraryOpen()">
      <div id="drawing-assembly-library" [hidden]="!libraryOpen()" data-drawing-edit>
        @if (libraryOpen()) {
          <workshop-drawing-assembly-library [presets]="assemblyPresets" [selected]="pendingPreset()"
            [disabled]="editingBlocked()" [canPlaceInSelection]="!!splitTarget()"
            (chosen)="choosePreset($event)" (placeInSelection)="placePendingPreset()"
            (dragAction)="updateAssemblyDrag($event)"/>
        }
      </div>
      <workshop-drawing-svg class="with-properties" [geometry]="layout.geometry" [openings]="layout.openings"
        [selection]="selection()" [snapGuide]="snapGuide()" (selectionChange)="selectDrawingTarget($event)" (dragAction)="updateDrag($event)"
        [assemblyDropTargets]="assemblyDropTargets()" [assemblyDropTarget]="assemblyDropTarget()"
        (measurementRequested)="openMeasurement($event)">
        <workshop-drawing-properties drawingProperties class="surface" [design]="layout.design" [geometry]="layout.geometry"
          [selection]="selection()" [editingBlocked]="editingBlocked()" [dimensionFeedback]="dimensionFeedback()"
          [spanLockFeedback]="spanLockFeedback()" (spanLockChange)="editSpanLock($event)"
          (selectionChange)="selectDrawingTarget($event)" (dimensionChange)="editDimension($event)"
          (alignmentRequested)="openAlignment($event)" (removalRequested)="openRemoval($event)"
          (assemblyRequested)="openAssembly($event)"/>
      </workshop-drawing-svg>
    </div>
  `,
  styles: `
    :host { display: block; min-inline-size: 0; }
    .drawing-actions { display: flex; flex-wrap: wrap; gap: .5rem; margin-block-end: .45rem; }
    .drawing-feedback { block-size: 2.3rem; color: #24565d; font-size: .9rem; font-weight: 650; line-height: 1.3; }
    .drawing-feedback.feedback-error { color: #a12f25; }
    .assembly-drag-label {
      position: fixed; z-index: 3; pointer-events: none; transform: translate(-50%, 1rem);
      border-radius: .35rem; padding: .28rem .6rem; color: white; background: #174960;
    }
    .drawing-layout.with-library { display: grid; align-items: start; gap: .75rem; }
    @media (min-width: 90rem) {
      .drawing-layout.with-library { grid-template-columns: 13rem minmax(0, 1fr); }
    }
  `,
})
export class DrawingWorkspace implements OnChanges {
  readonly initialLayout = input.required<{
    readonly design: DesignV2;
    readonly geometry: LayoutGeometry;
  }>();

  private readonly session = linkedSignal(() => createDrawingEditSession(this.initialLayout().design));
  private readonly initialKey = computed(() => snapshotKey(this.initialLayout().design));
  readonly hasChanges = computed(() => {
    const design = currentDesign(this.session().history);
    return design !== this.initialLayout().design && snapshotKey(design) !== this.initialKey();
  });
  private readonly shownDesign = computed(() => displayedDrawing(this.session()));
  protected readonly drawing = computed(() => {
    const design = this.shownDesign();
    const initial = this.initialLayout();
    const geometry = design === initial.design ? initial.geometry : deriveLayout(design);
    return { design, geometry, openings: deriveOpeningLayout(design.root, geometry) };
  });
  protected readonly feedback = computed(() => this.session().message);
  protected readonly canCopy = computed(() => this.drawing().geometry.sectionCount > 1);
  protected readonly snapGuide = computed(() => displayedSnapGuide(this.session()));
  protected readonly editingBlocked = computed(() => Boolean(this.session().drag));
  protected readonly historyAvailability = computed(() => drawingHistoryAvailability(this.session()));
  protected readonly dimensionFeedback = computed(() => this.session().dimensionFeedback);
  protected readonly spanLockFeedback = computed(() => this.session().spanLockFeedback);
  private readonly svg = viewChild(DrawingSvg);
  private readonly library = viewChild(DrawingAssemblyLibrary);
  private readonly properties = viewChild(DrawingProperties);
  private readonly splitButton = viewChild<ElementRef<HTMLButtonElement>>('splitButton');
  private readonly fullSpanButton = viewChild<ElementRef<HTMLButtonElement>>('fullSpanButton');
  private readonly copyButton = viewChild<ElementRef<HTMLButtonElement>>('copyButton');
  private readonly mirrorButton = viewChild<ElementRef<HTMLButtonElement>>('mirrorButton');
  private readonly templatesButton = viewChild<ElementRef<HTMLButtonElement>>('templatesButton');
  protected readonly selection = signal<DrawingSelection | null>(null);
  protected readonly activeTool = signal<DrawingTool | null>(null);
  protected readonly assemblyPresets = BUILT_IN_ASSEMBLY_PRESETS;
  protected readonly libraryOpen = signal(false);
  protected readonly pendingPreset = signal<DrawingAssemblyPreset | null>(null);
  protected readonly assemblyPreset = signal<DrawingAssemblyPreset | null>(null);
  protected readonly assemblyDrag = signal<{ preset: DrawingAssemblyPreset; point: AssemblyDragPoint } | null>(null);
  private readonly draggedPreset = computed(() => this.assemblyDrag()?.preset);
  protected readonly assemblyDropTargets = computed(() => {
    const preset = this.draggedPreset();
    if (!preset) return null;
    return new Set(this.drawing().geometry.sections
      .filter(section => section.kind === 'leaf' && prepareDrawingAssemblyPreset(preset.configuration, section.bounds.widthTicks))
      .map(section => section.id));
  });
  protected readonly assemblyDropTarget = signal<Id | null>(null);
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

  constructor() {
    afterRenderEffect({ read: () => this.refreshAssemblyDropTarget() });
  }

  ngOnChanges(changes: SimpleChanges): void {
    const initialLayout = changes['initialLayout'];
    if (!initialLayout || initialLayout.firstChange) return;

    this.svg()?.cancelActiveDrag();
    this.library()?.cancelDrag();
    this.activeTool.set(null);
    this.pendingPreset.set(null);
    this.assemblyPreset.set(null);
    this.measurementRequest.set(null);
    this.clearSelection();
  }

  protected changeSelection(selection: DrawingSelection | null): void {
    if (sameDrawingSelection(this.selection(), selection)) return;
    this.selection.set(selection);
    this.session.update(session => session.dimensionFeedback || session.spanLockFeedback
      ? { ...session, dimensionFeedback: undefined, spanLockFeedback: undefined } : session);
  }

  protected toggleLibrary(): void {
    this.libraryOpen.update(open => !open);
    if (!this.libraryOpen()) {
      this.library()?.cancelDrag();
      this.pendingPreset.set(null);
    }
  }

  protected choosePreset(preset: DrawingAssemblyPreset): void {
    if (this.editingBlocked() || this.activeTool()) return;
    this.pendingPreset.update(current => current?.id === preset.id ? null : preset);
  }

  protected selectDrawingTarget(selection: DrawingSelection | null): void {
    this.changeSelection(selection);
    if (selection?.kind === 'section') this.placePendingPreset();
  }

  protected placePendingPreset(): void {
    const preset = this.pendingPreset();
    const target = this.splitTarget();
    if (preset && target) this.openAssembly(target.id, preset);
  }

  protected updateAssemblyDrag(action: AssemblyLibraryDragAction): void {
    if (action.kind === 'start') {
      if (this.editingBlocked() || this.activeTool()) return;
      this.pendingPreset.set(null);
      this.assemblyDrag.set({ preset: action.preset, point: action.point });
      return;
    }
    const drag = this.assemblyDrag();
    if (!drag) return;
    if (action.kind === 'move') {
      this.assemblyDrag.set({ ...drag, point: action.point });
      return;
    }
    const target = action.kind === 'drop' ? this.assemblyTargetAt(action.point) : null;
    this.assemblyDrag.set(null);
    this.assemblyDropTarget.set(null);
    if (target) this.openAssembly(target, drag.preset);
  }

  protected refreshAssemblyDropTarget(): void {
    const drag = this.assemblyDrag();
    if (drag) this.assemblyDropTarget.set(this.assemblyTargetAt(drag.point));
  }

  private assemblyTargetAt(point: AssemblyDragPoint): Id | null {
    const target = this.svg()?.assemblyTargetAt(point, point.coarse);
    return target && this.assemblyDropTargets()?.has(target) ? target : null;
  }

  protected editDimension(edit: DrawingDimensionEdit): void {
    if (sameDrawingSelection(this.selection(), edit.target)) {
      this.session.update(session => changeDrawingDimension(session, edit));
    }
  }

  protected openMeasurement(request: DrawingMeasurementTarget): void {
    if (this.editingBlocked() || this.activeTool()) return;
    const preset = this.pendingPreset();
    if (preset && request.target.kind === 'section') {
      this.openAssembly(request.target.id, preset);
      return;
    }
    this.changeSelection(request.target);
    this.session.update(session => session.dimensionFeedback ? { ...session, dimensionFeedback: undefined } : session);
    this.measurementRequest.set(request);
    this.activateTool('dimension');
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
    if (action.kind === 'begin') this.pendingPreset.set(null);
    this.session.update(session => changeDrawingDrag(session, action));
  }

  protected openSplit(): void {
    if (this.splitTarget() && !this.editingBlocked()) this.activateTool('split');
  }

  protected openFullSpan(): void {
    if (!this.editingBlocked()) this.activateTool('fullSpan');
  }

  protected openAlignment(dividerId: Id): void {
    if (!this.editingBlocked() && sameDrawingSelection(this.selection(), { kind: 'divider', id: dividerId })) {
      this.activateTool('alignment');
    }
  }

  protected openRemoval(dividerId: Id): void {
    if (!this.editingBlocked() && sameDrawingSelection(this.selection(), { kind: 'divider', id: dividerId })) {
      this.activateTool('removal');
    }
  }

  protected openAssembly(sectionId: Id, preset: DrawingAssemblyPreset | null = null): void {
    if (this.editingBlocked() || this.activeTool()) return;
    if (!preset && this.splitTarget()?.id !== sectionId) return;
    const section = findSection(this.shownDesign().root, sectionId)?.section;
    if (section?.kind !== 'leaf') return;
    this.changeSelection({ kind: 'section', id: sectionId });
    this.assemblyPreset.set(preset);
    this.activateTool('assembly');
  }

  protected openTransform(operation: DrawingTransformOperation): void {
    if (!this.editingBlocked() && (operation === 'mirror' || this.canCopy())) this.activateTool(operation);
  }

  protected openTemplates(): void {
    if (!this.editingBlocked()) this.activateTool('template');
  }

  private activateTool(tool: DrawingTool): void {
    this.pendingPreset.set(null);
    this.activeTool.set(tool);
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
    this.assemblyPreset.set(null);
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

  protected handleKeydown(event: KeyboardEvent): void {
    if (this.assemblyDrag()) {
      this.svg()?.navigateAssemblyPlacement(event);
      return;
    }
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
    if (this.assemblyDrag()) {
      this.library()?.cancelDrag();
      return;
    }
    if (this.activeTool() || this.svg()?.cancelActiveDrag()) return;
    if (this.pendingPreset()) this.pendingPreset.set(null);
    else this.clearSelection();
  }

  private clearSelection(): void {
    this.changeSelection(null);
  }

  protected clearOutside(event: MouseEvent): void {
    if (this.activeTool() || !this.selection() || this.session().drag || this.assemblyDrag()) return;
    const target = event.target;
    const inSelectionSurface = target instanceof Element && this.host.nativeElement.contains(target) &&
      target.closest('[data-drawing-surface], [data-drawing-picker], [data-drawing-edit]');
    if (!inSelectionSurface) this.clearSelection();
  }
}
