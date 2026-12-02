// الهدف: فحص ربط التراجع والإعادة في المحرّر بالسحب المعتمد والتعديل الرقمي.
// Purpose: Verify editor undo and redo across committed drags and numeric edits.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const sample = require('../../tests/fixtures/drawing-engine/v2-partial-divider.json');
const { deriveLayout } = require('../dist/drawing-viewer/drawing-engine/geometry/derive-layout.js');
const { readLayout } = require('../dist/drawing-viewer/drawing-engine/serialization/layout-codec.js');
const {
  changeDrawingDimension, changeDrawingDrag, changeDrawingHistory, createDrawingEditSession,
  displayedDrawing, drawingHistoryAvailability,
} = require('../dist/drawing-viewer/app/drawing-editor/drawing-edit-session.js');

const openSample = () => createDrawingEditSession(readLayout(JSON.stringify(sample.design)).design);
const dragTo = (session, dividerId, atTicks) => changeDrawingDrag(
  changeDrawingDrag(session, { kind: 'begin', dividerId }), { kind: 'preview', atTicks },
);
const editPosition = (session, id, text) => changeDrawingDimension(session, {
  target: { kind: 'divider', id }, field: 'position', text,
});

function linkedDesign() {
  const leaf = id => ({ id, kind: 'leaf', assembly: null });
  const split = (id, axis, dividerId, offsetTicks, ...children) => ({
    id, kind: 'split', axis, dividers: [{ id: dividerId, offsetTicks }], children,
  });
  return {
    schemaVersion: 2, kind: 'window', unit: 'mm',
    extent: { widthTicks: 180_000_000, heightTicks: 140_000_000 },
    root: split('frame', 'y', 'rows', 70_000_000,
      split('top', 'x', 'top-cut', 80_000_000, leaf('a'), leaf('b')),
      split('bottom', 'x', 'bottom-offset', 20_000_000, leaf('c'),
        split('nested', 'x', 'nested-cut', 60_000_000, leaf('d'), leaf('e')))),
    alignmentGroups: [{ id: 'linked', axis: 'x', source: 'manual', dividerIds: ['top-cut', 'nested-cut'] }],
  };
}

function assertLinkedPosition(session, atTicks) {
  const cuts = deriveLayout(displayedDrawing(session)).dividers;
  for (const id of ['top-cut', 'nested-cut']) {
    assert.equal(cuts.find(cut => cut.id === id).coordinateTicks, atTicks, id);
  }
}

test('undo and redo restore each exact snapshot of a nested linked drag followed by a numeric edit', () => {
  const initial = createDrawingEditSession(linkedDesign());
  assert.deepEqual(drawingHistoryAvailability(initial), { undo: false, redo: false });
  assert.equal(changeDrawingHistory(initial, 'undo'), initial);
  assert.equal(changeDrawingHistory(initial, 'redo'), initial);

  let drag = dragTo(initial, 'nested-cut', 90_000_000);
  drag = changeDrawingDrag(drag, { kind: 'preview', atTicks: 95_000_000 });
  const dragged = changeDrawingDrag(drag, { kind: 'finish' });
  assert.equal(dragged.history.snapshots.length, 2);
  assertLinkedPosition(dragged, 95_000_000);

  const edited = editPosition(dragged, 'top-cut', '92.000001');
  assert.equal(edited.dimensionFeedback.kind, 'applied');
  assertLinkedPosition(edited, 92_000_001);
  assert.deepEqual(drawingHistoryAvailability(edited), { undo: true, redo: false });

  const firstUndo = changeDrawingHistory(edited, 'undo');
  assert.equal(firstUndo.history.snapshots, edited.history.snapshots);
  assert.equal(displayedDrawing(firstUndo), displayedDrawing(dragged));
  assert.equal(firstUndo.dimensionFeedback, undefined);
  assert.match(firstUndo.message.text, /التراجع/);
  assert.deepEqual(drawingHistoryAvailability(firstUndo), { undo: true, redo: true });

  const secondUndo = changeDrawingHistory(firstUndo, 'undo');
  assert.equal(displayedDrawing(secondUndo), displayedDrawing(initial));
  assertLinkedPosition(secondUndo, 80_000_000);
  assert.deepEqual(drawingHistoryAvailability(secondUndo), { undo: false, redo: true });
  assert.equal(changeDrawingHistory(secondUndo, 'undo'), secondUndo);

  const firstRedo = changeDrawingHistory(secondUndo, 'redo');
  assert.equal(displayedDrawing(firstRedo), displayedDrawing(dragged));
  const secondRedo = changeDrawingHistory(firstRedo, 'redo');
  assert.equal(displayedDrawing(secondRedo), displayedDrawing(edited));
  assertLinkedPosition(secondRedo, 92_000_001);
  assert.match(secondRedo.message.text, /إعادة/);
  assert.equal(changeDrawingHistory(secondRedo, 'redo'), secondRedo);
});

test('an active drag suspends both history actions and a cancelled or rejected drag preserves the redo branch', () => {
  const initial = openSample();
  const edited = editPosition(editPosition(initial, 'h1', '45'), 'h1', '49');
  const branch = changeDrawingHistory(edited, 'undo');
  const preview = dragTo(branch, 'h1', 52_000_000);
  assert.notEqual(displayedDrawing(preview), displayedDrawing(branch));
  assert.deepEqual(drawingHistoryAvailability(preview), { undo: false, redo: false });
  assert.equal(changeDrawingHistory(preview, 'undo'), preview);
  assert.equal(changeDrawingHistory(preview, 'redo'), preview);

  const cancelled = changeDrawingDrag(preview, { kind: 'cancel' });
  assert.equal(cancelled.history, branch.history);
  assert.deepEqual(drawingHistoryAvailability(cancelled), { undo: true, redo: true });
  const invalid = changeDrawingDrag(preview, { kind: 'preview', atTicks: 145_000_000 });
  const rejected = changeDrawingDrag(invalid, { kind: 'finish' });
  assert.equal(rejected.message.kind, 'error');
  assert.equal(rejected.history, branch.history);
  assert.equal(displayedDrawing(changeDrawingHistory(rejected, 'redo')), displayedDrawing(edited));
  assert.equal(displayedDrawing(changeDrawingHistory(cancelled, 'undo')), displayedDrawing(initial));
});

test('only an accepted new edit after undo discards the old redo branch', () => {
  const initial = openSample();
  const edited = editPosition(initial, 'h1', '45');
  const undone = changeDrawingHistory(edited, 'undo');
  const noChange = editPosition(undone, 'h1', '40.000000');
  assert.equal(noChange.dimensionFeedback.kind, 'unchanged');
  assert.equal(noChange.history, undone.history);
  const rejected = editPosition(noChange, 'v1', '80');
  assert.equal(rejected.dimensionFeedback.kind, 'rejected');
  assert.equal(rejected.history, undone.history);
  const redone = changeDrawingHistory(rejected, 'redo');
  assert.equal(displayedDrawing(redone), displayedDrawing(edited));
  assert.equal(redone.dimensionFeedback, undefined);

  const alternate = editPosition(rejected, 'h1', '50');
  assert.equal(alternate.dimensionFeedback.kind, 'applied');
  assert.equal(alternate.history.snapshots.length, 2);
  assert.deepEqual(drawingHistoryAvailability(alternate), { undo: true, redo: false });
  assert.equal(changeDrawingHistory(alternate, 'redo'), alternate);
  assert.equal(displayedDrawing(changeDrawingHistory(alternate, 'undo')), displayedDrawing(initial));
});
