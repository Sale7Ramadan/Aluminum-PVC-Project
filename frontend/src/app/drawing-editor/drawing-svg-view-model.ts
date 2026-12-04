// الهدف: تجهيز حدود الرسم والتحديد في SVG وتنسيق القياسات الاسمية بالسنتيمتر.
// Purpose: Project drawing and selection geometry onto SVG and format nominal dimensions.

import type { Bounds, DividerGeometry, LayoutGeometry, SectionGeometry } from '../../drawing-engine/geometry/derive-layout';
import type { OpeningGeometry } from '../../drawing-engine/geometry/derive-opening-layout';
import type { DrawingDimensionField } from './drawing-dimension-edit';
import { centimetres } from './drawing-measure-input';
import { projectOpening } from './drawing-opening-view-model';
import { createDrawingTargets } from './drawing-selection';
import type { DrawingSelection } from './drawing-selection';

export const DRAWING_WIDTH = 720;
export const DRAWING_HEIGHT = 464;
const FRAME_AREA = { x: 50, y: 36, width: 570, height: 320 };
const MIN_MEASUREMENT_HIT_PX = 44;

export interface DrawingMeasurementTarget {
  readonly key: string;
  readonly target: DrawingSelection;
  readonly fields: readonly DrawingDimensionField[];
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
      number: String(index + 1),
      ...box,
      opening: opening ? projectOpening(opening, projectBounds) : null,
      centerX: box.x + box.width / 2,
      centerY: box.y + box.height / 2,
      labelY: box.y + box.height * (opening ? .79 : .5),
      label: `${centimetres(bounds.widthTicks)} × ${centimetres(bounds.heightTicks)}`,
      widthCm: centimetres(bounds.widthTicks),
      heightCm: centimetres(bounds.heightTicks),
    };
  });

  const frame = { x, y, width, height, right, bottom, profile: 16 };
  // Leaves remain the first pointer targets. Compound sections can be selected from the inspector.
  const compounds = geometry.sections.filter(section => section.kind === 'split' && section.id !== id)
    .map(section => ({ id: section.id, ...projectBounds(section.bounds) }));
  return {
    frame,
    targets: createDrawingTargets(id, frame, [...sections, ...compounds], dividers),
    dividers,
    sections,
    widthDimension: { x: x + width / 2, y: bottom + 28, textY: bottom + 53, text: centimetres(outer.widthTicks) },
    heightDimension: { x: right + 28, y: y + height / 2, textX: right + 53, text: centimetres(outer.heightTicks) },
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

/** Keep the keyboard and pointer targets aligned with the visible SVG labels. */
export function drawingMeasurementButtons(
  scene: ReturnType<typeof createDrawingSvgView>, fontSize: number,
  view: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  cssWidth: number,
) {
  const { widthDimension, heightDimension } = scene;
  const frame = { kind: 'frame', id: scene.targets.frame.id } as const;
  const candidates = [
    { key: 'frame-width', target: frame, fields: ['width'] as const,
      x: widthDimension.x, y: widthDimension.textY, vertical: false, text: widthDimension.text,
      label: 'تعديل عرض الإطار، ' + widthDimension.text + ' سم' },
    { key: 'frame-height', target: frame, fields: ['height'] as const,
      x: heightDimension.textX, y: heightDimension.y, vertical: true, text: heightDimension.text,
      label: 'تعديل ارتفاع الإطار، ' + heightDimension.text + ' سم' },
    ...scene.sections.filter(section => fitsDrawingLabel(section, fontSize)).map(section => ({
      key: 'section-' + section.id, target: { kind: 'section' as const, id: section.id }, fields: ['width', 'height'] as const,
      x: section.centerX, y: section.labelY, vertical: false, text: section.label,
      label: 'تعديل قياسات الخانة ' + section.number + '، العرض ' + section.widthCm + ' سم، الارتفاع ' + section.heightCm + ' سم',
    })),
  ];
  const scale = cssWidth / view.width;
  return candidates.flatMap(({ x, y, vertical, text, ...candidate }) => {
    const left = (x - view.x) / view.width;
    const top = (y - view.y) / view.height;
    if (left < 0 || left > 1 || top < 0 || top > 1) return [];
    const length = Math.max(MIN_MEASUREMENT_HIT_PX, (text.length + 3) * fontSize * scale * .69);
    return [{
      ...candidate, left: left * 100, top: top * 100,
      width: vertical ? MIN_MEASUREMENT_HIT_PX : length,
      height: vertical ? length : MIN_MEASUREMENT_HIT_PX,
    }];
  });
}
