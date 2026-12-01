// الهدف: إسقاط هندسة المحرّك على لوحة العرض وتجهيز تسميات القياس بالسنتيمتر.
// Purpose: Project derived engine geometry onto the drawing board and format dimensions in centimetres.

import type { Bounds, LayoutGeometry } from '../../drawing-engine/geometry/derive-layout';
import { TICKS_PER_CM } from '../../drawing-engine/geometry/units';

export const DRAWING_WIDTH = 720;
export const DRAWING_HEIGHT = 464;
const FRAME_AREA = { x: 50, y: 36, width: 570, height: 320 };

const compact = new Intl.NumberFormat('ar-SY-u-nu-arab', { maximumFractionDigits: 2, useGrouping: false });
const precise = new Intl.NumberFormat('ar-SY-u-nu-arab', { maximumFractionDigits: 6, useGrouping: false });

function centimetres(ticks: number, exact = false): string {
  const formatter = exact || (ticks > 0 && ticks < TICKS_PER_CM / 200) ? precise : compact;
  return formatter.format(ticks / TICKS_PER_CM);
}

export function createDrawingSvgView(geometry: LayoutGeometry) {
  const { bounds: outer } = geometry.sections[0];
  const scale = Math.min(FRAME_AREA.width / outer.widthTicks, FRAME_AREA.height / outer.heightTicks);
  const width = outer.widthTicks * scale;
  const height = outer.heightTicks * scale;
  const x = FRAME_AREA.x + (FRAME_AREA.width - width) / 2;
  const y = FRAME_AREA.y + (FRAME_AREA.height - height) / 2;
  const right = x + width;
  const bottom = y + height;
  const projectX = (ticks: number) => x + (ticks - outer.leftTicks) * scale;
  const projectY = (ticks: number) => y + (ticks - outer.topTicks) * scale;

  function projectBounds(bounds: Bounds) {
    return {
      x: projectX(bounds.leftTicks),
      y: projectY(bounds.topTicks),
      width: bounds.widthTicks * scale,
      height: bounds.heightTicks * scale,
    };
  }

  const dividers = geometry.dividers.map(({ id, axis, coordinateTicks, startTicks, endTicks }) => {
    if (axis === 'x') {
      const x = projectX(coordinateTicks);
      return { id, x1: x, y1: projectY(startTicks), x2: x, y2: projectY(endTicks) };
    }
    const y = projectY(coordinateTicks);
    return { id, x1: projectX(startTicks), y1: y, x2: projectX(endTicks), y2: y };
  });

  const sections = geometry.sections.filter(section => section.kind === 'leaf').map(({ id, bounds }, index) => {
    const box = projectBounds(bounds);
    return {
      id,
      number: compact.format(index + 1),
      ...box,
      centerX: box.x + box.width / 2,
      centerY: box.y + box.height / 2,
      label: `${centimetres(bounds.widthTicks)} × ${centimetres(bounds.heightTicks)}`,
      widthCm: centimetres(bounds.widthTicks, true),
      heightCm: centimetres(bounds.heightTicks, true),
    };
  });

  return {
    frame: { x, y, width, height, right, bottom },
    dividers,
    sections,
    widthDimension: { x: x + width / 2, y: bottom + 28, text: centimetres(outer.widthTicks) },
    heightDimension: { x: right + 28, y: y + height / 2, text: centimetres(outer.heightTicks) },
  };
}

/** Keeps measurement text clear of dividers as the board scales with the viewport. */
export function fitsDrawingLabel(section: { width: number; height: number; label: string }, fontSize: number): boolean {
  const padding = fontSize * 0.7;
  return section.width >= (section.label.length * 0.7 + 2) * fontSize &&
    section.height >= fontSize + 2 * padding;
}
