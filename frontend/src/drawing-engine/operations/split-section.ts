import { validateDesign } from '../constraints/validate-design';
import { spanOn } from '../geometry/derive-layout';
import { resizeAssembly } from '../geometry/resize-assembly';
import { extentWithSpan } from '../geometry/scale-section';
import { DesignError } from '../model/design-error';
import { MAX_SECTIONS } from '../model/design-v2';
import type { Axis, DesignV2, Divider, Extent, Id, LeafSection, SplitSection, Ticks } from '../model/design-v2';

import { assemblyIds, findSection, replaceSection } from '../model/section-tree';
import { confirmChange } from './confirmation';
import type { ConfirmedOperationResult } from './confirmation';

export interface SplitSectionCommand {
  readonly sectionId: Id;
  readonly axis: Axis;
  readonly count: number;
  readonly dividerIds: readonly Id[];
  readonly childIds: readonly Id[];
  readonly offsetTicks?: Ticks;
  readonly keepAssemblyIn?: Id | null;
  readonly planId?: string;
}

export type SplitSectionResult = ConfirmedOperationResult;

/** Divides a leaf evenly or at one exact local offset and confirms any change to its assembly. */
export function splitSection(design: DesignV2, command: SplitSectionCommand): SplitSectionResult {
  try {
    const geometry = validateDesign(design);
    const { sectionId, axis, count, dividerIds, childIds, offsetTicks } = command;
    const target = geometry.sections.find(section => section.id === sectionId);
    const section = findSection(design.root, sectionId)?.section;
    if (!target || section?.kind !== 'leaf' || (axis !== 'x' && axis !== 'y')) throw new DesignError('INVALID_SPLIT_TARGET', sectionId);

    const span = spanOn(target.bounds, axis);
    if (!Number.isSafeInteger(count) || count < 2 || count > span ||
        dividerIds.length !== count - 1 || childIds.length !== count) {
      throw new DesignError('INVALID_SPLIT_COUNT', sectionId);
    }
    if (offsetTicks !== undefined &&
        (count !== 2 || !Number.isSafeInteger(offsetTicks) || offsetTicks <= 0 || offsetTicks >= span)) {
      throw new DesignError('INVALID_DIVIDER', dividerIds[0]);
    }
    if (count > MAX_SECTIONS - geometry.sections.length) throw new DesignError('LIMIT_EXCEEDED', sectionId);

    const { planId, ...options } = command;
    if (section.assembly) {
      const keep = options.keepAssemblyIn;
      if (keep !== undefined && keep !== null && !childIds.includes(keep)) {
        throw new DesignError('INVALID_SPLIT_TARGET', sectionId);
      }
      const pending = confirmChange(design, 'split', options, [sectionId, ...assemblyIds(section.assembly)], planId, keep !== undefined);
      if (pending) return pending;
    } else if (planId !== undefined) {
      throw new DesignError('STALE_CONFIRMATION', sectionId);
    }

    const baseWidth = Math.floor(span / count);
    const remainder = span % count;
    const dividers = dividerIds.map((id, index) => {
      const precedingChildren = index + 1;
      return { id, offsetTicks: offsetTicks ?? (baseWidth * precedingChildren + Math.min(precedingChildren, remainder)) };
    });
    const replacement = splitLeaf(section, target.bounds, axis, dividers, childIds, options.keepAssemblyIn);
    const result: DesignV2 = { ...design, root: replaceSection(design.root, replacement) };
    validateDesign(result);
    return { kind: 'applied', design: result };
  } catch (error) {
    if (error instanceof DesignError) return { kind: 'rejected', error };
    throw error;
  }
}

// Offsets have already been chosen by the command: equal slices or one physical cut.
export function splitLeaf(
  leaf: LeafSection, extent: Extent, axis: Axis, dividers: readonly Divider[], childIds: readonly Id[],
  keepAssemblyIn?: Id | null,
): SplitSection {
  const span = spanOn(extent, axis);
  const children: LeafSection[] = childIds.map((id, index) => {
    const start = dividers[index - 1]?.offsetTicks ?? 0;
    const end = dividers[index]?.offsetTicks ?? span;
    const assembly = id === keepAssemblyIn && leaf.assembly
      ? resizeAssembly(leaf.assembly, extent, extentWithSpan(extent, axis, end - start))
      : null;
    return { id, kind: 'leaf', assembly };
  });
  return {
    id: leaf.id, kind: 'split', axis, dividers, children,
    ...(leaf.fixedSpan === undefined ? {} : { fixedSpan: leaf.fixedSpan }),
  };
}
