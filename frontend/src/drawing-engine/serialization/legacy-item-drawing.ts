// الهدف: تجهيز رسم قطعة محفوظة لجلسة التحرير مع الحفاظ على القياسات والقواطع الأصلية.
// Purpose: Prepare a saved item's drawing for editing while preserving its exact dimensions and dividers.

import { validateDesign } from '../constraints/validate-design';
import type { AlignmentGroup, Axis, DesignV2, Id, LeafSection, Section, Ticks } from '../model/design-v2';
import { readLayout } from './layout-codec';
import type { LegacyExtent } from './layout-codec';

export function readItemDrawing(json: string, extent: LegacyExtent) {
  const saved = readLayout(json, extent);
  if (saved.schemaVersion === 2) return { design: saved.design, geometry: saved.geometry };

  const { verticalDividersTicks: vertical, horizontalDividersTicks: horizontal } = saved;
  // Put the axis with fewer cuts at the root to fit the grid into the fewest section nodes.
  const horizontalAtRoot = horizontal.length > 0 && (vertical.length === 0 || horizontal.length < vertical.length);
  const outerAxis = horizontalAtRoot ? 'y' : 'x';
  const innerAxis = horizontalAtRoot ? 'x' : 'y';
  const outer = horizontalAtRoot ? horizontal : vertical;
  const inner = horizontalAtRoot ? vertical : horizontal;
  const root = createSection('frame', outerAxis, outer, id => createSection(id, innerAxis, inner));

  const alignmentGroups: AlignmentGroup[] = root.kind === 'split' ? inner.map((_, index) => ({
    id: `full-span-${innerAxis}-${index + 1}`,
    axis: innerAxis,
    dividerIds: root.children.map(child => dividerId(child.id, index)),
    source: 'fullSpan',
  })) : [];

  const design: DesignV2 = {
    schemaVersion: 2,
    unit: 'mm',
    kind: 'window',
    extent: saved.extent,
    root,
    alignmentGroups,
  };
  return { design, geometry: validateDesign(design) };
}

function createSection(
  id: Id,
  axis: Axis,
  offsets: readonly Ticks[],
  createChild: (id: Id) => Section = createLeaf,
): Section {
  if (offsets.length === 0) return createLeaf(id);
  return {
    id,
    kind: 'split',
    axis,
    dividers: offsets.map((offsetTicks, index) => ({ id: dividerId(id, index), offsetTicks })),
    children: Array.from({ length: offsets.length + 1 }, (_, index) => createChild(`${id}-section-${index + 1}`)),
  };
}

function createLeaf(id: Id): LeafSection {
  return { id, kind: 'leaf', assembly: null };
}

function dividerId(sectionId: Id, index: number): Id {
  return `${sectionId}-divider-${index + 1}`;
}
