import { resizeSubtree } from '../constraints/solve-layout';
import { validateDesign } from '../constraints/validate-design';
import { spanOn } from '../geometry/derive-layout';
import { DesignError } from '../model/design-error';
import type { AlignmentGroup, DesignV2, Id, Section } from '../model/design-v2';
import { dividersIn, findSection, replaceSection, sectionElementIds } from '../model/section-tree';
import { confirmChange } from './confirmation';
import type { ConfirmedOperationResult } from './confirmation';

interface RemoveDividerCommand {
  readonly dividerId: Id;
  readonly keepSectionId?: Id;
  readonly planId?: string;
}

/** Removes the boundary between its adjacent branches and extends the chosen branch. */
export function removeDivider(design: DesignV2, command: RemoveDividerCommand): ConfirmedOperationResult {
  try {
    const geometry = validateDesign(design);
    const divider = geometry.dividers.find(item => item.id === command.dividerId);
    if (!divider) throw new DesignError('INVALID_REMOVE_TARGET', command.dividerId);
    const parent = findSection(design.root, divider.sectionId)!.section;
    if (parent.kind !== 'split') throw new DesignError('INVALID_REMOVE_TARGET', command.dividerId);

    const index = parent.dividers.findIndex(item => item.id === divider.id);
    const near = parent.children[index];
    const far = parent.children[index + 1];
    const { planId, ...options } = command;
    const { keepSectionId } = options;
    if (keepSectionId !== undefined && keepSectionId !== near.id && keepSectionId !== far.id) {
      throw new DesignError('INVALID_REMOVE_TARGET', keepSectionId);
    }
    const keep = keepSectionId === far.id ? far : near;
    const drop = keep === near ? far : near;
    const complex = [near, far].some(item => item.kind === 'split' || item.assembly || item.fixedSpan);
    const removedDividers = new Set([divider.id, ...[...dividersIn(drop)].map(item => item.id)]);
    const alignmentGroups = pruneGroups(design.alignmentGroups, removedDividers);
    if (complex) {
      const affected = keepSectionId === undefined
        ? [...sectionElementIds(near), ...sectionElementIds(far)]
        : sectionElementIds(drop);
      const changedGroups = design.alignmentGroups.filter(group => !alignmentGroups.includes(group)).map(group => group.id);
      const removedRetainedId = parent.dividers.length === 1 ? [keep.id] : [];
      const pending = confirmChange(design, 'removeDivider', options,
        [divider.id, ...affected, ...removedRetainedId, ...changedGroups], planId, keepSectionId !== undefined);
      if (pending) return pending;
    } else if (planId !== undefined) {
      throw new DesignError('STALE_CONFIRMATION', divider.id);
    }

    const byId = new Map(geometry.sections.map(item => [item.id, item.bounds]));
    const nearBounds = byId.get(near.id)!;
    const farBounds = byId.get(far.id)!;
    const axis = parent.axis;
    const total = spanOn(nearBounds, axis) + spanOn(farBounds, axis);
    const bounds = axis === 'x' ? { ...nearBounds, widthTicks: total } : { ...nearBounds, heightTicks: total };
    const resized = resizeSubtree(design, keep, bounds, geometry, alignmentGroups, true);

    let replacement: Section;
    if (parent.dividers.length === 1) {
      const fixedSpan = { ...parent.fixedSpan, ...resized.fixedSpan };
      for (const axis of ['x', 'y'] as const) {
        if (fixedSpan[axis] !== undefined && fixedSpan[axis] !== spanOn(bounds, axis)) {
          throw new DesignError('CONSTRAINT_CONFLICT', parent.id, [parent.id, resized.id]);
        }
      }
      replacement = {
        ...resized, id: parent.id,
        ...(fixedSpan.x === undefined && fixedSpan.y === undefined ? {} : { fixedSpan }),
      };
    } else {
      replacement = {
        ...parent, dividers: parent.dividers.filter(item => item.id !== divider.id),
        children: [...parent.children.slice(0, index), resized, ...parent.children.slice(index + 2)],
      };
    }

    const result = { ...design, root: replaceSection(design.root, replacement), alignmentGroups };
    validateDesign(result);
    return { kind: 'applied', design: result };
  } catch (error) {
    if (error instanceof DesignError) return { kind: 'rejected', error };
    throw error;
  }
}

function pruneGroups(groups: readonly AlignmentGroup[], removed: ReadonlySet<Id>): readonly AlignmentGroup[] {
  return groups.flatMap(group => {
    const dividerIds = group.dividerIds.filter(id => !removed.has(id));
    if (dividerIds.length === group.dividerIds.length) return [group];
    return dividerIds.length < (group.source === 'manual' ? 2 : 1) ? [] : [{ ...group, dividerIds }];
  });
}
