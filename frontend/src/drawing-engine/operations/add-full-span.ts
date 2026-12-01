import { validateDesign } from '../constraints/validate-design';
import { spanOn } from '../geometry/derive-layout';
import { DesignError } from '../model/design-error';
import { MAX_SECTIONS } from '../model/design-v2';
import type { AlignmentGroup, Axis, DesignV2, Id, LeafSection, Section, Ticks } from '../model/design-v2';
import { assemblyIds, findSection, replaceSection } from '../model/section-tree';
import { confirmChange } from './confirmation';
import type { ConfirmedOperationResult } from './confirmation';
import { splitLeaf } from './split-section';

interface FullSpanCut {
  readonly dividerId: Id;
  readonly childIds: readonly [Id, Id];
  readonly keepAssemblyIn?: Id | null;
}

interface AddFullSpanCommand {
  readonly scopeId: Id;
  readonly axis: Axis;
  readonly atTicks: Ticks;
  readonly groupId: Id;
  // One entry per intercepted leaf without an existing cut, in physical tree order.
  readonly cuts: readonly FullSpanCut[];
  readonly planId?: string;
}

/** Creates or reuses every segment needed for a straight line inside one rectangular scope. */
export function addFullSpan(design: DesignV2, command: AddFullSpanCommand): ConfirmedOperationResult {
  try {
    const geometry = validateDesign(design);
    const { scopeId, axis, atTicks, groupId, cuts, planId } = command;
    const scope = findSection(design.root, scopeId)?.section;
    if (!scope || (axis !== 'x' && axis !== 'y') || !Number.isSafeInteger(atTicks)) {
      throw new DesignError('INVALID_FULL_SPAN', scopeId);
    }

    const bounds = new Map(geometry.sections.map(({ id, bounds }) => [id, bounds]));
    const offset = (section: Section) => {
      const rectangle = bounds.get(section.id)!;
      return atTicks - (axis === 'x' ? rectangle.leftTicks : rectangle.topTicks);
    };
    if (offset(scope) <= 0 || offset(scope) >= spanOn(bounds.get(scopeId)!, axis)) {
      throw new DesignError('INVALID_FULL_SPAN', scopeId);
    }

    const leafCuts = new Map<Id, FullSpanCut>();
    const memberIds: Id[] = [];
    const affectedIds: Id[] = [];
    let choicesComplete = true;
    visit(scope);
    if (leafCuts.size !== cuts.length) throw new DesignError('INVALID_FULL_SPAN', scopeId);
    if (geometry.sections.length + leafCuts.size * 2 > MAX_SECTIONS) throw new DesignError('LIMIT_EXCEEDED', scopeId);

    const members = new Set(memberIds);
    for (const group of design.alignmentGroups) {
      if (!group.dividerIds.some(id => members.has(id))) continue;
      if (leafCuts.size === 0 && members.size === group.dividerIds.length && group.dividerIds.every(id => members.has(id))) {
        if (planId !== undefined) throw new DesignError('STALE_CONFIRMATION', scopeId);
        return { kind: 'unchanged' };
      }
      throw new DesignError('INVALID_ALIGNMENT', group.id, memberIds);
    }

    if (affectedIds.length > 0) {
      const { planId: submitted, ...options } = command;
      const pending = confirmChange(design, 'addFullSpan', options, affectedIds, submitted, choicesComplete);
      if (pending) return pending;
    } else if (planId !== undefined) {
      throw new DesignError('STALE_CONFIRMATION', scopeId);
    }

    const group: AlignmentGroup = { id: groupId, axis, dividerIds: memberIds, source: 'fullSpan' };
    const result: DesignV2 = {
      ...design, root: replaceSection(design.root, applyCuts(scope)), alignmentGroups: [...design.alignmentGroups, group],
    };
    validateDesign(result);
    return { kind: 'applied', design: result };

    function visit(section: Section): void {
      if (section.kind === 'leaf') {
        const cut = cuts[leafCuts.size];
        if (!cut || cut.childIds.length !== 2) throw new DesignError('INVALID_FULL_SPAN', section.id);
        leafCuts.set(section.id, cut);
        memberIds.push(cut.dividerId);
        if (section.assembly) noteAssembly(section, cut);
        return;
      }

      if (section.axis !== axis) {
        section.children.forEach(visit);
        return;
      }

      const position = offset(section);
      const divider = section.dividers.find(item => item.offsetTicks === position);
      if (divider) {
        memberIds.push(divider.id);
        return;
      }

      const next = section.dividers.findIndex(item => item.offsetTicks > position);
      visit(section.children[next < 0 ? section.children.length - 1 : next]);
    }

    function noteAssembly(section: LeafSection, cut: FullSpanCut): void {
      if (!section.assembly) return;
      const keep = cut.keepAssemblyIn;
      if (keep !== undefined && keep !== null && !cut.childIds.includes(keep)) {
        throw new DesignError('INVALID_SPLIT_TARGET', section.id);
      }
      choicesComplete = choicesComplete && keep !== undefined;
      affectedIds.push(section.id, ...assemblyIds(section.assembly));
    }

    function applyCuts(section: Section): Section {
      if (section.kind === 'leaf') {
        const cut = leafCuts.get(section.id);
        if (!cut) return section;
        return splitLeaf(section, bounds.get(section.id)!, axis,
          [{ id: cut.dividerId, offsetTicks: offset(section) }], cut.childIds, cut.keepAssemblyIn);
      }
      const children = section.children.map(applyCuts);
      return children.every((child, index) => child === section.children[index]) ? section : { ...section, children };
    }
  } catch (error) {
    if (error instanceof DesignError) return { kind: 'rejected', error };
    throw error;
  }
}
