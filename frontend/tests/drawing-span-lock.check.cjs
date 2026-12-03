// الهدف: فحص تثبيت القياس الدقيق وفكّه وتاريخ العملية والوصول إلى القفل بعد التقسيم.
// Purpose: Verify exact locks, releases, history, and access to constraints after splitting.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const reference = require('../../tests/fixtures/drawing-engine/v2-partial-divider.json');
const { deriveLayout } = require('../dist/drawing-viewer/drawing-engine/geometry/derive-layout.js');
const { findSection } = require('../dist/drawing-viewer/drawing-engine/model/section-tree.js');
const { applyDrawingSpanLock } = require('../dist/drawing-viewer/app/drawing-editor/drawing-span-lock.js');
const { planDrawingSplit } = require('../dist/drawing-viewer/app/drawing-editor/drawing-split.js');
const { createDrawingSvgView } = require('../dist/drawing-viewer/app/drawing-editor/drawing-svg-view-model.js');
const { findDrawingTarget, resolveDrawingHit } = require('../dist/drawing-viewer/app/drawing-editor/drawing-selection.js');
const {
  applyDrawingSplit, changeDrawingDimension, changeDrawingDrag, changeDrawingHistory, changeDrawingSpanLock,
  createDrawingEditSession, displayedDrawing,
} = require('../dist/drawing-viewer/app/drawing-editor/drawing-edit-session.js');

const sample = () => structuredClone(reference.design);
const target = (id, kind = 'section') => ({ kind, id });
const toggle = (session, target, field, locked) => changeDrawingSpanLock(session, { target, field, locked });
const section = (design, id) => findSection(design.root, id).section;
const edit = (session, target, field, text) => changeDrawingDimension(session, { target, field, text });

test('locking uses exact measured ticks and leaves the existing geometry intact', () => {
  const initial = createDrawingEditSession(sample());
  const resized = edit(initial, target('h1', 'divider'), 'position', '63.450001');
  const measured = displayedDrawing(resized);
  const locked = toggle(resized, target('right-top'), 'height', true);
  const design = displayedDrawing(locked);
  assert.equal(locked.spanLockFeedback.kind, 'applied');
  assert.deepEqual(section(design, 'right-top').fixedSpan, { y: 63_450_001 });
  assert.equal(section(measured, 'right-top').fixedSpan, undefined);
  assert.deepEqual(deriveLayout(design), deriveLayout(measured));
});

test('each axis releases independently and only changed locks add an undo transition', () => {
  const initial = createDrawingEditSession(sample());
  const width = toggle(initial, target('right-top'), 'width', true);
  const both = toggle(width, target('right-top'), 'height', true);
  assert.equal(both.history.snapshots.length, 3);
  const repeated = toggle(both, target('right-top'), 'width', true);
  assert.equal(repeated.spanLockFeedback.kind, 'unchanged');
  assert.equal(repeated.history, both.history);
  const released = toggle(both, target('right-top'), 'width', false);
  assert.deepEqual(section(displayedDrawing(released), 'right-top').fixedSpan, { y: 40_000_000 });
  assert.equal(released.history.snapshots.length, 4);
  assert.deepEqual(deriveLayout(displayedDrawing(both)), deriveLayout(displayedDrawing(released)));
  const undone = changeDrawingHistory(released, 'undo');
  assert.equal(displayedDrawing(undone), displayedDrawing(both));
  assert.equal(undone.spanLockFeedback, undefined);
  assert.equal(displayedDrawing(changeDrawingHistory(undone, 'redo')), displayedDrawing(released));
  const noLock = toggle(released, target('right-top'), 'width', false);
  assert.equal(noLock.history, released.history);
});

test('a frame-dependent lock constrains frame resizing until that axis is released', () => {
  const initial = createDrawingEditSession(sample());
  const locked = toggle(initial, target('left'), 'height', true);
  assert.deepEqual(section(displayedDrawing(locked), 'left').fixedSpan, { x: 70_000_000, y: 140_000_000 });
  const blocked = edit(locked, target('frame', 'frame'), 'height', '155');
  assert.equal(blocked.dimensionFeedback.kind, 'rejected');
  assert.match(blocked.dimensionFeedback.text, /ارتفاع الخانة 1 مثبّت على 140 سم/);
  assert.equal(blocked.history, locked.history);

  const released = toggle(locked, target('left'), 'height', false);
  const resized = edit(released, target('frame', 'frame'), 'height', '155');
  const next = displayedDrawing(resized);
  assert.equal(next.extent.heightTicks, 155_000_000);
  assert.deepEqual(section(next, 'left').fixedSpan, { x: 70_000_000 });
});

test('a locked section remains selectable after splitting and a click still selects its leaf', () => {
  const initial = createDrawingEditSession(sample());
  const locked = toggle(initial, target('right-top'), 'width', true);
  const preview = planDrawingSplit(displayedDrawing(locked), 'right-top', 'y', 2, 0);
  const split = applyDrawingSplit(locked, preview);
  const design = displayedDrawing(split);
  assert.equal(section(design, 'right-top').kind, 'split');
  assert.deepEqual(section(design, 'right-top').fixedSpan, { x: 110_000_000 });
  const view = createDrawingSvgView(deriveLayout(design));
  const whole = findDrawingTarget(view.targets, target('right-top'));
  assert.ok(whole && whole.width > 0 && whole.height > 0);
  const pane = view.sections.find(item => item.id === preview.panes[0].id);
  assert.deepEqual(resolveDrawingHit(view.targets, { x: pane.centerX, y: pane.centerY, scaleX: 1, scaleY: 1, coarse: false }),
    target(pane.id));

  const released = toggle(split, target('right-top'), 'width', false);
  assert.equal(section(displayedDrawing(released), 'right-top').fixedSpan, undefined);
  assert.deepEqual(deriveLayout(displayedDrawing(released)), deriveLayout(design));
});

test('frame locks use the root, and stale targets, divider targets, and active drags cannot add locks', () => {
  const initial = createDrawingEditSession(sample());
  const design = displayedDrawing(initial);
  const frame = toggle(initial, target('frame', 'frame'), 'height', true);
  assert.deepEqual(displayedDrawing(frame).root.fixedSpan, { y: 140_000_000 });
  assert.equal(edit(frame, target('frame', 'frame'), 'height', '155').dimensionFeedback.kind, 'rejected');
  assert.equal(displayedDrawing(toggle(frame, target('frame', 'frame'), 'height', false)).root.fixedSpan, undefined);

  for (const wrong of [target('missing'), target('right-top', 'frame'), target('h1', 'divider')]) {
    const denied = toggle(initial, wrong, 'width', true);
    assert.equal(denied.spanLockFeedback.kind, 'rejected');
    assert.equal(denied.history, initial.history);
  }
  assert.equal(applyDrawingSpanLock(design, { target: target('right-top'), field: 'position', locked: true }).kind, 'rejected');
  const active = changeDrawingDrag(initial, { kind: 'begin', dividerId: 'h1' });
  assert.equal(toggle(active, target('left'), 'height', true), active);
});
