import type { Assembly, Panel, PanelPlacement } from '../model/assemblies';
import { DesignError } from '../model/design-error';
import type { Extent, Ticks } from '../model/design-v2';
import { spanOn } from './derive-layout';
import { scaleOffsetTicks } from './units';

/** Resizes closed panel placements while preserving their shared edges and overlaps. */
export function resizeAssembly(assembly: Assembly, previous: Extent, next: Extent): Assembly {
  if (assembly.kind === 'fixed') return assembly;
  const oldSpan = spanOn(previous, assembly.axis);
  const newSpan = spanOn(next, assembly.axis);
  if (oldSpan === newSpan) return assembly;

  const coordinates = new Map<Ticks, Ticks>();
  const scale = (position: Ticks): Ticks => {
    const saved = coordinates.get(position);
    if (saved !== undefined) return saved;
    const scaled = scaleOffsetTicks(position, oldSpan, newSpan);
    coordinates.set(position, scaled);
    return scaled;
  };

  function resizePanels<P extends Panel>(panels: readonly PanelPlacement<P>[]): PanelPlacement<P>[] {
    const previousEnds = new Map<Ticks, Ticks>();
    return panels.map(placement => {
      const startTicks = scale(placement.startTicks);
      const endTicks = scale(placement.endTicks);
      const endedAtStart = previousEnds.get(startTicks);
      if (startTicks >= endTicks || (endedAtStart !== undefined && endedAtStart > placement.startTicks)) {
        throw new DesignError('INVALID_ASSEMBLY', placement.panel.id);
      }
      previousEnds.set(endTicks, Math.max(previousEnds.get(endTicks) ?? 0, placement.endTicks));
      return { ...placement, startTicks, endTicks };
    });
  }

  return assembly.kind === 'swing'
    ? { ...assembly, panels: resizePanels(assembly.panels) }
    : { ...assembly, panels: resizePanels(assembly.panels) };
}
