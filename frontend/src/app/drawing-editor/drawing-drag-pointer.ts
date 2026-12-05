// الهدف: تحويل حركة المؤشر وعتبة الالتقاط إلى إحداثيات مادية للقاطع.
// Purpose: Convert pointer motion and the snap threshold to physical divider coordinates.

import type { Axis, Ticks } from '../../drawing-engine/model/design-v2';
import type { DrawingDividerPlacement } from './drawing-divider-placement';

type Position = { readonly x: number; readonly y: number };
type ScreenScale = { readonly scaleX: number; readonly scaleY: number };
const SNAP_RADIUS_CSS_PX = 8;
export interface DragProjection {
  readonly frame: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly extent: { readonly widthTicks: Ticks; readonly heightTicks: Ticks };
}

export interface DividerDragAnchor {
  readonly axis: Axis;
  readonly offsetTicks: number;
  readonly pressedAt: Position;
  readonly coarse: boolean;
}

function projectedTicks(axis: Axis, point: Position, { frame, extent }: DragProjection): number {
  return axis === 'x'
    ? (point.x - frame.x) * extent.widthTicks / frame.width
    : (point.y - frame.y) * extent.heightTicks / frame.height;
}

export function dividerPlacementPosition(axis: Axis, point: Position, projection: DragProjection): Ticks {
  return Math.round(projectedTicks(axis, point, projection));
}

export function projectDividerPlacement(
  { axis, atTicks, bounds }: DrawingDividerPlacement, { frame, extent }: DragProjection,
) {
  const x = (ticks: Ticks) => frame.x + ticks * frame.width / extent.widthTicks;
  const y = (ticks: Ticks) => frame.y + ticks * frame.height / extent.heightTicks;
  return axis === 'x'
    ? { x1: x(atTicks), x2: x(atTicks), y1: y(bounds.topTicks), y2: y(bounds.topTicks + bounds.heightTicks) }
    : { x1: x(bounds.leftTicks), x2: x(bounds.leftTicks + bounds.widthTicks), y1: y(atTicks), y2: y(atTicks) };
}

export function createDividerDragAnchor(
  axis: Axis, coordinateTicks: Ticks, point: Position, pressedAt: Position, coarse: boolean, projection: DragProjection,
): DividerDragAnchor {
  return { axis, offsetTicks: projectedTicks(axis, point, projection) - coordinateTicks, pressedAt, coarse };
}

export function exceedsDividerDragThreshold(anchor: DividerDragAnchor, clientPoint: Position): boolean {
  return Math.abs(clientPoint[anchor.axis] - anchor.pressedAt[anchor.axis]) >= (anchor.coarse ? 6 : 4);
}

export function dividerDragPosition(anchor: DividerDragAnchor, point: Position, projection: DragProjection): Ticks {
  return Math.round(projectedTicks(anchor.axis, point, projection) - anchor.offsetTicks);
}

/** A screen-pixel radius stays consistent as the SVG grows or shrinks. */
export function dividerSnapTolerance(
  axis: Axis, screen: ScreenScale, { frame, extent }: DragProjection,
): Ticks {
  const ticksPerScreenPixel = axis === 'x'
    ? extent.widthTicks / (frame.width * screen.scaleX)
    : extent.heightTicks / (frame.height * screen.scaleY);
  return Math.floor(SNAP_RADIUS_CSS_PX * ticksPerScreenPixel);
}
