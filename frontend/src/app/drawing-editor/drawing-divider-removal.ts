// الهدف: تجهيز معاينة إزالة القاطع والدمج وتحديد أثرهما من نتيجة المحرّك.
// Purpose: Prepare a divider-removal preview and describe changes from the engine result.

import { deriveLayout } from '../../drawing-engine/geometry/derive-layout';
import type { Bounds, DividerGeometry, LayoutGeometry } from '../../drawing-engine/geometry/derive-layout';
import type { DesignError } from '../../drawing-engine/model/design-error';
import type { DesignV2, Id, Section } from '../../drawing-engine/model/design-v2';
import { findSection, sectionsIn } from '../../drawing-engine/model/section-tree';
import { removeDivider } from '../../drawing-engine/operations/remove-divider';
import { drawingDividerLabel } from './drawing-alignment';
import { drawingFullSpanScopes } from './drawing-full-span';
import { centimetres } from './drawing-measure-input';

interface RemovalSide {
  readonly section: Section;
  readonly bounds: Bounds;
  readonly label: string;
  readonly contents: string;
}

interface DrawingRemovalTarget {
  readonly label: string;
  readonly divider: DividerGeometry;
  readonly parentId: Id;
  readonly sides: readonly [RemovalSide, RemovalSide];
}

export interface DrawingRemovalCommit {
  readonly base: DesignV2;
  readonly design: DesignV2;
  readonly geometry: LayoutGeometry;
  readonly bounds: Bounds;
  readonly selectionId: Id;
  readonly removedDividers: readonly { readonly id: Id; readonly label: string }[];
  readonly removedAssemblies: readonly { readonly id: Id; readonly label: string }[];
  readonly affectedGroups: readonly { readonly id: Id; readonly label: string; readonly before: number; readonly remaining: number }[];
  readonly removedLocks: number;
}

type DrawingRemovalReview =
  | { readonly kind: 'ready'; readonly commit: DrawingRemovalCommit }
  | { readonly kind: 'chooseSide' }
  | { readonly kind: 'rejected'; readonly message: string };

export function drawingRemovalTarget(design: DesignV2, geometry: LayoutGeometry, id: Id): DrawingRemovalTarget | undefined {
  const dividerIndex = geometry.dividers.findIndex(divider => divider.id === id);
  const divider = geometry.dividers[dividerIndex];
  if (!divider) return undefined;
  const parent = findSection(design.root, divider.sectionId)?.section;
  if (parent?.kind !== 'split') return undefined;
  const index = parent.dividers.findIndex(divider => divider.id === id);
  const first = parent.children[index];
  const second = parent.children[index + 1];
  if (!first || !second) return undefined;
  const vertical = divider.axis === 'x';
  return {
    label: drawingDividerLabel(divider.axis, dividerIndex), divider, parentId: parent.id,
    sides: [describe(first, vertical ? 'الجهة اليسرى' : 'الجهة العلوية'), describe(second, vertical ? 'الجهة اليمنى' : 'الجهة السفلية')],
  };

  function describe(section: Section, label: string): RemovalSide {
    const bounds = geometry.sections.find(item => item.id === section.id)!.bounds;
    const leaves = [...sectionsIn(section)].filter(item => item.kind === 'leaf');
    const assemblies = leaves.filter(item => item.assembly).length;
    const locks = [...sectionsIn(section)].some(item => item.fixedSpan?.x !== undefined || item.fixedSpan?.y !== undefined);
    const contents = section.kind === 'split' ? [`عدد الخانات ${leaves.length}`, `عدد التجميعات ${assemblies}`]
      : [section.assembly ? assemblyLabels[section.assembly.kind] : 'خانة فارغة'];
    if (locks) contents.push('فيها قياس مثبّت');
    return { section, bounds, label, contents: contents.join('، ') };
  }
}

const assemblyLabels = { fixed: 'لوح ثابت', swing: 'تجميعة فتح', sliding: 'تجميعة سحّابة' };

export function reviewDrawingRemoval(
  design: DesignV2, geometry: LayoutGeometry, target: DrawingRemovalTarget, keepSectionId?: Id,
): DrawingRemovalReview {
  const dividerId = target.divider.id;
  const command = keepSectionId === undefined ? { dividerId } : { dividerId, keepSectionId };
  let result = removeDivider(design, command);
  if (result.kind === 'confirmationRequired') {
    if (keepSectionId === undefined) return { kind: 'chooseSide' };
    // Resolve the exact engine plan for preview. The editor records it only after confirmation.
    result = removeDivider(design, { ...command, planId: result.planId });
  }
  if (result.kind === 'rejected') {
    return { kind: 'rejected', message: removalError(design, geometry, target, result.error) };
  }
  if (result.kind !== 'applied') return { kind: 'rejected', message: 'تعذّر تجهيز الدمج. حدّد القاطع من جديد.' };

  const next = result.design;
  const nextGeometry = deriveLayout(next);
  const [first, second] = target.sides;
  const keptId = keepSectionId ?? first.section.id;
  const dropped = keptId === first.section.id ? second.section : first.section;
  // When the last divider is removed, the retained branch takes its parent's ID.
  const merged = (findSection(next.root, keptId) ?? findSection(next.root, target.parentId))!.section;
  const bounds = nextGeometry.sections.find(item => item.id === merged.id)!.bounds;
  const selectionId = [...sectionsIn(merged)].find(section => section.kind === 'leaf')!.id;
  const removedLocks = [...sectionsIn(dropped)].reduce((total, { fixedSpan }) =>
    total + Number(fixedSpan?.x !== undefined) + Number(fixedSpan?.y !== undefined), 0);

  const remainingDividers = new Set(nextGeometry.dividers.map(divider => divider.id));
  const removedDividers = geometry.dividers.flatMap(({ id, axis }, index) =>
    remainingDividers.has(id) ? [] : [{ id, label: drawingDividerLabel(axis, index) }],
  );
  const remainingAssemblies = new Set([...sectionsIn(next.root)].flatMap(section =>
    section.kind === 'leaf' && section.assembly ? [section.assembly.id] : [],
  ));
  const names = drawingFullSpanScopes(design, geometry);
  const removedAssemblies = [...sectionsIn(dropped)].flatMap(section => {
    const assembly = section.kind === 'leaf' ? section.assembly : null;
    return assembly && !remainingAssemblies.has(assembly.id)
      ? [{ id: assembly.id, label: `${assemblyLabels[assembly.kind]} في ${names.find(item => item.id === section.id)!.name}` }]
      : [];
  });
  const remainingGroups = new Map(next.alignmentGroups.map(group => [group.id, group.dividerIds.length]));
  const affectedGroups = design.alignmentGroups.flatMap(group => {
    const remaining = remainingGroups.get(group.id) ?? 0;
    const before = group.dividerIds.length;
    if (remaining === before) return [];
    const label = group.source === 'manual' ? 'ربط يدوي' : 'قاطع كامل المدى';
    return [{ id: group.id, label, before, remaining }];
  });
  return { kind: 'ready', commit: {
    base: design, design: next, geometry: nextGeometry, bounds, selectionId,
    removedDividers, removedAssemblies, affectedGroups, removedLocks,
  } };
}

function removalError(design: DesignV2, geometry: LayoutGeometry, target: DrawingRemovalTarget, error: DesignError): string {
  if (error.code === 'INVALID_REMOVE_TARGET') return 'حدّد قاطعاً صالحاً للإزالة من الرسم.';
  if (error.code === 'INVALID_ASSEMBLY') return 'التجميعة ما بتناسب النطاق المدمج. جرّب الاحتفاظ بالجهة التانية.';
  if (error.code === 'INVALID_ALIGNMENT') return 'الدمج بيتعارض مع ارتباط قائم بين القواطع. جرّب الجهة التانية.';
  if (error.code !== 'CONSTRAINT_CONFLICT' && error.code !== 'INVALID_FIXED_SPAN') {
    return 'تعذّر دمج الجهتين بهالخيار. راجع التقسيمات والقياسات قبل المحاولة.';
  }
  const { axis } = target.divider;
  const ids = new Set([error.elementId, ...(error.relatedElementIds ?? [])]);
  const lock = [...sectionsIn(design.root)].find(section => ids.has(section.id) && section.fixedSpan?.[axis] !== undefined);
  const ticks = lock?.fixedSpan?.[axis];
  if (!lock || ticks === undefined) return 'الدمج بيتعارض مع قيود المخطّط. جرّب الاحتفاظ بالجهة التانية.';
  const name = drawingFullSpanScopes(design, geometry).find(item => item.id === lock.id)?.name ?? 'القسم المحدد';
  const dimension = axis === 'x' ? 'عرض' : 'ارتفاع';
  return `الدمج بيتعارض مع القيود. من القيود ${dimension} ${name} المثبّت على ${centimetres(ticks, true)} سم. جرّب الجهة التانية.`;
}
