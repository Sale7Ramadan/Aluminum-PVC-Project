// الهدف: فحص السحب والالتقاط المؤقت والقيود واعتماد المعاينة أو إلغائها.
// Purpose: Verify divider dragging, temporary snapping, constraints, and committing or cancelling a preview.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const sample = require('../../tests/fixtures/drawing-engine/v2-partial-divider.json');
const { deriveLayout } = require('../dist/drawing-viewer/drawing-engine/geometry/derive-layout.js');
const { moveDivider } = require('../dist/drawing-viewer/drawing-engine/operations/move-divider.js');
const { readLayout } = require('../dist/drawing-viewer/drawing-engine/serialization/layout-codec.js');
const {
  changeDrawingDrag, createDrawingEditSession, displayedDrawing, displayedSnapGuide,
} = require('../dist/drawing-viewer/app/drawing-editor/drawing-edit-session.js');
const {
  createDividerDragAnchor, dividerDragPosition, dividerPlacementPosition, dividerSnapTolerance,
  exceedsDividerDragThreshold, projectDividerPlacement,
} = require('../dist/drawing-viewer/app/drawing-editor/drawing-drag-pointer.js');
const {
  DRAWING_DIVIDER_PRESETS, resolveDividerPlacement, reviewDividerPlacement,
} = require('../dist/drawing-viewer/app/drawing-editor/drawing-divider-placement.js');
const { collectDrawingSnapGuides, projectDrawingSnapGuide } =
  require('../dist/drawing-viewer/app/drawing-editor/drawing-snap-guides.js');

const change = (session, kind, payload = {}) => changeDrawingDrag(session, { kind, ...payload });
const at = (session, atTicks) => change(session, 'preview', { atTicks });
const reference = () => readLayout(JSON.stringify(sample.design)).design;
const coordinate = (design, id) => deriveLayout(design).dividers.find(item => item.id === id).coordinateTicks;

test('library divider transforms preserve physical coordinates and restrict the guide to its intended span', () => {
  const geometry = deriveLayout(reference());
  const firstView = {
    frame: { x: 20, y: 15, width: 180, height: 140 },
    extent: { widthTicks: 180_000_000, heightTicks: 140_000_000 },
  };
  const secondView = { ...firstView, frame: { x: -15, y: -40, width: 360, height: 280 } };
  const presets = DRAWING_DIVIDER_PRESETS;
  const nominal = { xTicks: 92_000_001, yTicks: 20_000_001, sectionId: 'right-top' };
  for (const projection of [firstView, secondView]) {
    const { frame } = projection;
    const pointer = {
      x: frame.x + nominal.xTicks * frame.width / projection.extent.widthTicks,
      y: frame.y + nominal.yTicks * frame.height / projection.extent.heightTicks,
    };
    assert.equal(dividerPlacementPosition('x', pointer, projection), nominal.xTicks);
    assert.equal(dividerPlacementPosition('y', pointer, projection), nominal.yTicks);
    const partialX = resolveDividerPlacement(geometry, presets[0], nominal);
    const partialY = resolveDividerPlacement(geometry, presets[1], nominal);
    const fullX = resolveDividerPlacement(geometry, presets[2], nominal);
    const fullY = resolveDividerPlacement(geometry, presets[3], nominal);
    assert.equal(partialX.scopeId, 'right-top');
    assert.equal(partialX.offsetTicks, 22_000_001);
    assert.equal(fullX.scopeId, 'frame');
    assert.deepEqual(projectDividerPlacement(partialX, projection), {
      x1: pointer.x, x2: pointer.x, y1: frame.y, y2: frame.y + 40 * frame.height / 140,
    });
    assert.deepEqual(projectDividerPlacement(partialY, projection), {
      x1: frame.x + 70 * frame.width / 180, x2: frame.x + frame.width, y1: pointer.y, y2: pointer.y,
    });
    assert.deepEqual(projectDividerPlacement(fullX, projection), {
      x1: pointer.x, x2: pointer.x, y1: frame.y, y2: frame.y + frame.height,
    });
    assert.deepEqual(projectDividerPlacement(fullY, projection), {
      x1: frame.x, x2: frame.x + frame.width, y1: pointer.y, y2: pointer.y,
    });
  }
});

test('a library divider rejects invalid targets and only asks for confirmation when an assembly is affected', () => {
  const design = reference();
  const geometry = deriveLayout(design);
  const preset = DRAWING_DIVIDER_PRESETS[0];
  const full = DRAWING_DIVIDER_PRESETS[2];
  const point = { xTicks: 90_000_001, yTicks: 20_000_001, sectionId: 'right-top' };
  assert.equal(resolveDividerPlacement(geometry, preset, { ...point, sectionId: null }), null);
  assert.equal(resolveDividerPlacement(geometry, preset, { ...point, sectionId: 'right' }), null);
  assert.equal(resolveDividerPlacement(geometry, preset, { ...point, xTicks: 70_000_000 }), null);
  assert.equal(resolveDividerPlacement(geometry, full, { ...point, yTicks: 0 }), null);
  assert.equal(resolveDividerPlacement(geometry, full, { ...point, xTicks: NaN }), null);
  assert.equal(reviewDividerPlacement(design, geometry, resolveDividerPlacement(geometry, preset, point)).kind, 'chooseAssembly');
  assert.equal(reviewDividerPlacement(design, geometry, resolveDividerPlacement(geometry, full, point)).kind, 'chooseAssembly');

  const blank = {
    schemaVersion: 2, kind: 'window', unit: 'mm', extent: { widthTicks: 180_000_000, heightTicks: 140_000_000 },
    root: { kind: 'leaf', id: 'frame', assembly: null }, alignmentGroups: [],
  };
  const size = deriveLayout(blank);
  const blankPoint = { ...point, sectionId: 'frame' };
  const local = reviewDividerPlacement(blank, size, resolveDividerPlacement(size, preset, blankPoint));
  const spanning = reviewDividerPlacement(blank, size, resolveDividerPlacement(size, full, blankPoint));
  assert.equal(local.kind, 'split');
  assert.equal(coordinate(local.commit.design, local.commit.dividerIds[0]), point.xTicks);
  assert.equal(spanning.kind, 'fullSpan');
  assert.equal(coordinate(spanning.commit.design, spanning.commit.dividerId), point.xTicks);
  assert.deepEqual(blank.alignmentGroups, []);
  assert.equal(blank.root.kind, 'leaf');
});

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
  assert.match(locked.message.text, /عرض الخانة 1 مثبّت على 70 سم/);
  const lockedRelease = change(locked, 'finish');
  assert.equal(lockedRelease.history, start.history);
  assert.equal(lockedRelease.message.text, locked.message.text);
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

function snapDesign(top, lower, fixedRight = null) {
  const row = (id, dividers, lock = null) => ({
    id, kind: 'split', axis: 'x', dividers,
    children: Array.from({ length: dividers.length + 1 }, (_, index) => ({
      id: id + '-pane-' + index, kind: 'leaf', assembly: null,
      ...(lock !== null && index === dividers.length ? { fixedSpan: { x: lock } } : {}),
    })),
  });
  return {
    schemaVersion: 2, kind: 'window', unit: 'mm', extent: { widthTicks: 180_000_000, heightTicks: 140_000_000 },
    root: {
      id: 'frame', kind: 'split', axis: 'y', dividers: [{ id: 'rows', offsetTicks: 70_000_000 }],
      children: [row('top', top, fixedRight), row('lower', lower)],
    },
    alignmentGroups: [],
  };
}

const cut = (id, offsetTicks) => ({ id, offsetTicks });
const snapAt = (session, atTicks, toleranceTicks) =>
  change(session, 'preview', { atTicks, toleranceTicks });

test('8 CSS pixels convert on the movement axis and the guide follows the physical frame orientation', () => {
  const projection = {
    frame: { x: 20, y: 15, width: 180, height: 140 },
    extent: { widthTicks: 180_000_000, heightTicks: 140_000_000 },
  };
  assert.equal(dividerSnapTolerance('x', { scaleX: .5, scaleY: 2 }, projection), 16_000_000);
  assert.equal(dividerSnapTolerance('y', { scaleX: .5, scaleY: 2 }, projection), 4_000_000);
  assert.deepEqual(projectDrawingSnapGuide({ id: 'guide-x', axis: 'x', atTicks: 70_000_000 }, projection),
    { id: 'guide-x', x1: 90, y1: 15, x2: 90, y2: 155 });
  assert.deepEqual(projectDrawingSnapGuide({ id: 'guide-y', axis: 'y', atTicks: 40_000_000 }, projection),
    { id: 'guide-y', x1: 20, y1: 55, x2: 200, y2: 55 });
});

test('the preview snaps within range, drops the guide outside range, and commits without adding a link', () => {
  const design = snapDesign([cut('upper', 80_000_000)], [cut('lower-guide', 110_000_000)]);
  const base = createDrawingEditSession(design);
  const started = change(base, 'begin', { dividerId: 'upper' });
  const preview = snapAt(started, 108_000_000, 2_000_000);
  assert.deepEqual(displayedSnapGuide(preview), { id: 'lower-guide', axis: 'x', atTicks: 110_000_000 });
  assert.equal(coordinate(displayedDrawing(preview), 'upper'), 110_000_000);
  const movedOut = snapAt(preview, 108_000_000, 1_999_999);
  assert.equal(displayedSnapGuide(movedOut), null);
  assert.equal(coordinate(displayedDrawing(movedOut), 'upper'), 108_000_000);

  const committed = change(snapAt(movedOut, 111_000_000, 2_000_000), 'finish');
  assert.equal(displayedSnapGuide(committed), null);
  assert.equal(committed.history.snapshots.length, 2);
  const result = displayedDrawing(committed);
  assert.equal(result.alignmentGroups, design.alignmentGroups);
  assert.equal(coordinate(result, 'upper'), 110_000_000);
  const movingGuide = moveDivider(result, { dividerId: 'lower-guide', atTicks: 125_000_000 });
  assert.equal(movingGuide.kind, 'applied');
  assert.equal(coordinate(movingGuide.design, 'upper'), 110_000_000);

  const rejected = snapAt(preview, 181_000_000, 2_000_000);
  assert.equal(displayedSnapGuide(rejected), null);
  assert.equal(displayedDrawing(rejected), displayedDrawing(preview));
  assert.equal(displayedDrawing(change(rejected, 'finish')), design);
  assert.equal(displayedSnapGuide(change(preview, 'cancel')), null);
});

test('guide collection excludes every member of the moving group and other axes', () => {
  const design = snapDesign([cut('top-member', 80_000_000)], [
    cut('bottom-member', 80_000_000), cut('other-cut', 130_000_000),
  ]);
  design.alignmentGroups = [{ id: 'linked', axis: 'x', source: 'manual', dividerIds: ['top-member', 'bottom-member'] }];
  assert.deepEqual(collectDrawingSnapGuides(design, 'top-member'), {
    axis: 'x', targets: [{ id: 'other-cut', kind: 'guide', atTicks: 130_000_000 }],
  });
});

test('when the closest guide violates a fixed dimension, the engine tries a feasible guide or the raw position', () => {
  const design = snapDesign([cut('moving', 40_000_000), cut('fixed-edge', 70_000_000)], [
    cut('viable', 68_000_000), cut('too-far', 71_000_000),
  ], 110_000_000);
  const started = change(createDrawingEditSession(design), 'begin', { dividerId: 'moving' });
  const fallback = snapAt(started, 70_600_000, 3_000_000);
  assert.equal(displayedSnapGuide(fallback).id, 'viable');
  assert.equal(coordinate(displayedDrawing(fallback), 'moving'), 68_000_000);
  assert.equal(coordinate(displayedDrawing(fallback), 'fixed-edge'), 70_000_000);
  const raw = snapAt(fallback, 69_500_000, 1_000_000);
  assert.equal(displayedSnapGuide(raw), null);
  assert.equal(coordinate(displayedDrawing(raw), 'moving'), 69_500_000);
});
