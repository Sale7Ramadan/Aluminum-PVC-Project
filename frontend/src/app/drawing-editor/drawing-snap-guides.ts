// الهدف: تجهيز أدلة المحاذاة المؤقتة من لقطة السحب وإسقاط الدليل المقبول على SVG.
// Purpose: Collect temporary alignment guides from the drag snapshot and project an accepted guide onto SVG.

import { deriveLayout } from '../../drawing-engine/geometry/derive-layout';
import type { Axis, DesignV2, Id, Ticks } from '../../drawing-engine/model/design-v2';
import type { SnapDividerCommand } from '../../drawing-engine/operations/snap-divider';
import type { DragProjection } from './drawing-drag-pointer';

export interface DrawingSnapGuide {
  readonly id: Id;
  readonly axis: Axis;
  readonly atTicks: Ticks;
}

interface DrawingSnapGuides {
  readonly axis: Axis;
  readonly targets: SnapDividerCommand['targets'];
}

export function collectDrawingSnapGuides(design: DesignV2, dividerId: Id): DrawingSnapGuides | null {
  const { dividers } = deriveLayout(design);
  const active = dividers.find(divider => divider.id === dividerId);
  if (!active) return null;

  const group = design.alignmentGroups.find(group => group.dividerIds.includes(dividerId));
  const moving = new Set(group?.dividerIds ?? [dividerId]);
  const targets = dividers
    .filter(divider => divider.axis === active.axis && !moving.has(divider.id))
    .map(({ id, coordinateTicks }) => ({ id, kind: 'guide' as const, atTicks: coordinateTicks }));
  return { axis: active.axis, targets };
}

export function projectDrawingSnapGuide(guide: DrawingSnapGuide, { frame, extent }: DragProjection) {
  if (guide.axis === 'x') {
    const x = frame.x + guide.atTicks * frame.width / extent.widthTicks;
    return { id: guide.id, x1: x, y1: frame.y, x2: x, y2: frame.y + frame.height };
  }

  const y = frame.y + guide.atTicks * frame.height / extent.heightTicks;
  return { id: guide.id, x1: frame.x, y1: y, x2: frame.x + frame.width, y2: y };
}
