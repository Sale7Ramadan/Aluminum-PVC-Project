const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createHistory, currentDesign, recordDesign, undo, redo } = require('../dist/drawing-engine/history/design-history.js');
const { beginDividerDrag, previewDividerDrag, finishDividerDrag } = require('../dist/drawing-engine/history/divider-drag.js');

function aligned() {
  const leaf = id => ({ id, kind: 'leaf', assembly: null });
  const row = id => ({ id, kind: 'split', axis: 'x', dividers: [{ id: id + '-cut', offsetTicks: 40_000 }],
    children: [leaf(id + '-left'), leaf(id + '-right')] });
  return {
    schemaVersion: 2, unit: 'mm', kind: 'window', extent: { widthTicks: 100_000, heightTicks: 100_000 },
    root: { id: 'frame', kind: 'split', axis: 'y', dividers: [{ id: 'rows', offsetTicks: 50_000 }],
      children: [row('top'), row('bottom')] },
    alignmentGroups: [{ id: 'group', axis: 'x', source: 'manual', dividerIds: ['top-cut', 'bottom-cut'] }],
  };
}

test('H01 keeps 200 linked previews out of history, commits once, and supports undo and redo', () => {
  const base = aligned();
  const history = createHistory(base);
  let drag = beginDividerDrag(history, 'top-cut');
  for (let i = 0; i < 200; i++) drag = previewDividerDrag(drag, 45_000 + i);
  assert.equal(history.snapshots.length, 1);
  const completed = finishDividerDrag(history, drag, true);
  assert.equal(completed.snapshots.length, 2);
  assert.deepEqual(currentDesign(completed).root.children.map(row => row.dividers[0].offsetTicks), [45_199, 45_199]);
  assert.equal(currentDesign(undo(completed)), base);
  assert.equal(currentDesign(redo(undo(completed))), currentDesign(completed));
  const invalid = previewDividerDrag(drag, 100_000);
  assert.equal(invalid.preview, drag.preview);
  assert.equal(finishDividerDrag(history, invalid, true), history);
  assert.equal(finishDividerDrag(history, drag, false), history);
  assert.equal(finishDividerDrag(completed, drag, true), completed);
});

test('H02 keeps 100 transitions and discards redo after a different valid edit', () => {
  let history = createHistory(aligned());
  for (let i = 1; i <= 101; i++) {
    const drag = previewDividerDrag(beginDividerDrag(history, 'top-cut'), 40_000 + i);
    history = finishDividerDrag(history, drag, true);
  }
  assert.equal(history.snapshots.length, 101);
  for (let i = 0; i < 101; i++) history = undo(history);
  assert.equal(currentDesign(history).root.children[0].dividers[0].offsetTicks, 40_001);
  assert.equal(recordDesign(history, { kind: 'applied', design: structuredClone(currentDesign(history)) }), history);
  assert.equal(recordDesign(history, { kind: 'confirmationRequired' }), history);
  const edit = previewDividerDrag(beginDividerDrag(history, 'bottom-cut'), 70_000);
  history = finishDividerDrag(history, edit, true);
  assert.equal(history.snapshots.length, 2);
  assert.equal(redo(history), history);
});
