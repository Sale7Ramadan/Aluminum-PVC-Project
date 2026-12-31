// الهدف: تجهيز الزجاج وإطارات الدرف ورموز الحركة داخل مساحة SVG.
// Purpose: Prepare glass, sash profiles, and opening symbols in SVG display coordinates.

import type { Panel } from '../../drawing-engine/model/assemblies';
import { faceWidth } from './drawing-systems';
import type {DisplayFinish} from './drawing-systems';
import type { Axis } from '../../drawing-engine/model/design-v2';
import type { Bounds } from '../../drawing-engine/geometry/derive-layout';
import type { OpeningGeometry, OpeningPanelGeometry } from '../../drawing-engine/geometry/derive-opening-layout';

export interface DrawingBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

type Side = Extract<Panel, { kind: 'hinged' }>['hingeEdge'];
type SideOfOpening = 'inward' | 'outward';
const MIN_SYMBOL_SPAN = 62;

interface OpeningMark {
  readonly mode: 'hinge' | 'tilt' | 'slide';
  readonly path: string;
  readonly badge?: { readonly x: number; readonly y: number; readonly scale: number; readonly direction: SideOfOpening };
}

export function projectOpening(opening: OpeningGeometry, projectBounds: (bounds: Bounds) => DrawingBox, parts = new Map<string, DisplayFinish>()) {
  // Paint the back tracks first and leave the front track visible from inside.
  const depth = (item: OpeningPanelGeometry) => item.trackIndex ?? Number.POSITIVE_INFINITY;
  const order = new Map(opening.panels.map(({ panel }, index) => [panel.id, index + 1]));
  const panels = [...opening.panels].sort((left, right) => {
    const leftDepth = depth(left);
    const rightDepth = depth(right);
    return leftDepth === rightDepth ? 0 : leftDepth > rightDepth ? -1 : 1;
  }).map(item => ({
    ...projectPanel(item, opening.axis, projectBounds(item.bounds), parts.get(item.panel.id)),
    number: order.get(item.panel.id),
  }));

  return {
    id: opening.assemblyId,
    foldSide: opening.foldSide,
    panels,
    descriptions: opening.panels.map(({ panel }) => describePanel(panel, opening.axis)),
  };
}

function projectPanel({ panel, trackIndex }: OpeningPanelGeometry, axis: Axis | null, box: DrawingBox, finish?: DisplayFinish) {
  const span = Math.min(box.width, box.height);
  // An inset trim keeps a rear sash legible when two tracks overlap in projection.
  const rearTrim = trackIndex === null || trackIndex === 0 ? 0 : Math.min(9, 4 + trackIndex * 2, span * .11);
  const visibleBox = inset(box, rearTrim);
  const profile = Math.min(faceWidth(finish?.profile, panel.kind === 'fixed' ? 6 : 12,finish?.faceMm), Math.min(visibleBox.width, visibleBox.height) * .18);
  const frame = inset(visibleBox, profile / 2);
  const glass = inset(visibleBox, profile);
  const reflection = span >= 44 ? reflect(glass) : '';
  const marks = span >= MIN_SYMBOL_SPAN ? openingMarks(panel, axis, glass) : [];

  const edge = panel.kind === 'hinged' || panel.kind === 'tiltTurn' ? panel.hingeEdge
    : panel.kind === 'tilt' ? panel.pivotEdge : null;
  const hinges = [];
  if (edge && span >= MIN_SYMBOL_SPAN) {
    for (const ratio of [.16, .84]) {
      hinges.push({
        x: edge === 'left' ? frame.x : edge === 'right' ? frame.x + frame.width : frame.x + frame.width * ratio,
        y: edge === 'top' ? frame.y : edge === 'bottom' ? frame.y + frame.height : frame.y + frame.height * ratio,
        angle: edge === 'top' || edge === 'bottom' ? 90 : 0,
      });
    }
  }
  const slide = panel.kind === 'sliding' && span >= MIN_SYMBOL_SPAN;
  const handle = slide ? {
    x: axis === 'x' ? frame.x + (panel.direction === 'positive' ? 0 : frame.width) : frame.x + frame.width / 2,
    y: axis === 'y' ? frame.y + (panel.direction === 'positive' ? 0 : frame.height) : frame.y + frame.height / 2,
    angle: axis === 'x' ? 0 : 90,
  } : edge && span >= MIN_SYMBOL_SPAN ? {
    x: edge === 'left' ? frame.x + frame.width : edge === 'right' ? frame.x : glass.x + glass.width / 2,
    y: edge === 'top' ? frame.y + frame.height : edge === 'bottom' ? frame.y : glass.y + glass.height / 2,
    angle: edge === 'top' || edge === 'bottom' ? 90 : 0,
  } : null;
  return { bead: faceWidth(finish?.bead,profile * .29,finish?.beadMm), hinges, handle, id: panel.id, kind: panel.kind, trackIndex, box, profile, frame, glass, reflection, marks };
}

function inset(box: DrawingBox, gap: number): DrawingBox {
  return { x: box.x + gap, y: box.y + gap, width: box.width - 2 * gap, height: box.height - 2 * gap };
}

function reflect({ x, y, width, height }: DrawingBox): string {
  const size = Math.min(width, height);
  const left = x + size * 0.12;
  const top = y + size * 0.12;
  return `M ${left} ${top + size * .22} l ${size * .22} ${-size * .22}
          M ${left} ${top + size * .34} l ${size * .16} ${-size * .16}`;
}

function openingMarks(panel: Panel, axis: Axis | null, box: DrawingBox): OpeningMark[] {
  const field = {
    x: box.x + box.width * .24, y: box.y + box.height * .23,
    width: box.width * .52, height: box.height * .38,
  };
  const badge = (offset: number, direction: SideOfOpening) =>
    ({ x: box.x + box.width * offset, y: box.y + box.height * .13,
      scale: Math.min(1, box.width / 82, box.height / 72), direction });
  switch (panel.kind) {
    case 'fixed':
      return [];
    case 'hinged':
      return [{ mode: 'hinge', path: hingePath(field, panel.hingeEdge), badge: badge(.86, panel.swing) }];
    case 'tilt':
      return [{ mode: 'tilt', path: hingePath(field, panel.pivotEdge), badge: badge(.86, panel.swing) }];
    case 'tiltTurn': {
      const margin = Math.min(field.width, field.height) * .21;
      return [
        { mode: 'hinge', path: hingePath(field, panel.hingeEdge), badge: badge(.86, panel.turnSwing) },
        { mode: 'tilt', path: hingePath(inset(field, margin), panel.tiltPivotEdge), badge: badge(.62, panel.tiltSwing) },
      ];
    }
    case 'sliding':
      return [{ mode: 'slide', path: slidePath(field, axis === 'y' ? 'y' : 'x', panel.direction) }];
  }
}

/** Each wedge starts and ends on the hinge or pivot edge and meets on the free side. */
function hingePath({ x, y, width, height }: DrawingBox, side: Side): string {
  const right = x + width;
  const bottom = y + height;
  const middleX = x + width / 2;
  const middleY = y + height / 2;
  switch (side) {
    case 'left': return `M ${x} ${y} L ${right} ${middleY} L ${x} ${bottom}`;
    case 'right': return `M ${right} ${y} L ${x} ${middleY} L ${right} ${bottom}`;
    case 'top': return `M ${x} ${y} L ${middleX} ${bottom} L ${right} ${y}`;
    case 'bottom': return `M ${x} ${bottom} L ${middleX} ${y} L ${right} ${bottom}`;
  }
}

function slidePath(box: DrawingBox, axis: Axis, direction: 'negative' | 'positive' | 'both'): string {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const half = (axis === 'x' ? box.width : box.height) / 2;
  const head = Math.min(8, half * .45, (axis === 'x' ? box.height : box.width) * .25);
  const point = (along: number, cross = 0) =>
    axis === 'x' ? `${cx + along} ${cy + cross}` : `${cx + cross} ${cy + along}`;
  const arrow = (sign: number) =>
    `M ${point(sign * (half - head), -head * .7)} L ${point(sign * half)} L ${point(sign * (half - head), head * .7)}`;
  const line = `M ${point(-half)} L ${point(half)}`;
  return [line, direction !== 'positive' ? arrow(-1) : '', direction !== 'negative' ? arrow(1) : ''].join(' ').trim();
}

export function describePanel(panel: Panel, axis: Axis | null): string {
  const inwardOutward = (direction: SideOfOpening) => direction === 'inward' ? 'للداخل' : 'للخارج';
  switch (panel.kind) {
    case 'fixed': return 'لوح ثابت';
    case 'hinged': return `مفصلي ${inwardOutward(panel.swing)}`;
    case 'tilt': return `قلّاب ${inwardOutward(panel.swing)}`;
    case 'tiltTurn': return `فتح ${inwardOutward(panel.turnSwing)} وميل ${inwardOutward(panel.tiltSwing)}`;
    case 'sliding': {
      if (panel.direction === 'both') return 'سحّاب بالاتجاهين';
      const toward = axis === 'y'
        ? (panel.direction === 'positive' ? 'الأسفل' : 'الأعلى')
        : (panel.direction === 'positive' ? 'اليمين' : 'اليسار');
      return `سحّاب نحو ${toward}`;
    }
  }
}
