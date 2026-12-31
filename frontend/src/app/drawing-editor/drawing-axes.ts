// الهدف: تجهيز المساطر والمسافات بين محاور القواطع من هندسة الرسم الحالية.
// Purpose: Project ruler ticks and axis intervals from the existing nominal layout.
import type { LayoutGeometry } from '../../drawing-engine/geometry/derive-layout';
import { TICKS_PER_CM } from '../../drawing-engine/geometry/units';
import { centimetres } from './drawing-measure-input';
import type { DrawingBox } from './drawing-opening-view-model';

export function dimensionAxes(layout: LayoutGeometry, frame: DrawingBox, font: number) {
  const outer = layout.sections[0].bounds;
  return (['x', 'y'] as const).map(axis => {
    const horizontal = axis === 'x';
    const length = horizontal ? outer.widthTicks : outer.heightTicks;
    const span = horizontal ? frame.width : frame.height;
    const scale = span / length;
    const stops = new Set([0, length]);
    for (const bar of layout.dividers) {
      if (bar.axis === axis) stops.add(bar.coordinateTicks);
    }
    const coordinates = [...stops].sort((a, b) => a - b);
    const intervals = coordinates.slice(1).map((end, index) => {
      const start = coordinates[index];
      const text = centimetres(end - start);
      return {
        text, start: start * scale, end: end * scale, mid: (start + end) * scale / 2,
        fits: (end - start) * scale >= (text.length * .72 + 1) * font,
      };
    });

    // Choose a readable 1/2/5 scale without iterating over every millimetre.
    const minimum = font * 5 / scale;
    const power = 10 ** Math.floor(Math.log10(minimum));
    const step = Math.max(1, Math.round(power * ([1, 2, 5, 10].find(n => n * power >= minimum) ?? 10)));
    const ticks = [];
    for (let i = 0; i * step <= length * 5; i++) {
      const value = i * step / 5;
      ticks.push({ at: value * scale, label: i % 5 ? '' : centimetres(value, step < TICKS_PER_CM / 100) });
    }
    return {
      axis, span, intervals, ticks, half: centimetres(length / 2, true),
      transform: 'translate(' + frame.x + ' ' + frame.y + ')' + (horizontal ? '' : ' rotate(90)'),
    };
  });
}
