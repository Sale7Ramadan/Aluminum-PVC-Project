import { resizeSubtree } from '../constraints/solve-layout';
import { validateDesign } from '../constraints/validate-design';
import type { Assembly, Panel, PanelPlacement } from '../model/assemblies';
import { DesignError, registerId } from '../model/design-error';
import type { AlignmentGroup, DesignV2, Id, Section } from '../model/design-v2';
import { assemblyIds, dividersIn, findSection, replaceSection, sectionElementIds } from '../model/section-tree';
import { confirmChange } from './confirmation';
import type { ConfirmedOperationResult } from './confirmation';

interface CopySectionCommand {
  readonly sourceId: Id;
  readonly targetId: Id;
  // Matches sectionElementIds in physical tree order, then wholly internal groups ordered by ID.
  readonly newIds: readonly Id[];
  readonly planId?: string;
}

type CopySectionResult =
  | (Extract<ConfirmedOperationResult, { kind: 'applied' | 'confirmationRequired' }> & {
    readonly detachedGroupIds: readonly Id[];
  })
  | Extract<ConfirmedOperationResult, { kind: 'rejected' }>;

/** Includes the subtree and the relationships that will be copied with it. */
export function copySectionIdCount(design: DesignV2, source: Section): number {
  return sectionElementIds(source).length + copyAlignments(design, source).internal.length;
}

/** Copies one subtree into a leaf, remapping every entity and internal relationship. */
export function copySection(design: DesignV2, command: CopySectionCommand): CopySectionResult {
  try {
    const geometry = validateDesign(design);
    const { sourceId, targetId, newIds, planId } = command;
    const source = findSection(design.root, sourceId)?.section;
    const target = findSection(design.root, targetId)?.section;
    if (!source || target?.kind !== 'leaf' || sourceId === targetId) throw new DesignError('INVALID_COPY_TARGET', targetId);

    const { internal, detachedGroupIds } = copyAlignments(design, source);
    const originalIds = [...sectionElementIds(source), ...internal.map(group => group.id)];
    if (newIds.length !== originalIds.length) throw new DesignError('INVALID_COPY_TARGET', targetId);

    const used = new Set([...sectionElementIds(design.root), ...design.alignmentGroups.map(group => group.id)]);
    const map = new Map<Id, Id>();
    originalIds.forEach((id, index) => {
      const next = newIds[index];
      if (typeof next !== 'string') throw new DesignError('INVALID_COPY_TARGET', targetId);
      registerId(used, next);
      map.set(id, next);
    });

    const destination = geometry.sections.find(item => item.id === targetId)!.bounds;
    const resized = resizeSubtree(design, source, destination, geometry, internal, false);
    const replacement = duplicateSection(resized, map);
    const fixedSpan = { ...replacement.fixedSpan, ...target.fixedSpan };
    const root = replaceSection(design.root, {
      ...replacement, ...(fixedSpan.x === undefined && fixedSpan.y === undefined ? {} : { fixedSpan }),
    }, targetId);
    const alignmentGroups = [...design.alignmentGroups, ...internal.map(group => duplicateAlignmentGroup(group, map))];
    const result = { ...design, root, alignmentGroups };
    validateDesign(result);

    if (target.assembly || detachedGroupIds.length > 0) {
      const { planId: submitted, ...options } = command;
      const affected = target.assembly ? [target.id, ...assemblyIds(target.assembly)] : [target.id];
      const pending = confirmChange(design, 'copySection', options, [...affected, ...detachedGroupIds], submitted);
      if (pending) return { ...pending, detachedGroupIds };
    } else if (planId !== undefined) {
      throw new DesignError('STALE_CONFIRMATION', targetId);
    }
    return { kind: 'applied', design: result, detachedGroupIds };
  } catch (error) {
    if (error instanceof DesignError) return { kind: 'rejected', error };
    throw error;
  }
}

function copyAlignments(design: DesignV2, source: Section) {
  const sourceDividers = new Set([...dividersIn(source)].map(item => item.id));
  const groups = design.alignmentGroups.filter(group => group.dividerIds.some(id => sourceDividers.has(id)))
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const internal = groups.filter(group => group.dividerIds.every(id => sourceDividers.has(id)));
  const detachedGroupIds = groups.filter(group => !internal.includes(group)).map(group => group.id);
  return { internal, detachedGroupIds };
}

/** Copies a whole design using a complete ID map shared by its sections and relationships. */
export function copyDesignWithNewIds(design: DesignV2, map: ReadonlyMap<Id, Id>): DesignV2 {
  return {
    ...design,
    extent: { ...design.extent },
    root: duplicateSection(design.root, map),
    alignmentGroups: design.alignmentGroups.map(group => duplicateAlignmentGroup(group, map)),
  };
}

function duplicateAlignmentGroup(group: AlignmentGroup, map: ReadonlyMap<Id, Id>): AlignmentGroup {
  return { ...group, id: map.get(group.id)!, dividerIds: group.dividerIds.map(id => map.get(id)!) };
}

function duplicateSection(section: Section, map: ReadonlyMap<Id, Id>): Section {
  const id = map.get(section.id)!;
  const fixedSpan = section.fixedSpan ? { fixedSpan: { ...section.fixedSpan } } : {};
  if (section.kind === 'leaf') {
    return { ...section, ...fixedSpan, id, assembly: section.assembly ? duplicateAssembly(section.assembly, map) : null };
  }
  return {
    ...section, ...fixedSpan, id, children: section.children.map(child => duplicateSection(child, map)),
    dividers: section.dividers.map(divider => ({ ...divider, id: map.get(divider.id)! })),
  };
}

function duplicateAssembly(assembly: Assembly, map: ReadonlyMap<Id, Id>): Assembly {
  const id = map.get(assembly.id)!;
  if (assembly.kind === 'fixed') return { ...assembly, id, panel: duplicatePanel(assembly.panel) };
  if (assembly.kind === 'swing') return { ...assembly, id, panels: duplicatePlacements(assembly.panels) };
  return {
    ...assembly, id, panels: duplicatePlacements(assembly.panels),
    tracks: assembly.tracks.map(track => ({ id: map.get(track.id)! })),
  };

  function duplicatePanel<P extends Panel>(panel: P): P {
    const id = map.get(panel.id)!;
    return 'trackId' in panel && panel.trackId !== undefined
      ? { ...panel, id, trackId: map.get(panel.trackId)! }
      : { ...panel, id };
  }

  function duplicatePlacements<P extends Panel>(panels: readonly PanelPlacement<P>[]): PanelPlacement<P>[] {
    return panels.map(placement => ({ ...placement, panel: duplicatePanel(placement.panel) }));
  }
}
