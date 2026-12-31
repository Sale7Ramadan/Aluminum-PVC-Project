// الهدف: تجهيز حدود الرسم والتحديد في SVG وتنسيق القياسات الاسمية بالسنتيمتر.
// Purpose: Project drawing and selection geometry onto SVG and format nominal dimensions.

import { faceWidth } from './drawing-systems';
import type { DisplayFinish } from './drawing-systems';
import type { Bounds, DividerGeometry, LayoutGeometry, SectionGeometry } from '../../drawing-engine/geometry/derive-layout';
import type { OpeningGeometry } from '../../drawing-engine/geometry/derive-opening-layout';
import type { DrawingDimensionField } from './drawing-dimension-edit';
import { centimetres } from './drawing-measure-input';
import { projectOpening } from './drawing-opening-view-model';
import { createDrawingTargets } from './drawing-selection';
import type { DrawingSelection } from './drawing-selection';

export { planPS50 } from './drawing-cut-plan';
export { dimensionAxes } from './drawing-axes';

export const DRAWING_WIDTH = 720;
export const DRAWING_HEIGHT = 464;
const FRAME_AREA = { x: 83, y: 79, width: 550, height: 300 };
const MIN_MEASUREMENT_HIT_PX = 44;
const DIVIDER_BADGE_GAP_PX = MIN_MEASUREMENT_HIT_PX / 2 + 8;

export interface DrawingMeasurementTarget {
  readonly key: string;
  readonly target: DrawingSelection;
  readonly fields: readonly DrawingDimensionField[];
}

interface MeasurementViewport {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface MeasurementButtonBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export function createDrawingSvgView(geometry: LayoutGeometry, openings: readonly OpeningGeometry[] = [], parts = new Map<string, DisplayFinish>()) {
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
    const profile = dividerProfile(divider, leaves, scale, parts.get(id));
    const positionCm = centimetres(coordinateTicks);
    if (axis === 'x') {
      const x = projectX(coordinateTicks);
      return { id, axis, positionCm, profile, x1: x, y1: projectY(startTicks), x2: x, y2: projectY(endTicks) };
    }
    const y = projectY(coordinateTicks);
    return { id, axis, positionCm, profile, x1: projectX(startTicks), y1: y, x2: projectX(endTicks), y2: y };
  });

  const sections = leaves.map(({ id, bounds }, index) => {
    const box = projectBounds(bounds);
    const opening = bySection.get(id);
    return {
      id,
      number: String(index + 1),
      ...box,
      opening: opening ? projectOpening(opening, projectBounds, parts) : null,
      centerX: box.x + box.width / 2,
      centerY: box.y + box.height / 2,
      labelY: box.y + box.height * (opening?.panels.some(item => item.panel.kind !== 'fixed') ? .79 : .5),
      label: `${centimetres(bounds.widthTicks)} × ${centimetres(bounds.heightTicks)}`,
      widthCm: centimetres(bounds.widthTicks),
      heightCm: centimetres(bounds.heightTicks),
    };
  });

  const frame = { x, y, width, height, right, bottom, profile: faceWidth(parts.get(id)?.profile,16,parts.get(id)?.faceMm) };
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
function dividerProfile(divider: DividerGeometry, leaves: readonly SectionGeometry[], scale: number, part?: DisplayFinish): number {
  const vertical = divider.axis === 'x';
  let width = faceWidth(part?.profile,11,part?.faceMm);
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
  view: MeasurementViewport, cssWidth: number,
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

type ProjectedDivider = ReturnType<typeof createDrawingSvgView>['dividers'][number];

/** Place the position control clear of the grip, other measurements, and divider lines when room permits. */
export function drawingDividerPositionButton(
  divider: ProjectedDivider,
  grip: { readonly x: number; readonly y: number },
  view: MeasurementViewport, cssWidth: number, fontSize: number,
  obstacles: { readonly measurements?: readonly MeasurementButtonBox[]; readonly dividers?: readonly ProjectedDivider[] } = {},
) {
  const scale = cssWidth / view.width;
  const cssHeight = view.height * scale;
  const gripX = (grip.x - view.x) * scale;
  const gripY = (grip.y - view.y) * scale;
  const text = divider.positionCm;
  const width = Math.min(cssWidth, Math.max(64, (text.length + 3) * fontSize * scale * .69 + 16));
  const height = MIN_MEASUREMENT_HIT_PX;
  const dx = (width / 2 + DIVIDER_BADGE_GAP_PX) * (gripX <= cssWidth / 2 ? 1 : -1);
  const dy = (height / 2 + DIVIDER_BADGE_GAP_PX) * (gripY <= cssHeight / 2 ? 1 : -1);
  const beside = [[dx, 0], [-dx, 0], [dx, dy], [-dx, dy], [dx, -dy], [-dx, -dy]];
  const stacked = [[0, dy], [0, -dy]];
  const offsets = divider.axis === 'x' ? [...beside, ...stacked] : [...stacked, ...beside];
  const positions = offsets.map(([offsetX, offsetY]) => ({
    x: Math.max(width / 2, Math.min(gripX + offsetX, cssWidth - width / 2)),
    y: Math.max(height / 2, Math.min(gripY + offsetY, cssHeight - height / 2)),
  }));
  function overlaps(position: { x: number; y: number }, x: number, y: number, w: number, h: number): boolean {
    return Math.abs(position.x - x) < (width + w) / 2 && Math.abs(position.y - y) < (height + h) / 2;
  }
  const cuts = (obstacles.dividers ?? []).map(cut => ({
    x: ((cut.x1 + cut.x2) / 2 - view.x) * scale,
    y: ((cut.y1 + cut.y2) / 2 - view.y) * scale,
    width: (Math.abs(cut.x2 - cut.x1) + cut.profile) * scale + 8,
    height: (Math.abs(cut.y2 - cut.y1) + cut.profile) * scale + 8,
  }));
  const clearOfGrip = positions.filter(position => !overlaps(position, gripX, gripY, MIN_MEASUREMENT_HIT_PX, MIN_MEASUREMENT_HIT_PX));
  const clearOfCuts = clearOfGrip.filter(position => cuts.every(cut => !overlaps(position, cut.x, cut.y, cut.width, cut.height)));
  const position = clearOfCuts.find(candidate => (obstacles.measurements ?? []).every(item =>
    !overlaps(candidate, item.left * cssWidth / 100, item.top * cssHeight / 100, item.width, item.height),
  )) ?? clearOfCuts[0] ?? clearOfGrip[0] ?? positions[0];
  const target: DrawingMeasurementTarget = {
    key: 'divider-' + divider.id, target: { kind: 'divider', id: divider.id }, fields: ['position'],
  };
  const label = divider.axis === 'x' ? 'تعديل موضع القاطع من يسار الإطار' : 'تعديل موضع القاطع من أعلى الإطار';
  return {
    ...target, text, label: `${label}، ${text} سم`, width, height,
    left: position.x / cssWidth * 100, top: position.y / cssHeight * 100,
  };
}

// Keep tags clear of measurements, hardware and previously placed tags.
export function drawingTags(scene: ReturnType<typeof createDrawingSvgView>, size: number, font: number) {
  const tags: { x: number; y: number; label: string; colour: string }[] = [];
  const reserved: { x: number; y: number; w: number; h: number }[] = [];
  const w = size * 1.42;
  const h = size * .68;

  function place(label: string, colour: string, x: number, y: number) {
    if (reserved.some(box => Math.abs(x - box.x) < w + box.w && Math.abs(y - box.y) < h + box.h)) {
      return false;
    }
    reserved.push({ x, y, w: w + 2, h: h + 2 });
    tags.push({ x, y, label, colour });
    return true;
  }

  for (const section of scene.sections) {
    if (fitsDrawingLabel(section, font)) {
      reserved.push({ x: section.centerX, y: section.labelY, w: font * (section.label.length * .33 + 1), h: font * .78 });
    }
    for (const panel of section.opening?.panels ?? []) {
      if (panel.handle) reserved.push({ ...panel.handle, w: 8, h: 8 });
      for (const mark of panel.marks) {
        if (mark.badge) reserved.push({ ...mark.badge, w: 8, h: 8 });
      }
    }
    if (section.width > size * 4 && section.height > size * 3) {
      place(section.number, '#173952', section.x + size * 1.9, section.y + size * 1.25);
    }
    for (const panel of section.opening?.panels ?? []) {
      const box = panel.glass;
      if (panel.kind === 'fixed' || box.width < size * 3.5 || box.height < size * 4) continue;
      for (const fraction of [.5, .7, .3]) {
        if (place('د' + panel.number, '#006955', box.x + box.width * fraction, box.y + size * .85)) break;
      }
    }
  }
  scene.dividers.forEach((bar, index) => {
    const dx = bar.x2 - bar.x1;
    const dy = bar.y2 - bar.y1;
    if (dx + dy < size * 5) return;
    for (const fraction of [.32, .68, .2, .8, .5, .88, .12]) {
      if (place('ق' + (index + 1), '#984109', bar.x1 + dx * fraction, bar.y1 + dy * fraction)) break;
    }
  });
  return tags;
}
