// الهدف: اختيار تكوين الخانة وعرض جهة الفتح وتأكيد الاستبدال أو الإزالة.
// Purpose: Choose a section assembly, preview its opening, and confirm replacement or removal.

import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';
import { Modal } from '../modal';
import type { Bounds, LayoutGeometry } from '../../drawing-engine/geometry/derive-layout';
import { deriveOpeningLayout } from '../../drawing-engine/geometry/derive-opening-layout';
import type { DesignV2, LeafSection } from '../../drawing-engine/model/design-v2';
import { drawingAssemblyName, editableDrawingAssembly, prepareDrawingAssemblyPreset, reviewDrawingAssembly } from './drawing-assembly-edit';
import type { DrawingAssemblyPreset } from './drawing-assembly-catalog';
import type { DrawingAssemblyCommit, DrawingAssemblyConfiguration, OpeningDirection, OpeningEdge } from './drawing-assembly-edit';
import { projectOpening } from './drawing-opening-view-model';
import { DrawingSlidingControls } from './drawing-sliding-controls';
import { startSlidingDraft } from './drawing-sliding-edit';
import { DrawingSwingControls } from './drawing-swing-controls';
import { previewSwingDraft, startSwingDraft } from './drawing-swing-edit';

type AssemblyKind = DrawingAssemblyConfiguration['kind'];
interface OpeningForm {
  readonly kind: AssemblyKind | '';
  readonly hingeEdge: OpeningEdge;
  readonly pivotEdge: OpeningEdge;
  readonly swing: OpeningDirection;
  readonly tiltSwing: OpeningDirection;
}

const openingTypes = [
  { kind: 'fixed', label: 'لوح ثابت' },
  { kind: 'sliding', label: 'تجميعة سحّابة' },
  { kind: 'hinged', label: 'ضلفة مفصلية' },
  { kind: 'swing', label: 'تجميعة مفصلية بعدّة عناصر' },
  { kind: 'tilt', label: 'ضلفة قلّابة' },
  { kind: 'tiltTurn', label: 'ضلفة فتح وميل' },
] as const;
const edges = [
  { value: 'left', label: 'يسار' }, { value: 'right', label: 'يمين' },
  { value: 'top', label: 'أعلى' }, { value: 'bottom', label: 'أسفل' },
] as const;
const directions = [{ value: 'inward', label: 'للداخل' }, { value: 'outward', label: 'للخارج' }] as const;
const actionLabels = { add: 'اعتمد التجميعة', update: 'اعتمد التعديل', replace: 'استبدل التجميعة', remove: 'أزل التجميعة' };

@Component({
  selector: 'workshop-drawing-assembly-controls',
  imports: [Modal, DrawingSlidingControls, DrawingSwingControls],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let values = form();
    @let distributed = values.kind === 'sliding' || values.kind === 'swing';
    <workshop-modal [title]="target().assembly ? 'تعديل التجميعة' : 'تكوين الخانة'"
      [wide]="distributed" (closed)="cancelled.emit()">
      <form class="form-stack" (submit)="apply($event)">
        @if (values.kind === 'fixed' && preset(); as source) {
          <strong>{{ source.name }}</strong>
        }
        @if (target().assembly) {
          <p class="current-assembly">التجميعة الحالية <strong>{{ currentName() }}</strong></p>
        }
        <label>نوع التجميعة
          <select #kind id="assembly-kind" class="select" autofocus (change)="chooseKind(kind.value)">
            <option value="" [selected]="values.kind === ''" disabled>اختار نوع التجميعة</option>
            @for (type of types; track type.kind) {
              <option [value]="type.kind" [selected]="values.kind === type.kind">{{ type.label }}</option>
            }
            @if (target().assembly) {
              <option value="empty" [selected]="values.kind === 'empty'">إزالة التجميعة</option>
            }
          </select>
        </label>
        @if (values.kind === 'hinged' || values.kind === 'tiltTurn') {
          <div class="form-grid">
            <label>جهة المفصل
              <select #hinge id="assembly-hinge" class="select" (change)="chooseEdge('hingeEdge', hinge.value)">
                @for (edge of edges; track edge.value) {
                  <option [value]="edge.value" [selected]="values.hingeEdge === edge.value">{{ edge.label }}</option>
                }
              </select>
            </label>
            <label>اتجاه الفتح
              <select #swing id="assembly-swing" class="select" (change)="chooseDirection('swing', swing.value)">
                @for (direction of directions; track direction.value) {
                  <option [value]="direction.value" [selected]="values.swing === direction.value">{{ direction.label }}</option>
                }
              </select>
            </label>
          </div>
        }
        @if (values.kind === 'tilt' || values.kind === 'tiltTurn') {
          <div class="form-grid">
            <label>حافة الميل
              <select #pivot id="assembly-pivot" class="select" (change)="chooseEdge('pivotEdge', pivot.value)">
                @for (edge of edges; track edge.value) {
                  <option [value]="edge.value" [selected]="values.pivotEdge === edge.value">{{ edge.label }}</option>
                }
              </select>
            </label>
            <label>اتجاه الميل
              <select #tilt id="assembly-tilt" class="select" (change)="chooseDirection('tiltSwing', tilt.value)">
                @for (direction of directions; track direction.value) {
                  <option [value]="direction.value" [selected]="values.tiltSwing === direction.value">{{ direction.label }}</option>
                }
              </select>
            </label>
          </div>
        }

        @let plan = review();
        @let swing = swingPreview();
        <div [class.distributed-layout]="distributed">
          @if (bounds(); as sectionBounds) {
            @if (values.kind === 'sliding') {
              <workshop-drawing-sliding-controls [bounds]="sectionBounds"
                [draft]="slidingDraft()" (draftChange)="slidingDraft.set($event)"/>
            } @else if (swing) {
              <workshop-drawing-swing-controls [bounds]="sectionBounds" [edges]="edges" [directions]="directions"
                [summary]="swing.summary" [draft]="swingDraft()" (draftChange)="swingDraft.set($event)"/>
            }
          }
          @if (thumbnail(); as drawing) {
          <figure class="assembly-preview">
            <figcaption>
              @if (swing) {
                معاينة التعديلات من الداخل
              } @else {
                {{ distributed && plan?.kind === 'rejected' ? 'الخانة الحالية من الداخل' : 'المعاينة من الداخل' }}
              }
              <span>
                @if (values.kind === 'sliding' && drawing.opening) {
                  عدد الألواح {{ drawing.opening.panels.length }}
                } @else if (values.kind === 'swing' && drawing.opening) {
                  عدد الألواح والدرف {{ drawing.opening.panels.length }}
                } @else {
                  {{ drawing.opening?.descriptions?.join('، ') ?? 'خانة غير مكوّنة' }}
                }
              </span>
            </figcaption>
            <svg dir="ltr" [attr.viewBox]="drawing.viewBox" aria-hidden="true">
              <rect class="frame" x="0" y="0" [attr.width]="drawing.width" [attr.height]="drawing.height"/>
              @for (pane of drawing.opening?.panels ?? []; track pane.id) {
                <g [attr.data-panel-kind]="pane.kind">
                  <rect class="glass" [attr.x]="pane.glass.x" [attr.y]="pane.glass.y"
                    [attr.width]="pane.glass.width" [attr.height]="pane.glass.height"/>
                  <rect class="sash" [attr.x]="pane.frame.x" [attr.y]="pane.frame.y"
                    [attr.width]="pane.frame.width" [attr.height]="pane.frame.height" [attr.stroke-width]="pane.profile"/>
                  @if (pane.reflection) { <path class="reflection" [attr.d]="pane.reflection"/> }
                  @for (mark of pane.marks; track mark.mode) {
                    <path class="mark" [class.tilt]="mark.mode === 'tilt'" [attr.d]="mark.path" [attr.data-opening-mode]="mark.mode"/>
                    @if (mark.badge; as badge) {
                      <g [attr.data-opening-side]="badge.direction"
                        [attr.transform]="'translate(' + badge.x + ' ' + badge.y + ') scale(' + badge.scale + ')'">
                        <circle class="badge" r="7"/>
                        @if (badge.direction === 'inward') { <circle class="badge-dot" r="2.5"/> }
                        @else { <path class="badge-cross" d="M -2.7 -2.7 L 2.7 2.7 M -2.7 2.7 L 2.7 -2.7"/> }
                      </g>
                    }
                  }
                </g>
              }
            </svg>
          </figure>
          }
        </div>
        <div class="assembly-actions" [class.distributed-actions]="distributed">
          @if (plan && plan.kind === 'rejected') {
            <p class="assembly-error" role="status">{{ plan.message }}</p>
          } @else if (preset() && plan?.kind === 'unchanged') {
            <p role="status">الخانة فيها هالتكوين بالإعدادات نفسها.</p>
          }
          @if (needsConfirmation()) {
            <label class="check-label assembly-warning">
              <input #confirm id="assembly-confirm" type="checkbox" class="checkbox checkbox-sm"
                [checked]="accepted()" (change)="accepted.set(confirm.checked)"/>
              <span>{{ commit()?.intent === 'remove' ? 'أوافق على إزالة محتوى الخانة الحالي' : 'أوافق على استبدال محتوى الخانة الحالي' }}</span>
            </label>
          }
          <div class="modal-action">
            <button type="button" class="btn" (click)="cancelled.emit()">إلغاء</button>
            <button type="submit" class="btn btn-primary" [disabled]="!readyToApply()">{{ submitLabel() }}</button>
          </div>
        </div>
      </form>
    </workshop-modal>
  `,
  styles: `
    .current-assembly {
      display: flex; justify-content: space-between; flex-wrap: wrap; gap: .25rem .75rem;
      padding: .55rem .75rem; color: #17374b; background: #edf5fa; border-inline-start: 3px solid #1e5878;
    }
    .form-grid { align-items: end; }
    .distributed-layout { display: grid; gap: .85rem; align-items: start; }
    .assembly-preview { margin: 0; border: 1px solid #d4e0eb; border-radius: .65rem; overflow: hidden; }
    figcaption { display: flex; justify-content: space-between; flex-wrap: wrap; gap: .25rem .75rem; padding: .55rem .75rem; font-weight: 750; }
    figcaption span { color: #24565d; font-size: .86rem; }
    .assembly-preview svg { display: block; inline-size: 100%; block-size: 10rem; padding: .65rem; background: #edf5fa; }
    .frame { fill: #f8fbfd; stroke: #3b596d; stroke-width: 3; }
    .glass { fill: #c2e6fa; }
    .sash { fill: none; stroke: #536c80; }
    .reflection { fill: none; stroke: #fff; stroke-width: 3; stroke-opacity: .75; }
    .mark, .badge-cross { fill: none; stroke: #24536b; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
    .mark.tilt { stroke-dasharray: 5 4; }
    .badge { fill: #f9fcff; stroke: #24536b; stroke-width: 1.25; }
    .badge-dot { fill: #24536b; }
    .assembly-warning, .assembly-error { padding: .55rem .75rem; border-radius: .45rem; font-size: .88rem; }
    .assembly-warning { color: #813d20; background: #fff3e3; }
    .assembly-error { color: #8e2d24; background: #fff1ee; }
    .assembly-actions { display: grid; gap: .6rem; }
    .distributed-actions {
      position: sticky; inset-block-end: 0; z-index: 1;
      padding-block: .55rem; background: var(--color-base-100); border-block-start: 1px solid #d4e0eb;
    }
    .modal-action { flex-wrap: wrap; margin-block-start: 0; }
    @media (min-width: 740px) {
      .distributed-layout { grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); }
      .distributed-layout .assembly-preview { position: sticky; inset-block-start: .25rem; }
      .distributed-layout svg { block-size: 16rem; }
    }
    @media (max-width: 480px) { .assembly-preview svg { block-size: 8rem; } }
  `,
})
export class DrawingAssemblyControls {
  readonly design = input.required<DesignV2>();
  readonly geometry = input.required<LayoutGeometry>();
  readonly target = input.required<LeafSection>();
  readonly preset = input<DrawingAssemblyPreset | null>(null);
  readonly confirmed = output<DrawingAssemblyCommit>();
  readonly cancelled = output<void>();

  protected readonly types = openingTypes;
  protected readonly edges = edges;
  protected readonly directions = directions;
  protected readonly currentName = computed(() => drawingAssemblyName(this.target().assembly));
  private readonly current = computed(() => editableDrawingAssembly(this.target().assembly));
  protected readonly bounds = computed(() => this.geometry().sections.find(item => item.id === this.target().id)?.bounds);
  private readonly initialConfiguration = computed(() => {
    const preset = this.preset();
    const bounds = this.bounds();
    if (!preset) return this.current();
    return bounds && prepareDrawingAssemblyPreset(preset.configuration, bounds.widthTicks);
  });
  protected readonly form = linkedSignal(() => initialForm(this.initialConfiguration()));
  protected readonly slidingDraft = linkedSignal(() => {
    const initial = this.initialConfiguration();
    return initial?.kind === 'sliding' ? initial.draft : startSlidingDraft(this.bounds()?.widthTicks ?? 1);
  });
  protected readonly swingDraft = linkedSignal(() => {
    const initial = this.initialConfiguration();
    return initial?.kind === 'swing' ? initial.draft : startSwingDraft(this.bounds()?.widthTicks ?? 1);
  });
  protected readonly swingPreview = computed(() => {
    const bounds = this.bounds();
    return this.form().kind === 'swing' && bounds
      ? previewSwingDraft(this.swingDraft(), bounds, this.target().id)
      : undefined;
  });

  protected readonly review = computed(() => {
    const form = this.form();
    if (this.preset() && !this.initialConfiguration() && form.kind === '') {
      return { kind: 'rejected', message: 'الخانة ضيّقة لتكوين درفتين. وسّع الخانة أو اختار تكويناً آخر.' } as const;
    }
    const initial = this.initialConfiguration();
    const configuration: DrawingAssemblyConfiguration | undefined = form.kind === 'fixed' && initial?.kind === 'fixed'
      ? initial : form.kind === 'sliding'
      ? { kind: 'sliding', draft: this.slidingDraft() }
      : form.kind === 'swing' ? { kind: 'swing', draft: this.swingDraft() } : configurationFrom(form);
    return configuration && reviewDrawingAssembly(
      this.design(), this.geometry(), this.target().id, configuration, this.preset() ? 'preset' : 'edit',
    );
  });
  protected readonly commit = computed(() => {
    const review = this.review();
    return review?.kind === 'ready' ? review.commit : undefined;
  });
  protected readonly accepted = linkedSignal(() => {
    this.commit();
    return false;
  });
  protected readonly needsConfirmation = computed(() => {
    const intent = this.commit()?.intent;
    return intent === 'remove' || intent === 'replace';
  });
  protected readonly readyToApply = computed(() => Boolean(this.commit()) && (!this.needsConfirmation() || this.accepted()));
  protected readonly submitLabel = computed(() => {
    const intent = this.commit()?.intent;
    return intent ? actionLabels[intent] : actionLabels.add;
  });

  protected readonly thumbnail = computed(() => {
    const geometry = this.geometry();
    const id = this.target().id;
    const bounds = this.bounds();
    if (!bounds) return undefined;
    const { leftTicks, topTicks, widthTicks, heightTicks } = bounds;
    const scale = 230 / Math.max(widthTicks, heightTicks);
    const width = widthTicks * scale;
    const height = heightTicks * scale;
    const opening = this.swingPreview()?.opening ??
      deriveOpeningLayout((this.commit()?.design ?? this.design()).root, geometry).find(item => item.sectionId === id);
    return {
      width, height, viewBox: `-6 -6 ${width + 12} ${height + 12}`,
      opening: opening && projectOpening(opening, project),
    };

    function project(pane: Bounds) {
      return {
        x: (pane.leftTicks - leftTicks) * scale,
        y: (pane.topTicks - topTicks) * scale,
        width: pane.widthTicks * scale, height: pane.heightTicks * scale,
      };
    }
  });

  protected chooseKind(value: string): void {
    const kind = value === 'empty' ? 'empty' : openingTypes.find(type => type.kind === value)?.kind;
    if (kind) this.form.update(form => ({ ...form, kind }));
  }

  protected chooseEdge(field: 'hingeEdge' | 'pivotEdge', value: string): void {
    const edge = edges.find(edge => edge.value === value);
    if (edge) this.form.update(form => ({ ...form, [field]: edge.value }));
  }

  protected chooseDirection(field: 'swing' | 'tiltSwing', value: string): void {
    const direction = directions.find(direction => direction.value === value);
    if (direction) this.form.update(form => ({ ...form, [field]: direction.value }));
  }

  protected apply(event: Event): void {
    event.preventDefault();
    const commit = this.commit();
    if (commit && this.readyToApply()) this.confirmed.emit(commit);
  }
}

function initialForm(current: DrawingAssemblyConfiguration | undefined): OpeningForm {
  const defaults = { kind: '', hingeEdge: 'left', pivotEdge: 'bottom', swing: 'inward', tiltSwing: 'inward' } as const;
  if (!current || current.kind === 'empty') return defaults;
  switch (current.kind) {
    case 'fixed':
    case 'swing':
    case 'sliding': return { ...defaults, kind: current.kind };
    case 'hinged': return { ...defaults, ...current };
    case 'tilt': return { ...defaults, kind: current.kind, pivotEdge: current.pivotEdge, tiltSwing: current.swing };
    case 'tiltTurn': return { kind: current.kind, hingeEdge: current.hingeEdge, pivotEdge: current.tiltPivotEdge,
      swing: current.turnSwing, tiltSwing: current.tiltSwing };
  }
}

function configurationFrom(form: OpeningForm): DrawingAssemblyConfiguration | undefined {
  const { kind, hingeEdge, pivotEdge, swing, tiltSwing } = form;
  switch (kind) {
    case 'fixed': return { kind };
    case 'empty': return { kind };
    case 'hinged': return { kind, hingeEdge, swing };
    case 'tilt': return { kind, pivotEdge, swing: tiltSwing };
    case 'tiltTurn': return { kind, hingeEdge, tiltPivotEdge: pivotEdge, turnSwing: swing, tiltSwing };
    case 'sliding':
    case 'swing':
    case '': return undefined;
  }
}
