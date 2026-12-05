// الهدف: تعريف بطاقات القواطع وتجهيز نطاقها وطلب الإضافة من هندسة المحرّك.
// Purpose: Define divider cards and prepare their scope and insertion from engine geometry.

import type { Bounds, LayoutGeometry } from '../../drawing-engine/geometry/derive-layout';
import type { Axis, DesignV2, Id, Ticks } from '../../drawing-engine/model/design-v2';
import { reviewDrawingFullSpanAt } from './drawing-full-span';
import type { DrawingFullSpanCommit, DrawingFullSpanPlacement } from './drawing-full-span';
import { planDrawingSplit } from './drawing-split';
import type { DrawingSplitPreview } from './drawing-split';

export interface DrawingDividerPreset {
  readonly id: string;
  readonly name: string;
  readonly axis: Axis;
  readonly span: 'partial' | 'full';
}

export const DRAWING_DIVIDER_PRESETS: readonly DrawingDividerPreset[] = [
  { id: 'partial-vertical', name: 'قاطع عمودي جزئي', axis: 'x', span: 'partial' },
  { id: 'partial-horizontal', name: 'قاطع أفقي جزئي', axis: 'y', span: 'partial' },
  { id: 'full-vertical', name: 'قاطع عمودي كامل', axis: 'x', span: 'full' },
  { id: 'full-horizontal', name: 'قاطع أفقي كامل', axis: 'y', span: 'full' },
];

export interface DrawingDividerPoint {
  readonly xTicks: Ticks;
  readonly yTicks: Ticks;
  readonly sectionId: Id | null;
}

export interface DrawingDividerPlacement extends DrawingFullSpanPlacement {
  readonly span: DrawingDividerPreset['span'];
  readonly bounds: Bounds;
  readonly offsetTicks: Ticks;
}

type DividerPlacementReview =
  | { readonly kind: 'split'; readonly commit: DrawingSplitPreview }
  | { readonly kind: 'fullSpan'; readonly commit: DrawingFullSpanCommit }
  | { readonly kind: 'chooseAssembly' }
  | { readonly kind: 'message'; readonly message: { readonly kind: 'error' | 'notice'; readonly text: string } };

export function resolveDividerPlacement(
  geometry: LayoutGeometry, { axis, span }: DrawingDividerPreset, point: DrawingDividerPoint,
): DrawingDividerPlacement | null {
  if (!Number.isSafeInteger(point.xTicks) || !Number.isSafeInteger(point.yTicks)) return null;
  const scope = span === 'full' ? geometry.sections[0]
    : geometry.sections.find(section => section.kind === 'leaf' && section.id === point.sectionId);
  if (!scope) return null;
  const { bounds } = scope;
  const x = point.xTicks - bounds.leftTicks;
  const y = point.yTicks - bounds.topTicks;
  const offsetTicks = axis === 'x' ? x : y;
  const distance = axis === 'x' ? bounds.widthTicks : bounds.heightTicks;
  if (offsetTicks <= 0 || offsetTicks >= distance || x < 0 || x > bounds.widthTicks || y < 0 || y > bounds.heightTicks ||
      (span === 'full' && (x === 0 || x === bounds.widthTicks || y === 0 || y === bounds.heightTicks))) return null;
  return {
    axis, span, bounds, scopeId: scope.id,
    atTicks: axis === 'x' ? point.xTicks : point.yTicks,
    offsetTicks,
  };
}

export function reviewDividerPlacement(
  design: DesignV2, geometry: LayoutGeometry, placement: DrawingDividerPlacement,
): DividerPlacementReview {
  if (placement.span === 'partial') {
    const result = planDrawingSplit(design, placement.scopeId, placement.axis, placement);
    if (result.kind === 'ready') return { kind: 'split', commit: result };
    if (result.kind === 'chooseAssembly') return result;
    return { kind: 'message', message: { kind: 'error', text: result.message } };
  }
  const result = reviewDrawingFullSpanAt(design, geometry, placement);
  if (result.commit) return { kind: 'fullSpan', commit: result.commit };
  if (result.needsAssemblyChoice) return { kind: 'chooseAssembly' };
  return { kind: 'message', message: result.message ?? { kind: 'error', text: 'تعذّرت إضافة القاطع بهالموضع.' } };
}
