// الهدف: تجهيز معاينة النسخ والعكس من المحرّك وتوضيح أثر النسخ قبل الاعتماد.
// Purpose: Prepare engine-backed copy and mirror previews and describe copy impacts before applying.

import { deriveLayout, spanOn } from '../../drawing-engine/geometry/derive-layout';
import { moveDivider } from '../../drawing-engine/operations/move-divider';
import type { DesignErrorCode } from '../../drawing-engine/model/design-error';
import type { Axis, DesignV2, Id } from '../../drawing-engine/model/design-v2';
import { findSection, sectionElementIds } from '../../drawing-engine/model/section-tree';
import { snapshotKey } from '../../drawing-engine/model/snapshot';
import { copySection, copySectionIdCount } from '../../drawing-engine/operations/copy-section';
import { mirrorDesign } from '../../drawing-engine/operations/mirror-design';
import { drawingAssemblyName } from './drawing-assembly-edit';

export type DrawingTransformOperation = 'copy' | 'mirror';
export type DrawingTransformCommit = { readonly base: DesignV2; readonly design: DesignV2 } & (
  | { readonly operation: 'copy'; readonly copiedSectionId: Id }
  | { readonly operation: 'mirror' }
);

interface CopyImpact {
  readonly replacedAssembly: string | null;
  readonly detachedGroupIds: readonly Id[];
}

type TransformReview =
  | { readonly kind: 'ready'; readonly commit: DrawingTransformCommit; readonly impact?: CopyImpact }
  | { readonly kind: 'unchanged' | 'rejected'; readonly message: string };

export function reviewDrawingCopy(design: DesignV2, sourceId: Id, targetId: Id): TransformReview {
  const source = findSection(design.root, sourceId)?.section;
  const target = findSection(design.root, targetId)?.section;
  if (!source || target?.kind !== 'leaf' || sourceId === targetId) return rejectCopy('INVALID_COPY_TARGET');

  const newIds = copyIds(design, copySectionIdCount(design, source));
  const command = { sourceId, targetId, newIds };
  const plan = copySection(design, command);
  if (plan.kind === 'rejected') return rejectCopy(plan.error.code);
  if (plan.kind === 'applied') {
    return { kind: 'ready', commit: { operation: 'copy', base: design, design: plan.design, copiedSectionId: newIds[0] } };
  }

  // This only prepares the candidate. The editor applies it after the user accepts the impact.
  const preview = copySection(design, { ...command, planId: plan.planId });
  if (preview.kind !== 'applied') return rejectCopy(preview.kind === 'rejected' ? preview.error.code : 'STALE_CONFIRMATION');
  return {
    kind: 'ready', commit: { operation: 'copy', base: design, design: preview.design, copiedSectionId: newIds[0] },
    impact: {
      replacedAssembly: target.assembly ? drawingAssemblyName(target.assembly) : null,
      detachedGroupIds: plan.detachedGroupIds,
    },
  };
}

export function reviewDrawingMirror(design: DesignV2, axis: Axis): TransformReview {
  const preview = mirrorDesign(design, axis);
  if (preview.kind === 'rejected') return { kind: 'rejected', message: 'تعذّر عكس المخطّط بهالاتجاه.' };
  if (snapshotKey(preview.design) === snapshotKey(design)) {
    return { kind: 'unchanged', message: 'المخطّط بيطلع بالشكل نفسه بعد العكس بهالاتجاه.' };
  }
  return { kind: 'ready', commit: { operation: 'mirror', base: design, design: preview.design } };
}

function copyIds(design: DesignV2, count: number): Id[] {
  const used = new Set([...sectionElementIds(design.root), ...design.alignmentGroups.map(group => group.id)]);
  const ids: Id[] = [];
  for (let serial = 1; ids.length < count; serial++) {
    const id = 'section-copy-' + serial;
    if (!used.has(id)) ids.push(id);
  }
  return ids;
}

function rejectCopy(code: DesignErrorCode): TransformReview {
  const messages: Partial<Record<DesignErrorCode, string>> = {
    INVALID_COPY_TARGET: 'اختار قسم مصدر وخانة وجهة مختلفة.',
    CONSTRAINT_CONFLICT: 'قياسات خانة الوجهة بتتعارض مع قيود القسم المنسوخ. جرّب خانة تانية أو راجع القياسات المثبّتة.',
    INVALID_FIXED_SPAN: 'في قياس مثبّت ما بيتوافق مع خانة الوجهة. جرّب خانة تانية.',
    INVALID_ASSEMBLY: 'التجميعة ما بتناسب قياسات خانة الوجهة. جرّب خانة تانية.',
    LIMIT_EXCEEDED: 'النسخ بيتجاوز حدّ عدد الخانات أو مستويات التقسيم. جرّب تنسخ قسم أصغر.',
  };
  return { kind: 'rejected', message: messages[code] ?? 'تعذّر نسخ القسم لهالخانة. راجع المصدر والوجهة.' };
}

// Move outwards first so a valid equal split does not cross its neighbours mid-operation.
export function equalizeDivision(base: DesignV2, dividerId: Id): DesignV2 | undefined {
  const layout = deriveLayout(base);
  const bar = layout.dividers.find(item => item.id === dividerId);
  if (!bar) return;
  const section = findSection(base.root, bar.sectionId)?.section;
  const bounds = layout.sections.find(item => item.id === bar.sectionId)?.bounds;
  if (!bounds || section?.kind !== 'split') return;
  const origin = bar.axis === 'x' ? bounds.leftTicks : bounds.topTicks;
  const length = spanOn(bounds, bar.axis);
  const moves = section.dividers.map((item, i) => ({
    dividerId: item.id, previous: origin + item.offsetTicks,
    atTicks: origin + Math.round(length * (i + 1) / section.children.length),
  }));
  let design = base;
  for (const move of [...moves.filter(m => m.previous > m.atTicks), ...moves.filter(m => m.previous < m.atTicks).reverse()]) {
    const result = moveDivider(design, move);
    if (result.kind === 'rejected') return;
    if (result.kind === 'applied') design = result.design;
  }
  const actual = deriveLayout(design).dividers;
  if (moves.every(m => actual.some(d => d.id === m.dividerId && d.coordinateTicks === m.atTicks))) return design;
  return undefined;
}
