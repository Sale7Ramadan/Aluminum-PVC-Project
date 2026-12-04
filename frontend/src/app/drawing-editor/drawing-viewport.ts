// الهدف: حساب تكبير مساحة الرسم وإزاحتها ضمن حدود SVG من دون تعديل التصميم.
// Purpose: Calculate bounded SVG zoom and pan independently of the drawing design.

import { DRAWING_HEIGHT, DRAWING_WIDTH } from './drawing-svg-view-model';

export interface ViewportPoint { readonly x: number; readonly y: number }
export interface ViewportSize { readonly width: number; readonly height: number }
export interface DrawingViewport extends ViewportPoint { readonly zoom: number }

export const INITIAL_VIEWPORT: DrawingViewport = { x: 0, y: 0, zoom: 1 };
export const MAX_VIEWPORT_ZOOM = 4;
export const VIEWPORT_CENTER: ViewportPoint = { x: .5, y: .5 };

export function viewportBox(view: DrawingViewport) {
  return { x: view.x, y: view.y, width: DRAWING_WIDTH / view.zoom, height: DRAWING_HEIGHT / view.zoom };
}

/** Move the drawing point under one viewport fraction to another, optionally changing zoom. */
export function reframeViewport(
  view: DrawingViewport, requestedZoom: number, from: ViewportPoint = VIEWPORT_CENTER, to: ViewportPoint = from,
): DrawingViewport {
  const zoom = clamp(requestedZoom, 1, MAX_VIEWPORT_ZOOM);
  if (zoom === view.zoom && from.x === to.x && from.y === to.y) return view;
  const box = viewportBox(view);
  const width = DRAWING_WIDTH / zoom;
  const height = DRAWING_HEIGHT / zoom;
  const x = clamp(box.x + from.x * box.width - to.x * width, 0, DRAWING_WIDTH - width);
  const y = clamp(box.y + from.y * box.height - to.y * height, 0, DRAWING_HEIGHT - height);
  return zoom === view.zoom && x === view.x && y === view.y ? view : { x, y, zoom };
}

export function viewFraction(view: DrawingViewport, point: ViewportPoint): ViewportPoint {
  const box = viewportBox(view);
  return { x: (point.x - box.x) / box.width, y: (point.y - box.y) / box.height };
}

interface GripLine { readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number }

/** A partially visible divider can be grabbed at the center of its visible segment. */
export function visibleDividerGrip(view: DrawingViewport, line: GripLine): ViewportPoint | null {
  const box = viewportBox(view);
  const left = Math.max(box.x, Math.min(line.x1, line.x2));
  const right = Math.min(box.x + box.width, Math.max(line.x1, line.x2));
  const top = Math.max(box.y, Math.min(line.y1, line.y2));
  const bottom = Math.min(box.y + box.height, Math.max(line.y1, line.y2));
  if (right < left || bottom < top) return null;
  return { x: (left + right) / 2, y: (top + bottom) / 2 };
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}
