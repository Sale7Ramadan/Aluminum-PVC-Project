// الهدف: فحص تحويل إحداثيات السحب والقيود والمعاينة والاعتماد أو الإلغاء.
// Purpose: Verify drag coordinate conversion, constraints, previews, and commit or cancellation.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const sample = require('../../tests/fixtures/drawing-engine/v2-partial-divider.json');
const { deriveLayout } = require('../dist/drawing-viewer/drawing-engine/geometry/derive-layout.js');
const { readLayout } = require('../dist/drawing-viewer/drawing-engine/serialization/layout-codec.js');
const {
  changeDrawingDrag, createDrawingEditSession, displayedDrawing,
} = require('../dist/drawing-viewer/app/drawing-editor/drawing-edit-session.js');
const {
  createDividerDragAnchor, dividerDragPosition, exceedsDividerDragThreshold,
} = require('../dist/drawing-viewer/app/drawing-editor/drawing-drag-pointer.js');

const change = (session, kind, payload = {}) => changeDrawingDrag(session, { kind, ...payload });
const at = (session, atTicks) => change(session, 'preview', { atTicks });
const reference = () => readLayout(JSON.stringify(sample.design)).design;
const coordinate = (design, id) => deriveLayout(design).dividers.find(item => item.id === id).coordinateTicks;

test('divider grabbing preserves local offset, axis and tick precision at different display widths', () => {
  const projection = {
    frame: { x: 20, y: 15, width: 180, height: 140 },
    extent: { widthTicks: 180_000_000, heightTicks: 140_000_000 },
  };
  const x = createDividerDragAnchor('x', 70_000_123, { x: 94, y: 55 }, { x: 300, y: 100 }, false, projection);
  assert.equal(dividerDragPosition(x, { x: 94, y: 81 }, projection), 70_000_123);
  assert.equal(dividerDragPosition(x, { x: 99, y: 81 }, projection), 75_000_123);
  assert.equal(exceedsDividerDragThreshold(x, { x: 303, y: 140 }), false);
  assert.equal(exceedsDividerDragThreshold(x, { x: 304, y: 100 }), true);

  const smaller = { ...projection, frame: { x: 10, y: 0, width: 90, height: 70 } };
  assert.equal(dividerDragPosition(x, { x: 49.5, y: 5 }, smaller), 75_000_123);
  const y = createDividerDragAnchor('y', 40_000_001, { x: 34, y: 57 }, { x: 130, y: 200 }, true, projection);
  assert.equal(dividerDragPosition(y, { x: 70, y: 50.5 }, projection), 33_500_001);
  assert.equal(exceedsDividerDragThreshold(y, { x: 200, y: 195 }), false);
  assert.equal(exceedsDividerDragThreshold(y, { x: 200, y: 194 }), true);
});

test('two hundred linked and nested previews leave a single committed history transition', () => {
  const leaf = id => ({ id, kind: 'leaf', assembly: null });
  const split = (id, axis, divider, offsetTicks, ...children) => ({
    id, kind: 'split', axis, dividers: [{ id: divider, offsetTicks }], children,
  });
  const design = {
    schemaVersion: 2, kind: 'window', unit: 'mm', extent: { widthTicks: 180_000_000, heightTicks: 140_000_000 },
    root: split('frame', 'y', 'rows', 70_000_000,
      split('top', 'x', 'top-cut', 70_000_000, leaf('a'), leaf('b')),
      split('bottom', 'x', 'bottom-offset', 20_000_000, leaf('c'),
        split('inner', 'x', 'inner-cut', 50_000_000, leaf('d'), leaf('e')))),
    alignmentGroups: [{ id: 'linked', axis: 'x', source: 'manual', dividerIds: ['top-cut', 'inner-cut'] }],
  };
  const start = createDrawingEditSession(design);
  let drag = change(start, 'begin', { dividerId: 'inner-cut' });
  for (let step = 1; step <= 200; step++) {
    drag = at(drag, 70_000_000 + step * 70_000);
    assert.equal(drag.history, start.history);
  }
  assert.equal(coordinate(displayedDrawing(drag), 'top-cut'), 84_000_000);
  assert.equal(coordinate(displayedDrawing(drag), 'inner-cut'), 84_000_000);
  assert.equal(at(drag, 84_000_000), drag);
  const done = change(drag, 'finish');
  assert.equal(done.history.snapshots.length, 2);
  assert.equal(done.history.cursor, 1);
  assert.equal(done.history.snapshots[0], design);
  assert.equal(displayedDrawing(done), displayedDrawing(drag));
  assert.equal(change(done, 'finish'), done);
  assert.equal(coordinate(design, 'top-cut'), 70_000_000);
});

test('a rejected release restores the base after a valid preview and adds no history', () => {
  const design = reference();
  const start = createDrawingEditSession(design);
  const preview = at(change(start, 'begin', { dividerId: 'h1' }), 61_000_000);
  assert.equal(coordinate(displayedDrawing(preview), 'h1'), 61_000_000);
  const invalid = at(preview, 145_000_000);
  assert.equal(displayedDrawing(invalid), displayedDrawing(preview));
  assert.equal(invalid.message.kind, 'error');
  assert.match(invalid.message.text, /خارج المجال/);
  const done = change(invalid, 'finish');
  assert.equal(displayedDrawing(done), design);
  assert.equal(done.history, start.history);
  assert.equal(done.message.kind, 'error');

  const locked = at(change(start, 'begin', { dividerId: 'v1' }), 80_000_000);
  assert.equal(displayedDrawing(locked), design);
  assert.match(locked.message.text, /مثبّت/);
});

test('cancelling a changed preview and finishing a no-op preserve the original snapshot and history', () => {
  const design = reference();
  const start = createDrawingEditSession(design);
  const pending = change(start, 'begin', { dividerId: 'h1' });
  const invalid = at(pending, -1);
  const changed = at(invalid, 48_000_000);
  assert.equal(changed.message, undefined);
  assert.equal(coordinate(displayedDrawing(changed), 'h1'), 48_000_000);
  const cancelled = change(changed, 'cancel');
  assert.equal(displayedDrawing(cancelled), design);
  assert.equal(cancelled.history, start.history);
  assert.match(cancelled.message.text, /أُلغي/);
  const same = change(at(pending, 40_000_000), 'finish');
  assert.equal(same.history, start.history);
  assert.equal(displayedDrawing(same), design);
});
