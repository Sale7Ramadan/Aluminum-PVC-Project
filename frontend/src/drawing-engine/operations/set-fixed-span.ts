import { validateDesign } from '../constraints/validate-design';
import { spanOn } from '../geometry/derive-layout';
import { DesignError } from '../model/design-error';
import type { Axis, DesignV2, Id, Section, Ticks } from '../model/design-v2';
import { findSection, replaceSection } from '../model/section-tree';
import { resizeSection } from './resize-section';

export interface SetFixedSpanCommand {
  readonly sectionId: Id;
  readonly axis: Axis;
  readonly spanTicks: Ticks | null;
}

export type SetFixedSpanResult =
  | { readonly kind: 'applied'; readonly design: DesignV2 }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'rejected'; readonly error: DesignError };

/** Locks the measured span, removes its lock, or explicitly changes an existing lock. */
export function setFixedSpan(design: DesignV2, command: SetFixedSpanCommand): SetFixedSpanResult {
  try {
    const { sectionId, axis, spanTicks } = command;
    const geometry = validateDesign(design);
    const location = findSection(design.root, sectionId);
    if (!location || (axis !== 'x' && axis !== 'y') ||
        (spanTicks !== null && (!Number.isSafeInteger(spanTicks) || spanTicks <= 0))) {
      throw new DesignError('INVALID_FIXED_SPAN', sectionId);
    }

    let section = location.section;
    const previousLock = section.fixedSpan?.[axis] ?? null;
    if (spanTicks === previousLock) return { kind: 'unchanged' };

    let candidate = design;
    if (spanTicks !== null) {
      const { bounds } = geometry.sections.find(item => item.id === sectionId)!;
      if (spanTicks !== spanOn(bounds, axis)) {
        if (previousLock === null) throw new DesignError('INVALID_FIXED_SPAN', sectionId);

        const unlocked = withFixedSpan(design, section, axis, null);
        const resized = resizeSection(unlocked, { sectionId, axis, spanTicks });
        if (resized.kind !== 'applied') return resized;

        candidate = resized.design;
        section = findSection(candidate.root, sectionId)!.section;
      }
    }

    const result = withFixedSpan(candidate, section, axis, spanTicks);
    validateDesign(result);
    return { kind: 'applied', design: result };
  } catch (error) {
    if (error instanceof DesignError) return { kind: 'rejected', error };
    throw error;
  }
}

function withFixedSpan(design: DesignV2, section: Section, axis: Axis, spanTicks: Ticks | null): DesignV2 {
  const { fixedSpan: previous, ...unlocked } = section;
  const fixedSpan = { ...previous };
  if (spanTicks === null) delete fixedSpan[axis];
  else fixedSpan[axis] = spanTicks;

  const updated = fixedSpan.x === undefined && fixedSpan.y === undefined ? unlocked : { ...unlocked, fixedSpan };
  return { ...design, root: replaceSection(design.root, updated) };
}
