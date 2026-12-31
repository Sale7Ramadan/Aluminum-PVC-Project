import type { Assembly } from '../model/assemblies';
import { DesignError, registerId } from '../model/design-error';
import { MAX_ALIGNMENT_GROUPS } from '../model/design-v2';
import type { DesignV2, Id, Section } from '../model/design-v2';
import { deriveLayout, spanOn } from '../geometry/derive-layout';
import type { Bounds, LayoutGeometry } from '../geometry/derive-layout';

/** Checks the V2 constraints and returns the same nominal geometry used for those checks. */
export function validateDesign(design: DesignV2): LayoutGeometry {
  if (design.schemaVersion !== 2) throw new DesignError('UNSUPPORTED_VERSION');
  if (design.unit !== 'mm' || (design.kind !== 'window' && design.kind !== 'door')) {
    throw new DesignError('INVALID_CONTRACT');
  }
  if (design.alignmentGroups.length > MAX_ALIGNMENT_GROUPS) throw new DesignError('LIMIT_EXCEEDED');
  const geometry = deriveLayout(design);
  const bounds = new Map(geometry.sections.map(section => [section.id, section.bounds]));
  const dividers = new Map(geometry.dividers.map(divider => [divider.id, divider]));
  const ids = new Set([...bounds.keys(), ...dividers.keys()]);
  const grouped = new Set<Id>();

  for (const group of design.alignmentGroups) {
    registerId(ids, group.id);
    const anchor = dividers.get(group.dividerIds[0]);
    const minMembers = group.source === 'manual' ? 2 : 1;
    if (!anchor || group.dividerIds.length < minMembers) throw new DesignError('INVALID_ALIGNMENT', group.id);

    for (const id of group.dividerIds) {
      const member = dividers.get(id);
      if (!member || grouped.has(id) || member.axis !== group.axis ||
          member.coordinateTicks !== anchor.coordinateTicks) {
        throw new DesignError('INVALID_ALIGNMENT', group.id);
      }
      grouped.add(id);
    }
  }

  function visit(section: Section): void {
    if (section.kind === 'split') {
      section.children.forEach(visit);
    } else if (section.assembly) {
      validateAssembly(section.assembly, bounds.get(section.id)!, ids);
    }
  }

  visit(design.root);
  return geometry;
}

function validateAssembly(assembly: Assembly, bounds: Bounds, ids: Set<Id>): void {
  registerId(ids, assembly.id);
  if (assembly.kind === 'fixed') {
    registerId(ids, assembly.panel.id);
    if (assembly.panel.trackId !== undefined) throw new DesignError('INVALID_ASSEMBLY', assembly.panel.id);
    return;
  }

  if (assembly.kind === 'swing' && assembly.foldSide &&
      (assembly.axis !== 'x' || assembly.panels.length < 2 ||
       assembly.panels.some(({ panel }) => panel.kind !== 'hinged' || !['left', 'right'].includes(panel.hingeEdge)))) {
    throw new DesignError('INVALID_ASSEMBLY', assembly.id);
  }
  const sliding = assembly.kind === 'sliding';
  const trackEnds = new Map<Id, number>();
  if (sliding) {
    for (const track of assembly.tracks) {
      registerId(ids, track.id);
      trackEnds.set(track.id, 0);
    }
    if (trackEnds.size === 0) throw new DesignError('INVALID_ASSEMBLY', assembly.id);
  }

  const span = spanOn(bounds, assembly.axis);
  let previousStart = 0;
  let covered = 0;
  let hasMovablePanel = false;
  for (const { panel, startTicks, endTicks } of assembly.panels) {
    registerId(ids, panel.id);
    if (!Number.isSafeInteger(startTicks) || !Number.isSafeInteger(endTicks) ||
        startTicks < previousStart || endTicks <= startTicks || endTicks > span ||
        startTicks > covered || (!sliding && startTicks !== covered)) {
      throw new DesignError('INVALID_ASSEMBLY', panel.id);
    }
    if (panel.kind === 'fixed' || panel.kind === 'sliding') {
      if (panel.trackId !== undefined) {
        const previousEnd = trackEnds.get(panel.trackId);
        if (previousEnd === undefined || startTicks < previousEnd) throw new DesignError('INVALID_ASSEMBLY', panel.id);
        trackEnds.set(panel.trackId, endTicks);
      }
    }
    hasMovablePanel ||= panel.kind !== 'fixed';
    previousStart = startTicks;
    covered = Math.max(covered, endTicks);
  }

  if (!hasMovablePanel || covered !== span) throw new DesignError('INVALID_ASSEMBLY', assembly.id);
}
