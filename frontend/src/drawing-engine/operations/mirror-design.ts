import { validateDesign } from '../constraints/validate-design';
import { spanOn } from '../geometry/derive-layout';
import type { Assembly, Panel, PanelPlacement } from '../model/assemblies';
import { DesignError } from '../model/design-error';
import type { Axis, DesignV2, Extent, Section, Ticks } from '../model/design-v2';

type Edge = 'left' | 'right' | 'top' | 'bottom';

function mirrorEdge(edge: Edge, axis: Axis): Edge {
  if (axis === 'x') return edge === 'left' ? 'right' : edge === 'right' ? 'left' : edge;
  return edge === 'top' ? 'bottom' : edge === 'bottom' ? 'top' : edge;
}

function mirrorPanel<P extends Panel>(panel: P, axis: Axis, reflectDirection: boolean): P {
  switch (panel.kind) {
    case 'fixed': return panel;
    case 'hinged': return { ...panel, hingeEdge: mirrorEdge(panel.hingeEdge, axis) };
    case 'tilt': return { ...panel, pivotEdge: mirrorEdge(panel.pivotEdge, axis) };
    case 'tiltTurn': return {
      ...panel, hingeEdge: mirrorEdge(panel.hingeEdge, axis), tiltPivotEdge: mirrorEdge(panel.tiltPivotEdge, axis),
    };
    case 'sliding':
      if (!reflectDirection || panel.direction === 'both') return panel;
      return { ...panel, direction: panel.direction === 'positive' ? 'negative' : 'positive' };
  }
}

function mirrorAssembly(assembly: Assembly, axis: Axis, extent: Extent): Assembly {
  if (assembly.kind === 'fixed') return assembly;
  const reflect = assembly.axis === axis;
  const span = spanOn(extent, assembly.axis);
  function placements<P extends Panel>(panels: readonly PanelPlacement<P>[]): PanelPlacement<P>[] {
    const result = (reflect ? [...panels].reverse() : panels).map(item => ({
      ...item,
      panel: mirrorPanel(item.panel, axis, reflect),
      startTicks: reflect ? span - item.endTicks : item.startTicks,
      endTicks: reflect ? span - item.startTicks : item.endTicks,
    }));
    return reflect ? result.sort((a, b) => a.startTicks - b.startTicks) : result;
  }

  return assembly.kind === 'swing'
    ? { ...assembly, panels: placements(assembly.panels),
        ...(reflect && assembly.foldSide ? { foldSide: assembly.foldSide === 'left' ? 'right' as const : 'left' as const } : {}) }
    : { ...assembly, panels: placements(assembly.panels) };
}

/** Reflects physical geometry and opening directions in the selected frame axis. */
export function mirrorDesign(design: DesignV2, axis: Axis) {
  try {
    const geometry = validateDesign(design);
    if (axis !== 'x' && axis !== 'y') throw new DesignError('INVALID_CONTRACT');
    const bounds = new Map(geometry.sections.map(item => [item.id, item.bounds]));

    function visit(section: Section): Section {
      const extent = bounds.get(section.id)!;
      if (section.kind === 'leaf') {
        return section.assembly ? { ...section, assembly: mirrorAssembly(section.assembly, axis, extent) } : section;
      }
      const children = section.children.map(visit);
      if (section.axis !== axis) return { ...section, children };
      const span: Ticks = spanOn(extent, axis);
      return {
        ...section,
        children: children.reverse(),
        dividers: [...section.dividers].reverse().map(divider => ({ ...divider, offsetTicks: span - divider.offsetTicks })),
      };
    }

    const result = { ...design, root: visit(design.root) };
    validateDesign(result);
    return { kind: 'applied', design: result } as const;
  } catch (error) {
    if (error instanceof DesignError) return { kind: 'rejected', error } as const;
    throw error;
  }
}
