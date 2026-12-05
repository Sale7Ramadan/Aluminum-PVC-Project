// الهدف: تجهيز معاينة ربط القواطع وفك ارتباطها من نتائج المحرّك وقيود التصميم.
// Purpose: Prepare divider-link and unlink previews using the engine and its constraint results.

import { deriveLayout } from '../../drawing-engine/geometry/derive-layout';
import type { DividerGeometry, LayoutGeometry } from '../../drawing-engine/geometry/derive-layout';
import type { DesignError } from '../../drawing-engine/model/design-error';
import type { Axis, DesignV2, Id, Ticks } from '../../drawing-engine/model/design-v2';
import { sectionElementIds } from '../../drawing-engine/model/section-tree';
import { linkDividers, linksMultipleDividers } from '../../drawing-engine/operations/link-dividers';
import { unlinkDivider } from '../../drawing-engine/operations/unlink-divider';
import { drawingConstraintFeedback } from './drawing-constraint-feedback';

type AlignmentOperation = 'link' | 'unlink';

interface AlignmentDivider extends DividerGeometry {
  readonly label: string;
}

export interface DrawingAlignmentCommit {
  readonly operation: AlignmentOperation;
  readonly base: DesignV2;
  readonly design: DesignV2;
  readonly geometry: LayoutGeometry;
  readonly changes: readonly { readonly id: Id; readonly label: string; readonly before: Ticks; readonly after: Ticks }[];
}

type DrawingAlignmentReview =
  | { readonly kind: 'ready'; readonly commit: DrawingAlignmentCommit }
  | { readonly kind: 'pending' }
  | { readonly kind: 'unchanged' | 'rejected'; readonly message: string };

export function drawingDividerLabel(axis: Axis, index: number): string {
  return `القاطع ${axis === 'x' ? 'العمودي' : 'الأفقي'} ${index + 1}`;
}

export function drawingAlignmentOptions(design: DesignV2, geometry: LayoutGeometry, dividerId: Id) {
  const dividers: AlignmentDivider[] = geometry.dividers.map((divider, index) => ({
    ...divider, label: drawingDividerLabel(divider.axis, index),
  }));
  const anchor = dividers.find(divider => divider.id === dividerId);
  if (!anchor) return undefined;

  const linkedGroups = design.alignmentGroups.filter(linksMultipleDividers);
  const group = linkedGroups.find(group => group.dividerIds.includes(dividerId));
  const occupied = new Set(linkedGroups.flatMap(group => group.dividerIds));
  const candidates = group ? [] : dividers.filter(divider =>
    divider.id !== dividerId && divider.axis === anchor.axis && !occupied.has(divider.id),
  );
  return { anchor, group, candidates };
}

export function reviewDrawingLink(
  design: DesignV2, geometry: LayoutGeometry, anchorDividerId: Id, memberIds: readonly Id[],
): DrawingAlignmentReview {
  if (memberIds.length === 0) return { kind: 'pending' };
  const used = new Set([...sectionElementIds(design.root), ...design.alignmentGroups.map(group => group.id)]);
  let suffix = 1;
  while (used.has('alignment-' + suffix)) suffix++;
  const result = linkDividers(design, {
    groupId: 'alignment-' + suffix, anchorDividerId, dividerIds: [anchorDividerId, ...memberIds],
  });
  if (result.kind === 'rejected') return rejectedLink(design, geometry, anchorDividerId, result.error);

  const next = deriveLayout(result.design);
  const positions = new Map(next.dividers.map(divider => [divider.id, divider.coordinateTicks]));
  const changes = geometry.dividers.flatMap(({ id, axis, coordinateTicks }, index) => {
    const after = positions.get(id);
    return after === undefined || after === coordinateTicks ? []
      : [{ id, label: drawingDividerLabel(axis, index), before: coordinateTicks, after }];
  });
  return { kind: 'ready', commit: { operation: 'link', base: design, design: result.design, geometry: next, changes } };
}

export function reviewDrawingUnlink(design: DesignV2, geometry: LayoutGeometry, dividerId: Id): DrawingAlignmentReview {
  const result = unlinkDivider(design, { dividerId });
  if (result.kind === 'unchanged') return { kind: 'unchanged', message: 'القاطع مستقل حالياً.' };
  if (result.kind === 'rejected') return { kind: 'rejected', message: 'تعذّر فكّ الارتباط. حدّد القاطع من جديد.' };
  return {
    kind: 'ready',
    commit: { operation: 'unlink', base: design, design: result.design, geometry, changes: [] },
  };
}

function rejectedLink(design: DesignV2, geometry: LayoutGeometry, anchorId: Id, error: DesignError): DrawingAlignmentReview {
  if (error.code === 'INVALID_ALIGNMENT') {
    return { kind: 'rejected', message: 'اختار قواطع مستقلة من نفس اتجاه القاطع المرجعي.' };
  }
  if (error.code === 'LIMIT_EXCEEDED') {
    return { kind: 'rejected', message: 'وصل المخطّط للحد المسموح من مجموعات الربط.' };
  }
  const axis = geometry.dividers.find(divider => divider.id === anchorId)?.axis;
  return { kind: 'rejected', message: drawingConstraintFeedback(error, design, axis, 'position') };
}
