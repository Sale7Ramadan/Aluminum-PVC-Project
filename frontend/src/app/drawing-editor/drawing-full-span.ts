// الهدف: تحويل موضع القاطع وخيارات التجميعات إلى معاينة قابلة للاعتماد من المحرّك.
// Purpose: Convert a full-span position and assembly choices into a validated engine preview.

import type { Bounds, LayoutGeometry } from '../../drawing-engine/geometry/derive-layout';
import { DesignError } from '../../drawing-engine/model/design-error';
import type { DesignErrorCode } from '../../drawing-engine/model/design-error';
import type { Axis, DesignV2, Id, Section, Ticks } from '../../drawing-engine/model/design-v2';
import { findSection, sectionElementIds } from '../../drawing-engine/model/section-tree';
import { addFullSpan, traceFullSpan } from '../../drawing-engine/operations/add-full-span';
import type { AddFullSpanCommand, FullSpanTrace } from '../../drawing-engine/operations/add-full-span';
import { measureInputMessages, parseDrawingMeasurement } from './drawing-measure-input';

export type FullSpanAssemblyChoice = 'first' | 'second' | 'remove';

export interface DrawingFullSpanScope {
  readonly id: Id;
  readonly name: string;
  readonly bounds: Bounds;
}

export interface DrawingFullSpanPlacement {
  readonly scopeId: Id;
  readonly axis: Axis;
  readonly atTicks: Ticks;
}

export interface DrawingFullSpanCommit {
  readonly base: DesignV2;
  readonly design: DesignV2;
  readonly dividerId: Id;
  readonly removesAssembly: boolean;
}

interface DrawingFullSpanReview {
  readonly path?: { readonly trace: FullSpanTrace; readonly atTicks: Ticks };
  readonly commit?: DrawingFullSpanCommit;
  readonly needsAssemblyChoice?: true;
  readonly message?: { readonly kind: 'error' | 'notice'; readonly text: string };
}

export function drawingFullSpanScopes(design: DesignV2, geometry: LayoutGeometry): DrawingFullSpanScope[] {
  const names = new Map<Id, string>();
  let last = 0;
  label(design.root);
  names.set(design.root.id, 'الإطار بالكامل');
  return geometry.sections.map(({ id, bounds }) => ({ id, name: names.get(id)!, bounds }));

  function label(section: Section): void {
    const first = last + 1;
    if (section.kind === 'leaf') {
      names.set(section.id, 'الخانة ' + ++last);
      return;
    }
    section.children.forEach(label);
    names.set(section.id, `قسم الخانات ${first} إلى ${last}`);
  }
}

export function reviewDrawingFullSpan(
  design: DesignV2, geometry: LayoutGeometry, scope: DrawingFullSpanScope, axis: Axis, offsetText: string,
  choices: ReadonlyMap<Id, FullSpanAssemblyChoice>,
): DrawingFullSpanReview {
  const offset = parseDrawingMeasurement(offsetText);
  if (offset.kind === 'invalid') return rejected(measureInputMessages[offset.reason]);
  const atTicks = (axis === 'x' ? scope.bounds.leftTicks : scope.bounds.topTicks) + offset.ticks;
  return reviewDrawingFullSpanAt(design, geometry, { scopeId: scope.id, axis, atTicks }, choices);
}

export function reviewDrawingFullSpanAt(
  design: DesignV2, geometry: LayoutGeometry, { scopeId, axis, atTicks }: DrawingFullSpanPlacement,
  choices: ReadonlyMap<Id, FullSpanAssemblyChoice> = new Map(),
): DrawingFullSpanReview {
  const section = findSection(design.root, scopeId)?.section;
  if (!section) return rejected(messageFor('INVALID_FULL_SPAN'));
  let trace: FullSpanTrace;
  try {
    trace = traceFullSpan(geometry, section, axis, atTicks);
  } catch (error) {
    if (error instanceof DesignError) return rejected(messageFor(error.code));
    throw error;
  }
  const path = { trace, atTicks };

  const usedIds = new Set([...sectionElementIds(design.root), ...design.alignmentGroups.map(group => group.id)]);
  let next = 0;
  function allocate(): Id {
    let id: Id;
    do { id = 'full-span-' + ++next; } while (usedIds.has(id));
    usedIds.add(id);
    return id;
  }

  let choicesComplete = true;
  let removesAssembly = false;
  const cuts: AddFullSpanCommand['cuts'][number][] = [];
  const groupId = allocate();
  for (const target of trace.targets) {
    if (target.kind === 'existing') continue;
    const dividerId = allocate();
    const childIds = [allocate(), allocate()] as const;
    const choice = target.leaf.assembly ? choices.get(target.leaf.id) : undefined;
    if (target.leaf.assembly && choice === undefined) choicesComplete = false;
    if (choice === 'remove') removesAssembly = true;
    const keepAssemblyIn = choice === 'remove' ? null : choice === 'first' ? childIds[0] : choice === 'second' ? childIds[1] : undefined;
    cuts.push({ dividerId, childIds, ...(keepAssemblyIn !== undefined ? { keepAssemblyIn } : {}) });
  }

  const command: AddFullSpanCommand = { scopeId, axis, atTicks, groupId, cuts };
  let result = addFullSpan(design, command);
  if (result.kind === 'confirmationRequired') {
    if (!choicesComplete) return { path, needsAssemblyChoice: true };
    // Validate the exact choices for preview. The session records the result only on submit.
    result = addFullSpan(design, { ...command, planId: result.planId });
  }
  if (result.kind === 'rejected') return { path, ...rejected(messageFor(result.error.code)) };
  if (result.kind === 'unchanged') {
    return { path, message: { kind: 'notice', text: 'هالقواطع مرتبطة أصلاً بهالنطاق.' } };
  }
  if (result.kind !== 'applied') return { path, ...rejected('راجع خيارات التجميعات قبل الاعتماد.') };
  const first = trace.targets[0];
  const dividerId = first.kind === 'existing' ? first.dividerId : cuts[0].dividerId;
  return { path, commit: { base: design, design: result.design, dividerId, removesAssembly } };
}

function rejected(text: string): DrawingFullSpanReview {
  return { message: { kind: 'error', text } };
}

function messageFor(code: DesignErrorCode): string {
  switch (code) {
    case 'INVALID_FULL_SPAN':
      return 'حطّ القاطع بين حافتَي النطاق المختار.';
    case 'INVALID_ALIGNMENT':
      return 'القاطع بيتداخل مع ارتباط قائم بمدى مختلف. جرّب موضعاً آخر أو نطاقاً يطابق المجموعة.';
    case 'INVALID_ASSEMBLY':
      return 'إحدى التجميعات ما بتناسب قياس خانتها الجديدة. غيّر موضع القاطع أو خيار الاحتفاظ.';
    case 'LIMIT_EXCEEDED':
      return 'هالإضافة بتتجاوز الحد المسموح للمخطط. جرّب نطاقاً أصغر.';
    default:
      return 'تعذّرت إضافة القاطع بهالخيارات. راجع النطاق والموضع.';
  }
}
