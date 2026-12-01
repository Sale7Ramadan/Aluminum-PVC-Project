// الهدف: تحويل حركة المؤشر إلى موضع قاطع مادي مع الحفاظ على نقطة الإمساك.
// Purpose: Turn pointer motion into a physical divider coordinate without shifting the grab point.

import type { Axis, Ticks } from '../../drawing-engine/model/design-v2';

type Position = { readonly x: number; readonly y: number };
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
