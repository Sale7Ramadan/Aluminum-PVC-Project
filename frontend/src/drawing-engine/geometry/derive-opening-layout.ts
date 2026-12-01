// الهدف: اشتقاق الحدود الاسمية للألواح والدرف ومساراتها من هندسة الخانات.
// Purpose: Derive nominal panel and sash bounds and track order from section geometry.

import type { Panel } from '../model/assemblies';
import { DesignError } from '../model/design-error';
import type { Axis, Id, Section } from '../model/design-v2';
import { sectionsIn } from '../model/section-tree';
import type { Bounds, LayoutGeometry } from './derive-layout';

export interface OpeningPanelGeometry {
  readonly panel: Panel;
  readonly bounds: Bounds;
  readonly trackIndex: number | null;
}

export interface OpeningGeometry {
  readonly sectionId: Id;
  readonly assemblyId: Id;
  readonly axis: Axis | null;
  readonly panels: readonly OpeningPanelGeometry[];
}

/** The root and geometry come from the same validated design snapshot. */
export function deriveOpeningLayout(root: Section, geometry: LayoutGeometry): OpeningGeometry[] {
  const byId = new Map(geometry.sections.map(section => [section.id, section.bounds]));
  const openings: OpeningGeometry[] = [];

  for (const section of sectionsIn(root)) {
    if (section.kind !== 'leaf' || !section.assembly) continue;
    const { assembly } = section;
    const bounds = byId.get(section.id);
    if (!bounds) throw new DesignError('INVALID_ASSEMBLY', section.id);

    if (assembly.kind === 'fixed') {
      openings.push({
        sectionId: section.id, assemblyId: assembly.id, axis: null,
        panels: [{ panel: assembly.panel, bounds, trackIndex: null }],
      });
      continue;
    }

    const { axis } = assembly;
    const tracks = assembly.kind === 'sliding' ? new Map(assembly.tracks.map(({ id }, index) => [id, index])) : undefined;
    const panels = assembly.panels.map(({ panel, startTicks, endTicks }) => ({
      panel,
      bounds: axis === 'x'
        ? { ...bounds, leftTicks: bounds.leftTicks + startTicks, widthTicks: endTicks - startTicks }
        : { ...bounds, topTicks: bounds.topTicks + startTicks, heightTicks: endTicks - startTicks },
      trackIndex: 'trackId' in panel && panel.trackId !== undefined ? tracks?.get(panel.trackId) ?? null : null,
    }));
    openings.push({ sectionId: section.id, assemblyId: assembly.id, axis, panels });
  }
  return openings;
}
