// الهدف: تجهيز حدود الرسم والتحديد في SVG وتنسيق القياسات الاسمية بالسنتيمتر.
// Purpose: Project drawing and selection geometry onto SVG and format nominal dimensions.

import type { Bounds, DividerGeometry, LayoutGeometry, SectionGeometry } from '../../drawing-engine/geometry/derive-layout';
import type { OpeningGeometry } from '../../drawing-engine/geometry/derive-opening-layout';
import { TICKS_PER_CM } from '../../drawing-engine/geometry/units';
import { projectOpening } from './drawing-opening-view-model';
import { createDrawingTargets } from './drawing-selection';

export const DRAWING_WIDTH = 720;
export const DRAWING_HEIGHT = 464;
const FRAME_AREA = { x: 50, y: 36, width: 570, height: 320 };

const compact = new Intl.NumberFormat('ar-SY-u-nu-arab', { maximumFractionDigits: 2, useGrouping: false });
const precise = new Intl.NumberFormat('ar-SY-u-nu-arab', { maximumFractionDigits: 6, useGrouping: false });

export function centimetres(ticks: number, exact = false): string {
  const formatter = exact || (ticks > 0 && ticks < TICKS_PER_CM / 200) ? precise : compact;
  return formatter.format(ticks / TICKS_PER_CM);
}

export function createDrawingSvgView(geometry: LayoutGeometry, openings: readonly OpeningGeometry[] = []) {
  const { id, bounds: outer } = geometry.sections[0];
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

  const leaves = geometry.sections.filter(section => section.kind === 'leaf');
  const bySection = new Map(openings.map(opening => [opening.sectionId, opening]));
  const dividers = geometry.dividers.map(divider => {
    const { id, axis, coordinateTicks, startTicks, endTicks } = divider;
    const profile = dividerProfile(divider, leaves, scale);
    if (axis === 'x') {
      const x = projectX(coordinateTicks);
      return { id, profile, x1: x, y1: projectY(startTicks), x2: x, y2: projectY(endTicks) };
    }
    const y = projectY(coordinateTicks);
    return { id, profile, x1: projectX(startTicks), y1: y, x2: projectX(endTicks), y2: y };
  });

  const sections = leaves.map(({ id, bounds }, index) => {
    const box = projectBounds(bounds);
    const opening = bySection.get(id);
    return {
      id,
      number: compact.format(index + 1),
      ...box,
      opening: opening ? projectOpening(opening, projectBounds) : null,
      centerX: box.x + box.width / 2,
      centerY: box.y + box.height / 2,
      label: `${centimetres(bounds.widthTicks)} × ${centimetres(bounds.heightTicks)}`,
      widthCm: centimetres(bounds.widthTicks, true),
      heightCm: centimetres(bounds.heightTicks, true),
    };
  });

  const frame = { x, y, width, height, right, bottom, profile: 16 };
  return {
    frame,
    targets: createDrawingTargets(id, frame, sections, dividers),
    dividers,
    sections,
    widthDimension: { x: x + width / 2, y: bottom + 28, text: centimetres(outer.widthTicks) },
    heightDimension: { x: right + 28, y: y + height / 2, text: centimetres(outer.heightTicks) },
  };
}

/** Limits each painted cut so its neighboring narrow panes remain visible. */
function dividerProfile(divider: DividerGeometry, leaves: readonly SectionGeometry[], scale: number): number {
  const vertical = divider.axis === 'x';
  let width = 11;
  for (const { bounds } of leaves) {
    const near = vertical ? bounds.leftTicks : bounds.topTicks;
    const span = vertical ? bounds.widthTicks : bounds.heightTicks;
    if (near !== divider.coordinateTicks && near + span !== divider.coordinateTicks) continue;
    const along = vertical ? bounds.topTicks : bounds.leftTicks;
    const end = along + (vertical ? bounds.heightTicks : bounds.widthTicks);
    if (along < divider.endTicks && end > divider.startTicks) width = Math.min(width, span * scale * .34);
  }
  return width;
}

/** Fits measurements in the lower part of configured panels and centers empty sections. */
export function fitsDrawingLabel(
  section: { width: number; height: number; label: string; opening?: unknown }, fontSize: number,
): boolean {
  const lineSpace = section.opening ? 3.65 : 2.4;
  return section.width >= (section.label.length * .69 + 2.25) * fontSize && section.height >= lineSpace * fontSize;
}
