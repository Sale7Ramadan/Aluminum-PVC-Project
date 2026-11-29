import { validateDesign } from '../constraints/validate-design';
import { spanOn } from '../geometry/derive-layout';
import { DesignError } from '../model/design-error';
import { MAX_SECTIONS } from '../model/design-v2';
import type { Axis, DesignV2, Divider, Id, LeafSection, Section, SplitSection } from '../model/design-v2';

export interface SplitSectionCommand {
  readonly sectionId: Id;
  readonly axis: Axis;
  readonly count: number;
  readonly dividerIds: readonly Id[];
  readonly childIds: readonly Id[];
}

export type SplitSectionResult =
  | { readonly kind: 'applied'; readonly design: DesignV2 }
  | { readonly kind: 'rejected'; readonly error: DesignError };

/** Divides an unconfigured leaf into equal sections, using caller-provided IDs. */
export function splitSection(design: DesignV2, command: SplitSectionCommand): SplitSectionResult {
  try {
    const geometry = validateDesign(design);
    const { sectionId, axis, count, dividerIds, childIds } = command;
    const target = geometry.sections.find(section => section.id === sectionId);
    if (!target || target.kind !== 'leaf') throw new DesignError('INVALID_SPLIT_TARGET', sectionId);

    const span = spanOn(target.bounds, axis);
    if (!Number.isSafeInteger(count) || count < 2 || count > span ||
        dividerIds.length !== count - 1 || childIds.length !== count) {
      throw new DesignError('INVALID_SPLIT_COUNT', sectionId);
    }
    if (count > MAX_SECTIONS - geometry.sections.length) throw new DesignError('LIMIT_EXCEEDED', sectionId);

    function replace(section: Section): Section {
      if (section.id === sectionId) {
        if (section.kind !== 'leaf' || section.assembly !== null) {
          throw new DesignError('INVALID_SPLIT_TARGET', sectionId);
        }
        const baseWidth = Math.floor(span / count);
        const remainder = span % count;
        const dividers: Divider[] = dividerIds.map((id, index) => {
          const precedingChildren = index + 1;
          return { id, offsetTicks: baseWidth * precedingChildren + Math.min(precedingChildren, remainder) };
        });
        const children: LeafSection[] = childIds.map(id => ({ id, kind: 'leaf', assembly: null }));
        const result: SplitSection = {
          id: section.id, kind: 'split', axis, dividers, children,
          ...(section.fixedSpan === undefined ? {} : { fixedSpan: section.fixedSpan }),
        };
        return result;
      }
      if (section.kind === 'leaf') return section;
      const children = section.children.map(replace);
      return children.some((child, index) => child !== section.children[index]) ? { ...section, children } : section;
    }

    const result: DesignV2 = { ...design, root: replace(design.root) };
    validateDesign(result);
    return { kind: 'applied', design: result };
  } catch (error) {
    if (error instanceof DesignError) return { kind: 'rejected', error };
    throw error;
  }
}
