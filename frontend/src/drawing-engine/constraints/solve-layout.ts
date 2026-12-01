import { spanOn } from '../geometry/derive-layout';
import type { Bounds, LayoutGeometry } from '../geometry/derive-layout';
import { resizeAssembly } from '../geometry/resize-assembly';
import { scaleOffsetTicks } from '../geometry/units';
import { DesignError } from '../model/design-error';
import type { AlignmentGroup, Axis, DesignV2, Extent, Id, Section, Ticks } from '../model/design-v2';
import { dividersIn, sectionsIn } from '../model/section-tree';
import { solveCoordinates } from './solve-coordinates';
import type { CoordinateDifference, CoordinatePreference } from './solve-coordinates';
import { validateDesign } from './validate-design';

export interface SectionEdgePin {
  readonly sectionId: Id;
  readonly axis: Axis;
  readonly edge: 'near' | 'far';
  readonly atTicks: Ticks;
}

interface LayoutRequest {
  readonly extent: Extent;
  readonly subjectId: Id;
  readonly dividerPositions?: ReadonlyMap<Id, Ticks>;
  readonly sectionEdges?: readonly SectionEdgePin[];
  readonly alignmentGroups?: readonly AlignmentGroup[];
}

type Edges = readonly [number, number];

interface AxisSolution {
  readonly dividers: ReadonlyMap<Id, Ticks>;
  readonly sections: ReadonlyMap<Id, Edges>;
}

/** Solves both physical axes, then applies the solved sizes to the opening assemblies. */
export function solveLayout(design: DesignV2, request: LayoutRequest, geometry = validateDesign(design)): DesignV2 {
  const result = fitLayout(design, request, geometry);
  validateDesign(result);
  return result;
}

/** Resizes a retained or copied subtree using local coordinates and relevant alignment constraints. */
export function resizeSubtree(
  design: DesignV2, section: Section, next: Bounds, geometry: LayoutGeometry,
  alignmentGroups: readonly AlignmentGroup[], preserveExternal: boolean,
): Section {
  const previous = geometry.sections.find(item => item.id === section.id)!.bounds;
  const sectionIds = new Set([...sectionsIn(section)].map(item => item.id));
  const dividerIds = new Set([...dividersIn(section)].map(item => item.id));
  const sections = geometry.sections.filter(item => sectionIds.has(item.id)).map(item => ({
    ...item, bounds: { ...item.bounds, leftTicks: item.bounds.leftTicks - previous.leftTicks,
      topTicks: item.bounds.topTicks - previous.topTicks },
  }));
  const dividers = geometry.dividers.filter(item => dividerIds.has(item.id)).map(item => ({
    ...item, coordinateTicks: item.coordinateTicks - (item.axis === 'x' ? previous.leftTicks : previous.topTicks),
  }));
  const retainedGroups: AlignmentGroup[] = [];
  const dividerPositions = new Map<Id, Ticks>();
  for (const group of alignmentGroups) {
    const inside = group.dividerIds.filter(id => dividerIds.has(id));
    if (inside.length === 0) continue;
    const outside = group.dividerIds.find(id => !dividerIds.has(id));
    if (outside && !preserveExternal) continue;
    retainedGroups.push({ ...group, dividerIds: inside });
    if (!outside) continue;
    const reference = geometry.dividers.find(item => item.id === outside)!;
    dividerPositions.set(inside[0], reference.coordinateTicks - (group.axis === 'x' ? next.leftTicks : next.topTicks));
  }

  const local = { ...design, root: section, alignmentGroups: retainedGroups,
    extent: { widthTicks: previous.widthTicks, heightTicks: previous.heightTicks } };
  const extent = { widthTicks: next.widthTicks, heightTicks: next.heightTicks };
  return fitLayout(local, { extent, subjectId: section.id, dividerPositions }, { ...geometry, sections, dividers }).root;
}

function fitLayout(design: DesignV2, request: LayoutRequest, geometry: LayoutGeometry): DesignV2 {
  const groups = request.alignmentGroups ?? design.alignmentGroups;
  const x = solveAxis('x', design, request, geometry, groups);
  const y = solveAxis('y', design, request, geometry, groups);
  const oldBounds = new Map(geometry.sections.map(item => [item.id, item.bounds]));

  function rebuild(section: Section): Section {
    const [left, right] = x.sections.get(section.id)!;
    const [top, bottom] = y.sections.get(section.id)!;
    if (section.kind === 'leaf') {
      if (!section.assembly) return section;
      const assembly = resizeAssembly(section.assembly, oldBounds.get(section.id)!, {
        widthTicks: right - left, heightTicks: bottom - top,
      });
      return assembly === section.assembly ? section : { ...section, assembly };
    }
    const solution = section.axis === 'x' ? x : y;
    const origin = section.axis === 'x' ? left : top;
    const dividers = section.dividers.map(divider => {
      const offsetTicks = solution.dividers.get(divider.id)! - origin;
      return offsetTicks === divider.offsetTicks ? divider : { ...divider, offsetTicks };
    });
    const children = section.children.map(rebuild);
    const sameDividers = dividers.every((divider, index) => divider === section.dividers[index]);
    const sameChildren = children.every((child, index) => child === section.children[index]);
    if (sameDividers && sameChildren) return section;
    return { ...section, dividers: sameDividers ? section.dividers : dividers, children: sameChildren ? section.children : children };
  }

  return { ...design, root: rebuild(design.root), extent: request.extent, alignmentGroups: groups };
}

function solveAxis(
  axis: Axis, design: DesignV2, request: LayoutRequest, geometry: LayoutGeometry, groups: readonly AlignmentGroup[],
): AxisSolution {
  const span = spanOn(request.extent, axis);
  const oldSpan = spanOn(design.extent, axis);
  const original = new Map(geometry.dividers.filter(item => item.axis === axis).map(item => [item.id, item.coordinateTicks]));
  const unchangedGroups = groups === design.alignmentGroups ||
    (groups.filter(group => group.axis === axis).every(group => design.alignmentGroups.includes(group)) &&
     design.alignmentGroups.filter(group => group.axis === axis).every(group => groups.includes(group)));
  if (span === oldSpan && unchangedGroups &&
      ![...(request.dividerPositions?.keys() ?? [])].some(id => original.has(id)) &&
      !request.sectionEdges?.some(pin => pin.axis === axis)) {
    return {
      dividers: original,
      sections: new Map(geometry.sections.map(({ id, bounds }) => {
        const start = axis === 'x' ? bounds.leftTicks : bounds.topTicks;
        return [id, [start, start + spanOn(bounds, axis)]];
      })),
    };
  }

  const nodes = new Map<Id, number>();
  const sections = new Map<Id, Edges>();
  const equalities: CoordinateDifference[] = [{ from: 0, to: 1, distance: span }];
  const minimums: CoordinateDifference[] = [];
  const preferences: CoordinatePreference[] = [];
  const related = new Set<Id>();
  const guess = [0, span];

  function visit(section: Section, edges: Edges, oldEdges: Edges): void {
    sections.set(section.id, edges);
    const [start, end] = edges;
    const [oldStart, oldEnd] = oldEdges;
    const fixed = section.fixedSpan?.[axis];
    if (fixed !== undefined) {
      equalities.push({ from: start, to: end, distance: fixed });
      related.add(section.id);
    } else {
      minimums.push({ from: start, to: end, distance: 1 });
    }

    if (section.kind === 'leaf') return;
    if (section.axis !== axis) {
      for (const child of section.children) visit(child, edges, oldEdges);
      return;
    }
    const length = oldEnd - oldStart;
    const dividerNodes = section.dividers.map(divider => {
      const node = guess.length;
      guess.push(scaleOffsetTicks(original.get(divider.id)!, oldSpan, span));
      nodes.set(divider.id, node);
      preferences.push({
        denominator: length,
        terms: [
          { index: node, coefficient: length },
          { index: start, coefficient: divider.offsetTicks - length },
          { index: end, coefficient: -divider.offsetTicks },
        ],
      });
      return node;
    });
    const newCuts = [start, ...dividerNodes, end];
    const oldCuts = [oldStart, ...section.dividers.map(divider => oldStart + divider.offsetTicks), oldEnd];
    section.children.forEach((child, index) => visit(child, [newCuts[index], newCuts[index + 1]], [oldCuts[index], oldCuts[index + 1]]));
  }

  visit(design.root, [0, 1], [0, oldSpan]);
  for (const group of groups) {
    if (group.axis !== axis) continue;
    const anchor = nodes.get(group.dividerIds[0]);
    if (anchor === undefined) throw new DesignError('INVALID_ALIGNMENT', group.id);
    group.dividerIds.forEach(id => {
      const node = nodes.get(id);
      if (node === undefined) throw new DesignError('INVALID_ALIGNMENT', group.id);
      equalities.push({ from: anchor, to: node, distance: 0 });
      related.add(id);
    });
  }
  for (const [id, atTicks] of request.dividerPositions ?? []) {
    const node = nodes.get(id);
    if (node === undefined) continue;
    equalities.push({ from: 0, to: node, distance: atTicks });
    related.add(id);
  }
  for (const pin of request.sectionEdges ?? []) {
    if (pin.axis !== axis) continue;
    const edges = sections.get(pin.sectionId);
    if (!edges) throw new DesignError('INVALID_RESIZE_TARGET', pin.sectionId);
    equalities.push({ from: 0, to: edges[pin.edge === 'near' ? 0 : 1], distance: pin.atTicks });
    related.add(pin.sectionId);
  }

  const values = solveCoordinates({ span, guess, equalities, minimums, preferences });
  if (!values) throw new DesignError('CONSTRAINT_CONFLICT', request.subjectId, [...related].sort());
  return {
    dividers: new Map([...nodes].map(([id, node]) => [id, values[node]])),
    sections: new Map([...sections].map(([id, [start, end]]) => [id, [values[start], values[end]]])),
  };
}
