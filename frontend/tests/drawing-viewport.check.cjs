// الهدف: فحص حدود التكبير والإزاحة ودقة التعامل مع القواطع عبر مستويات العرض.
// Purpose: Verify viewport bounds, gesture ownership, and divider accuracy while zoomed.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  INITIAL_VIEWPORT, MAX_VIEWPORT_ZOOM, reframeViewport, viewFraction, viewportBox, visibleDividerGrip,
} = require('../dist/drawing-viewer/app/drawing-editor/drawing-viewport.js');
const { DrawingViewportGestures } = require('../dist/drawing-viewer/app/drawing-editor/drawing-viewport-gestures.js');
const {
  createDividerDragAnchor, dividerDragPosition, dividerSnapTolerance,
} = require('../dist/drawing-viewer/app/drawing-editor/drawing-drag-pointer.js');

const size = { width: 720, height: 464 };
const pointAt = (view, { x, y }) => {
  const box = viewportBox(view);
  return { x: box.x + x * box.width, y: box.y + y * box.height };
};

test('viewport zoom anchors on the same drawing point and clamps all movement inside the board', () => {
  const anchor = { x: .25, y: .75 };
  const view = reframeViewport(INITIAL_VIEWPORT, 2, anchor);
  assert.deepEqual(pointAt(view, anchor), pointAt(INITIAL_VIEWPORT, anchor));
  assert.deepEqual(viewportBox(view), { x: 90, y: 174, width: 360, height: 232 });

  const pinned = reframeViewport(view, 9, anchor, { x: -10, y: -10 });
  assert.deepEqual(viewportBox(pinned), { x: 540, y: 348, width: 180, height: 116 });
  assert.equal(pinned.zoom, MAX_VIEWPORT_ZOOM);
  assert.deepEqual(reframeViewport(pinned, .5), INITIAL_VIEWPORT);
  assert.equal(reframeViewport(INITIAL_VIEWPORT, 1, anchor, { x: 1, y: 1 }), INITIAL_VIEWPORT);
});

test('a passive touch becomes a pinch and keeps the remaining finger from dragging a divider', () => {
  const gestures = new DrawingViewportGestures();
  assert.equal(gestures.begin(1, { x: 260, y: 232 }, 'touch', false), false);
  assert.equal(gestures.move(1, { x: 240, y: 232 }, size, INITIAL_VIEWPORT), INITIAL_VIEWPORT);
  assert.equal(gestures.begin(2, { x: 480, y: 232 }, 'touch', false), true);
  assert.deepEqual(gestures.capturedIds, [1, 2]);
  assert.equal(gestures.begin(3, { x: 500, y: 200 }, 'touch', false), false);
  const zoomed = gestures.move(2, { x: 720, y: 232 }, size, INITIAL_VIEWPORT);
  assert.deepEqual(zoomed, { x: 120, y: 116, zoom: 2 });
  gestures.end(2);
  assert.equal(gestures.owns(1), true);
  assert.equal(gestures.move(1, { x: 250, y: 232 }, size, zoomed), zoomed);
  gestures.end(1);
  assert.equal(gestures.active, false);
});

test('mouse pan moves the drawing with the pointer and can release its capture', () => {
  const gestures = new DrawingViewportGestures();
  const view = reframeViewport(INITIAL_VIEWPORT, 2);
  assert.equal(gestures.begin(10, { x: 300, y: 200 }, 'mouse', true), true);
  assert.equal(gestures.begin(11, { x: 400, y: 200 }, 'touch', false), false);
  const panned = gestures.move(10, { x: 372, y: 160 }, size, view);
  assert.ok(Math.abs(panned.x - 144) < 1e-9);
  assert.ok(Math.abs(panned.y - 136) < 1e-9);
  assert.equal(panned.zoom, 2);
  assert.deepEqual(gestures.reset(), [10]);
  assert.equal(gestures.active, false);
});

test('the grip follows the visible divider segment and the same physical drag stays exact at 100% and 200%', () => {
  const line = { x1: 244, x2: 244, y1: 40, y2: 360 };
  const zoomed = reframeViewport(INITIAL_VIEWPORT, 2, { x: 0, y: 0 });
  const initialGrip = visibleDividerGrip(INITIAL_VIEWPORT, line);
  assert.deepEqual(initialGrip, { x: 244, y: 200 });
  assert.deepEqual(visibleDividerGrip(zoomed, line), { x: 244, y: 136 });
  assert.equal(visibleDividerGrip(zoomed, { ...line, x1: 400, x2: 400 }), null);
  assert.deepEqual(viewFraction(zoomed, visibleDividerGrip(zoomed, line)), { x: 244 / 360, y: 136 / 232 });

  const projection = {
    frame: { x: 44, y: 36, width: 600, height: 320 },
    extent: { widthTicks: 180_000_000, heightTicks: 140_000_000 },
  };
  const at = { x: 277, y: 136 };
  for (const view of [INITIAL_VIEWPORT, zoomed]) {
    const press = visibleDividerGrip(view, line);
    const pressScreen = viewFraction(view, press);
    const anchor = createDividerDragAnchor('x', 60_000_000, pointAt(view, pressScreen), pressScreen, true, projection);
    assert.equal(dividerDragPosition(anchor, pointAt(view, viewFraction(view, at)), projection), 69_900_000);
  }
  const tolerance = scaleX => dividerSnapTolerance('x', { scaleX, scaleY: scaleX }, projection);
  assert.equal(tolerance(1), 2_400_000);
  assert.equal(tolerance(2), 1_200_000);
});
