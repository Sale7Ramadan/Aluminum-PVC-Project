// الهدف: إدارة جلسة الرسم وأدواتها انطلاقاً من التصميم وهندسته الأولية.
// Purpose: Manage the drawing session and its tools from the supplied design and geometry.

import {
  afterNextRender, afterRenderEffect, ChangeDetectionStrategy, Component, computed, ElementRef, inject, Injector, input, linkedSignal, signal, viewChild,
} from '@angular/core';
import type { OnChanges, SimpleChanges } from '@angular/core';
import { reviewDrawingCopy, equalizeDivision } from './drawing-transform';
import { reviewDrawingAssembly } from './drawing-assembly-edit';
import { DrawingFinishes } from './drawing-finishes';
import { DrawingMaterials } from './drawing-materials';
import { DrawingCutStudy } from './drawing-cut-study';
import { DrawingSheet } from './drawing-sheet';
import { Icon } from '../icon';
import { Modal } from '../modal';
import { deriveLayout } from '../../drawing-engine/geometry/derive-layout';
import type { LayoutGeometry } from '../../drawing-engine/geometry/derive-layout';
import { deriveOpeningLayout } from '../../drawing-engine/geometry/derive-opening-layout';
import { currentDesign, recordDesign } from '../../drawing-engine/history/design-history';
import type { DesignV2, Id } from '../../drawing-engine/model/design-v2';
import { findSection } from '../../drawing-engine/model/section-tree';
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
import type { DrawingLibraryItem, LibraryDragPoint, LibraryDragAction } from './drawing-assembly-library';
import { resolveDividerPlacement, reviewDividerPlacement } from './drawing-divider-placement';
import type { DrawingDividerPlacement, DrawingDividerPoint, DrawingDividerPreset } from './drawing-divider-placement';
import { DrawingDividerRemovalControls } from './drawing-divider-removal-controls';
import type { DrawingRemovalCommit } from './drawing-divider-removal';
import type { DrawingFullSpanCommit, DrawingFullSpanPlacement } from './drawing-full-span';
import { DrawingFullSpanControls } from './drawing-full-span-controls';
import type { DrawingPartialDividerPlacement, DrawingSplitPreview } from './drawing-split';
import { DrawingSplitControls } from './drawing-split-controls';
import { DrawingSvg } from './drawing-svg';
import type { DrawingMeasurementTarget } from './drawing-svg-view-model';
import { DrawingTransformControls } from './drawing-transform-controls';
import type { DrawingTransformCommit, DrawingTransformOperation } from './drawing-transform';
import { DrawingTemplateControls } from './drawing-template-controls';
import type { DrawingTemplateCommit } from './drawing-template-edit';
import { centimetres } from './drawing-measure-input';

type DrawingTool = 'split' | 'fullSpan' | 'alignment' | 'removal' | 'assembly' | 'dimension' | DrawingTransformOperation;
type DrawingCatalogPanel = 'library' | 'templates';

@Component({
  selector: 'workshop-drawing-workspace',
  imports: [
    DrawingSvg, DrawingProperties, DrawingSplitControls, DrawingFullSpanControls,
    DrawingAlignmentControls, DrawingDividerRemovalControls, DrawingAssemblyControls, DrawingTransformControls,
    DrawingTemplateControls, DrawingAssemblyLibrary, DrawingFinishes, DrawingMaterials, DrawingCutStudy, DrawingSheet, Icon, Modal,
  ],
  host: {
    '(document:click)': 'clearOutside($event)',
    '(document:keydown.escape)': 'escape()',
    '(document:keydown)': 'handleKeydown($event)',
    '(window:scroll)': 'refreshLibraryPreview()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './drawing-workspace.html',
  styleUrl: './drawing-workspace.css',
})
export class DrawingWorkspace implements OnChanges {
  readonly initialLayout = input.required<{
    readonly design: DesignV2;
    readonly geometry: LayoutGeometry;
  }>();

  private readonly session = linkedSignal(() => createDrawingEditSession(this.initialLayout().design));
  readonly committedDesign = computed(() => currentDesign(this.session().history));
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
  protected readonly toolsOpen = signal(false);
  protected readonly simple = signal(true);
  protected readonly glassOpen = signal(false);

  protected setSimple(simple: boolean): void {
    if (this.libraryDrag() || this.activeTool() || this.editingBlocked()) return;
    this.menu.set(null);
    this.glassOpen.set(false);
    if (this.multiple()) this.toggleMultiple();
    this.pendingItem.set(null);
    this.propertiesOpen.set(false);
    if (simple) this.library()?.showParts();
    this.simple.set(simple);
  }

  protected measureSelected(): void {
    const target = this.selection();
    if (!target) return;
    this.openMeasurement({
      target, key: target.kind + '-' + target.id,
      fields: target.kind === 'divider' ? ['position'] : ['width','height'],
    });
  }

  protected readonly propertiesOpen = signal(false);
  private readonly svg = viewChild(DrawingSvg);
  private readonly library = viewChild<DrawingAssemblyLibrary>('mainLibrary');
  private readonly cuts = viewChild<DrawingAssemblyLibrary>('cuts');

  private cancelPlacementDrag(): void {
    this.cuts()?.cancelDrag();
    this.library()?.cancelDrag();
  }
  private readonly properties = viewChild(DrawingProperties);
  private readonly splitButton = viewChild<ElementRef<HTMLButtonElement>>('splitButton');
  private readonly fullSpanButton = viewChild<ElementRef<HTMLButtonElement>>('fullSpanButton');
  private readonly copyButton = viewChild<ElementRef<HTMLButtonElement>>('copyButton');
  private readonly mirrorButton = viewChild<ElementRef<HTMLButtonElement>>('mirrorButton');
  private readonly templatesButton = viewChild<ElementRef<HTMLButtonElement>>('templatesButton');
  private readonly libraryButton = viewChild<ElementRef<HTMLButtonElement>>('libraryButton');
  private readonly catalogBack = viewChild<ElementRef<HTMLButtonElement>>('catalogBack');
  protected readonly menu = signal<{ x: number; y: number } | null>(null);
  protected readonly copied = signal<Id | null>(null);
  protected readonly multiple = signal(false);
  protected readonly marked = signal<Id[]>([]);

  protected context(action: { target: DrawingSelection; x: number; y: number }): void {
    if (this.activeTool() || this.libraryDrag() || this.editingBlocked()) return;
    this.pendingItem.set(null);
    this.changeSelection(action.target);
    if (this.simple()) return;
    this.menu.set({ x: Math.max(0, Math.min(action.x, innerWidth - 195)), y: Math.max(0, Math.min(action.y, innerHeight - 265)) });
  }

  protected toggleMultiple(): void {
    this.multiple.update(enabled => !enabled);
    this.marked.set([]);
    this.pendingItem.set(null);
  }

  protected quick(action: 'copy' | 'paste' | 'delete' | 'equal'): void {
    this.menu.set(null);
    if (this.activeTool() || this.libraryDrag() || this.editingBlocked()) return;
    const selected = this.selection();
    const base = this.committedDesign();
    let design = base;
    const inform = (text: string) => this.session.update(session => ({ ...session, message: { kind: 'notice', text } }));
    if (action === 'copy') {
      if (selected?.kind !== 'section') return inform('حدّد خانة للنسخ.');
      this.copied.set(selected.id);
      return inform('اختار خانة أو عدة خانات للصق.');
    }
    if (action === 'equal') {
      if (selected?.kind !== 'divider') return;
      const result = equalizeDivision(base, selected.id);
      if (!result) return inform('تعذّر التوزيع. راجع القياسات المثبتة والارتباطات.');
      if (result === base) return inform('المسافات متساوية بالفعل.');
      design = result;
    } else if (action === 'delete' && selected?.kind === 'divider' && !this.multiple()) {
      return this.openRemoval(selected.id);
    } else {
      const ids = this.multiple() ? this.marked() : selected?.kind === 'section' ? [selected.id] : [];
      if (!ids.length) return inform('حدّد الخانات المطلوبة أولاً.');
      const source = this.copied();
      let replace = false;
      for (const id of ids) {
        if (action === 'paste') {
          if (!source || source === id) return inform('انسخ خانة واختار وجهة مختلفة.');
          const result = reviewDrawingCopy(design, source, id);
          if (result.kind !== 'ready') return inform(result.message);
          if (result.impact?.detachedGroupIds.length) return inform('استخدم نسخ قسم لمراجعة الارتباطات المتأثرة.');
          replace ||= !!result.impact?.replacedAssembly;
          design = result.commit.design;
        } else {
          const result = reviewDrawingAssembly(design, deriveLayout(design), id, { kind: 'empty' });
          if (result.kind === 'rejected') return inform(result.message);
          if (result.kind === 'ready') design = result.commit.design;
        }
      }
      if (design === base) return inform('لا توجد تجميعات لإزالتها.');
      if (replace && !window.confirm('استبدال التجميعات الموجودة في الخانات المحددة؟')) return;
      if (action === 'delete' && !window.confirm('إزالة تجميعات الخانات المحددة؟')) return;
      this.clearSelection();
    }
    this.session.set({ history: recordDesign(this.session().history, { kind: 'applied', design }) });
    this.multiple.set(false);
    this.marked.set([]);
    inform('تم التعديل. فيك تتراجع بخطوة واحدة.');
  }

  protected readonly selection = signal<DrawingSelection | null>(null);
  protected readonly activeTool = signal<DrawingTool | null>(null);
  protected readonly assemblyPresets = BUILT_IN_ASSEMBLY_PRESETS;
  protected readonly catalogPanel = signal<DrawingCatalogPanel | null>(window.innerWidth > 520 ? 'library' : null);
  protected readonly expanded = signal(false);
  protected readonly dividerTool = computed(() => {
    const item = this.pendingItem();
    return item?.kind === 'divider' ? item.preset : null;
  });
  protected readonly pendingItem = signal<DrawingLibraryItem | null>(null);
  protected readonly assemblyPreset = signal<DrawingAssemblyPreset | null>(null);
  protected readonly libraryDrag = signal<{ item: DrawingLibraryItem; point: LibraryDragPoint } | null>(null);
  protected readonly partialDivider = signal<DrawingPartialDividerPlacement | undefined>(undefined);
  protected readonly fullDivider = signal<DrawingFullSpanPlacement | undefined>(undefined);
  protected readonly dividerPreview = signal<DrawingDividerPlacement | null>(null);
  protected readonly format = centimetres;
  private readonly draggedPreset = computed(() => {
    const item = this.libraryDrag()?.item;
    return item?.kind === 'assembly' ? item.preset : undefined;
  });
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
    afterRenderEffect({ read: () => this.refreshLibraryPreview() });
  }

  ngOnChanges(changes: SimpleChanges): void {
    const initialLayout = changes['initialLayout'];
    if (!initialLayout || initialLayout.firstChange) return;

    this.copied.set(null);
    this.marked.set([]);
    this.menu.set(null);
    this.svg()?.cancelActiveDrag();
    this.cancelPlacementDrag();
    this.activeTool.set(null);
    this.pendingItem.set(null);
    this.assemblyPreset.set(null);
    this.partialDivider.set(undefined);
    this.fullDivider.set(undefined);
    this.measurementRequest.set(null);
    this.clearSelection();
  }

  protected changeSelection(selection: DrawingSelection | null): void {
    if (sameDrawingSelection(this.selection(), selection)) return;
    this.glassOpen.set(false);
    this.selection.set(selection);
    this.session.update(session => session.dimensionFeedback || session.spanLockFeedback
      ? { ...session, dimensionFeedback: undefined, spanLockFeedback: undefined } : session);
  }

  protected activateSelection(viewer: DrawingSvg): void {
    this.pendingItem.set(null);
    viewer.setPanMode(false);
  }

  protected changeMaterials(design: DesignV2): void {
    if (this.editingBlocked() || this.activeTool() || this.libraryDrag()) return;
    const history = recordDesign(this.session().history, { kind: 'applied', design });
    this.session.set({ history });
  }

  protected toggleTools(): void {
    if (this.catalogPanel()) {
      this.closeCatalog();
      return;
    }
    this.toolsOpen.update(open => !open);
  }

  protected openCatalog(panel: DrawingCatalogPanel): void {
    if (this.editingBlocked() || this.activeTool() || this.libraryDrag()) return;
    if (panel === 'library') this.svg()?.setPanMode(false);
    this.pendingItem.set(null);
    this.catalogPanel.set(panel);
    afterNextRender(() => this.catalogBack()?.nativeElement.focus({ preventScroll: true }), { injector: this.injector });
  }

  protected closeCatalog(): void {
    const panel = this.catalogPanel();
    if (!panel) return;
    this.cancelPlacementDrag();
    this.pendingItem.set(null);
    this.catalogPanel.set(null);
    afterNextRender(() => {
      const button = panel === 'library' ? this.libraryButton() : this.templatesButton();
      button?.nativeElement.focus({ preventScroll: true });
    }, { injector: this.injector });
  }

  protected chooseLibraryItem(item: DrawingLibraryItem): void {
    if (this.editingBlocked() || this.activeTool()) return;
    this.glassOpen.set(false);
    this.svg()?.setPanMode(false);
    this.pendingItem.update(current => current?.preset.id === item.preset.id ? null : item);
  }

  protected selectDrawingTarget(selection: DrawingSelection | null): void {
    if (this.multiple() && selection?.kind === 'section' && !this.pendingItem()) {
      const id = selection.id;
      this.marked.update(ids => ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id]);
      this.changeSelection(null);
      return;
    }
    this.changeSelection(selection);
    if (selection?.kind === 'section') this.placePendingItem();
  }

  protected placePendingItem(): void {
    const item = this.pendingItem();
    const target = this.splitTarget();
    if (!item || !target) return;
    if (item.kind === 'assembly') {
      this.openAssembly(target.id, item.preset);
      return;
    }
    const bounds = this.drawing().geometry.sections.find(section => section.id === target.id)?.bounds;
    if (bounds) this.placeDivider(item.preset, {
      sectionId: target.id,
      xTicks: bounds.leftTicks + Math.floor(bounds.widthTicks / 2),
      yTicks: bounds.topTicks + Math.floor(bounds.heightTicks / 2),
    });
  }

  protected placePickedDivider(point: DrawingDividerPoint | null): void {
    const item = this.pendingItem();
    if (item?.kind === 'divider') this.placeDivider(item.preset, point);
  }

  private placeDivider(preset: DrawingDividerPreset, point: DrawingDividerPoint | null): void {
    if (!point || this.editingBlocked() || this.activeTool()) return;
    const { design, geometry } = this.drawing();
    const placement = resolveDividerPlacement(geometry, preset, point);
    if (placement) this.library()?.remember(preset.id);
    if (!placement) {
      this.session.update(session => ({ ...session, message: {
        kind: 'error', text: preset.span === 'partial' ? 'حطّ القاطع داخل خانة.' : 'حطّ القاطع داخل حدود الإطار.',
      } }));
      return;
    }
    const result = reviewDividerPlacement(design, geometry, placement);
    if (result.kind === 'message') {
      this.session.update(session => ({ ...session, message: result.message }));
      return;
    }
    this.pendingItem.set(null);
    if (result.kind === 'split') this.confirmSplit(result.commit, true);
    else if (result.kind === 'fullSpan') this.confirmFullSpan(result.commit);
    else if (placement.span === 'partial') {
      this.changeSelection({ kind: 'section', id: placement.scopeId });
      this.partialDivider.set(placement);
      this.activateTool('split');
    } else {
      this.fullDivider.set(placement);
      this.activateTool('fullSpan');
    }
  }

  protected updateLibraryDrag(action: LibraryDragAction): void {
    if (action.kind === 'start') {
      if (this.editingBlocked() || this.activeTool()) return;
      this.pendingItem.set(null);
      this.svg()?.setPanMode(false);
      this.libraryDrag.set({ item: action.item, point: action.point });
      return;
    }
    const drag = this.libraryDrag();
    if (!drag) return;
    if (action.kind === 'move') {
      this.libraryDrag.set({ ...drag, point: action.point });
      return;
    }
    const target = action.kind === 'drop' && drag.item.kind === 'assembly' ? this.assemblyTargetAt(action.point) : null;
    this.libraryDrag.set(null);
    this.assemblyDropTarget.set(null);
    this.dividerPreview.set(null);
    if (target && drag.item.kind === 'assembly') this.openAssembly(target, drag.item.preset);
    if (action.kind === 'drop' && drag.item.kind === 'divider') {
      this.placeDivider(drag.item.preset, this.dividerPointAt(action.point));
    }
  }

  protected refreshLibraryPreview(): void {
    const drag = this.libraryDrag();
    if (drag?.item.kind === 'assembly') this.assemblyDropTarget.set(this.assemblyTargetAt(drag.point));
    if (drag?.item.kind === 'divider') {
      const point = this.dividerPointAt(drag.point);
      this.dividerPreview.set(point ? resolveDividerPlacement(this.drawing().geometry, drag.item.preset, point) : null);
    }
  }

  private dividerPointAt(point: LibraryDragPoint): DrawingDividerPoint | null {
    return this.svg()?.dividerPointAt(point, point.coarse) ?? null;
  }

  private assemblyTargetAt(point: LibraryDragPoint): Id | null {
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
    const item = this.pendingItem();
    if (item?.kind === 'assembly' && request.target.kind === 'section') {
      this.openAssembly(request.target.id, item.preset);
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
    if (action.kind === 'begin') this.pendingItem.set(null);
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

  private activateTool(tool: DrawingTool): void {
    this.pendingItem.set(null);
    this.glassOpen.set(false);
    this.activeTool.set(tool);
  }

  protected confirmSplit(preview: DrawingSplitPreview, selectDivider = Boolean(this.partialDivider())): void {
    const before = this.session();
    const after = applyDrawingSplit(before, preview);
    this.session.set(after);
    if (after.history !== before.history) {
      this.changeSelection(selectDivider
        ? { kind: 'divider', id: preview.dividerIds[0] }
        : { kind: 'section', id: preview.keepAssemblyIn ?? preview.panes[0].id });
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
    const preset = this.assemblyPreset();
    const previous = this.session().history;
    this.session.update(session => applyDrawingAssembly(session, preview));
    if (preset && previous !== this.session().history) this.library()?.remember(preset.id);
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
    if (this.catalogPanel() !== 'templates' || this.editingBlocked() || this.activeTool()) return;
    const before = this.session();
    const after = applyDrawingTemplate(before, preview);
    this.session.set(after);
    if (after.history !== before.history) {
      this.changeSelection({ kind: 'frame', id: preview.design.root.id });
    }
    this.closeCatalog();
  }

  protected closeTool(): void {
    const tool = this.activeTool();
    const measurement = this.measurementRequest();
    const libraryDivider = this.partialDivider() || this.fullDivider();
    this.activeTool.set(null);
    this.assemblyPreset.set(null);
    this.partialDivider.set(undefined);
    this.fullDivider.set(undefined);
    this.measurementRequest.set(null);
    afterNextRender(() => {
      if (this.catalogPanel() === 'library' && (libraryDivider || tool === 'assembly')) {
        this.catalogBack()?.nativeElement.focus({ preventScroll: true });
        return;
      }
      if (tool === 'alignment') this.properties()?.focusAlignmentAction();
      else if (tool === 'removal') this.properties()?.focusRemovalAction();
      else if (tool === 'assembly') this.properties()?.focusAssemblyAction();
      else if (tool === 'fullSpan') this.fullSpanButton()?.nativeElement.focus();
      else if (tool === 'split') this.splitButton()?.nativeElement.focus();
      else if (tool === 'copy') this.copyButton()?.nativeElement.focus();
      else if (tool === 'mirror') this.mirrorButton()?.nativeElement.focus();
      else if (tool === 'dimension' && measurement) this.svg()?.focusMeasurement(measurement.key);
    }, { injector: this.injector });
  }

  protected changeHistory(direction: DrawingHistoryDirection): void {
    const before = this.session();
    const after = changeDrawingHistory(before, direction);
    if (after === before) return;
    this.marked.set([]);
    this.glassOpen.set(false);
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
    if (this.libraryDrag()) {
      this.svg()?.navigateLibraryPlacement(event);
      return;
    }
    if (this.activeTool() || event.defaultPrevented || event.isComposing || event.altKey) return;
    const target = event.target;
    if (target instanceof Element && (target.closest('input, textarea, select') ||
      (target instanceof HTMLElement && target.isContentEditable))) return;

    const key = event.key.toLowerCase();
    if (event.key === 'Delete' && !event.ctrlKey && !event.metaKey && (this.selection() || this.marked().length)) {
      event.preventDefault();
      this.quick('delete');
      return;
    }
    if (event.ctrlKey === event.metaKey) return;
    if (event.code === 'KeyC' && this.selection()?.kind === 'section' && !window.getSelection()?.toString()) {
      event.preventDefault();
      this.quick('copy');
      return;
    }
    if (event.code === 'KeyV' && this.copied()) {
      event.preventDefault();
      this.quick('paste');
      return;
    }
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
    if (this.glassOpen()) { this.glassOpen.set(false); return; }
    if (this.menu()) { this.menu.set(null); return; }
    if (this.multiple()) { this.toggleMultiple(); return; }
    if (this.libraryDrag()) {
      this.cancelPlacementDrag();
      return;
    }
    if (this.activeTool() || this.svg()?.cancelActiveDrag()) return;
    if (this.pendingItem()) this.pendingItem.set(null);
    else if (this.catalogPanel()) this.closeCatalog();
    else this.clearSelection();
  }

  private clearSelection(): void {
    this.changeSelection(null);
  }

  protected clearOutside(event: MouseEvent): void {
    this.menu.set(null);
    if (this.activeTool() || !this.selection() || this.session().drag || this.libraryDrag()) return;
    const target = event.target;
    const inSelectionSurface = target instanceof Element && this.host.nativeElement.contains(target) &&
      target.closest('[data-drawing-surface], [data-drawing-picker], [data-drawing-edit]');
    if (!inSelectionSurface) this.clearSelection();
  }
}
