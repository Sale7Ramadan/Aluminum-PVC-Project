// الهدف: فحص معاينة الربط وفك العضوية وحماية المواضع والقيود وسجل التعديلات.
// Purpose: Verify alignment previews, group removal, coordinate preservation, constraints, and edit history.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { validateDesign } = require('../dist/drawing-viewer/drawing-engine/constraints/validate-design.js');
const {
  drawingAlignmentOptions, reviewDrawingLink, reviewDrawingUnlink,
} = require('../dist/drawing-viewer/app/drawing-editor/drawing-alignment.js');
const {
  applyDrawingAlignment, changeDrawingDimension, changeDrawingDrag, changeDrawingHistory,
  createDrawingEditSession, displayedDrawing,
} = require('../dist/drawing-viewer/app/drawing-editor/drawing-edit-session.js');

function workshopWindow(positions = [80_000_000, 110_000_000], closeLower = false) {
  const leaf = id => ({ kind: 'leaf', id, assembly: null });
  const children = positions.map((offsetTicks, index) => {
    const id = 'row-' + index;
    const dividers = [{ id: 'cut-' + index, offsetTicks }];
    if (index === 1 && closeLower) dividers.unshift({ id: 'near-cut', offsetTicks: 100_000_000 });
    return {
      kind: 'split', id, axis: 'x', dividers,
      children: Array.from({ length: dividers.length + 1 }, (_, i) => leaf(`${id}-pane-${i}`)),
    };
  });
  return {
    schemaVersion: 2, kind: 'window', unit: 'mm', extent: { widthTicks: 180_000_000, heightTicks: 140_000_000 },
    root: { kind: 'split', id: 'frame', axis: 'y', children, dividers: children.slice(1).map((_, index) => ({
      id: 'horizontal-' + index, offsetTicks: (index + 1) * 40_000_000,
    })) },
    alignmentGroups: [],
  };
}

const link = (design, id, members) => reviewDrawingLink(design, validateDesign(design), id, members);
const unlink = (design, id) => reviewDrawingUnlink(design, validateDesign(design), id);
const coords = design => Object.fromEntries(validateDesign(design).dividers.map(({ id, coordinateTicks }) => [id, coordinateTicks]));
const move = (session, id, text) => changeDrawingDimension(session, {
  target: { kind: 'divider', id }, field: 'position', text,
});

test('the link preview pins the exact reference and shows every changed coordinate', () => {
  const design = workshopWindow([80_000_001, 110_000_000], true);
  const old = structuredClone(design);
  const layout = validateDesign(design);
  const options = drawingAlignmentOptions(design, layout, 'cut-0');
  assert.equal(options.anchor.coordinateTicks, 80_000_001);
  assert.deepEqual(options.candidates.map(divider => divider.id), ['near-cut', 'cut-1']);
  const review = link(design, 'cut-0', ['cut-1']);
  assert.equal(review.kind, 'ready');
  const { commit } = review;
  const after = coords(commit.design);
  assert.equal(after['cut-0'], 80_000_001);
  assert.equal(after['cut-1'], 80_000_001);
  assert.ok(after['near-cut'] < 80_000_001);
  assert.deepEqual(commit.changes.map(change => [change.id, change.before, change.after]), [
    ['near-cut', 100_000_000, after['near-cut']], ['cut-1', 110_000_000, 80_000_001],
  ]);
  assert.deepEqual(design, old);
});

test('linking and unlinking two dividers is one reversible history entry each', () => {
  const design = workshopWindow();
  const initial = createDrawingEditSession(design);
  const linked = applyDrawingAlignment(initial, link(design, 'cut-0', ['cut-1']).commit);
  assert.equal(linked.history.snapshots.length, 2);
  const moved = move(linked, 'cut-0', '90');
  const beforeUnlink = displayedDrawing(moved);
  assert.equal(coords(beforeUnlink)['cut-1'], 90_000_000);
  const unlinked = applyDrawingAlignment(moved, unlink(beforeUnlink, 'cut-1').commit);
  const independent = displayedDrawing(unlinked);
  assert.equal(unlinked.history.snapshots.length, 4);
  assert.deepEqual(independent.alignmentGroups, []);
  assert.equal(independent.root, beforeUnlink.root);
  assert.deepEqual(coords(independent), coords(beforeUnlink));
  assert.equal(coords(displayedDrawing(move(unlinked, 'cut-0', '95')))['cut-1'], 90_000_000);
  const undone = changeDrawingHistory(unlinked, 'undo');
  assert.equal(displayedDrawing(undone), beforeUnlink);
  assert.equal(displayedDrawing(changeDrawingHistory(undone, 'redo')), independent);
  assert.equal(displayedDrawing(changeDrawingHistory(linked, 'undo')), design);
  assert.equal(unlink(independent, 'cut-1').kind, 'unchanged');
});

test('unlinking preserves two remaining manual members or a single full-span member', () => {
  const design = workshopWindow([80_000_000, 110_000_000, 120_000_000]);
  const linked = link(design, 'cut-0', ['cut-1', 'cut-2']).commit.design;
  const partial = unlink(linked, 'cut-1').commit.design;
  assert.deepEqual(partial.alignmentGroups.map(group => group.dividerIds), [['cut-0', 'cut-2']]);
  assert.deepEqual(coords(partial), coords(linked));
  const options = drawingAlignmentOptions(partial, validateDesign(partial), 'cut-1');
  assert.deepEqual(options.candidates, []);
  assert.equal(link(partial, 'cut-1', ['cut-0']).kind, 'rejected');

  const full = workshopWindow([80_000_000, 80_000_000]);
  full.alignmentGroups = [{ id: 'full', axis: 'x', source: 'fullSpan', dividerIds: ['cut-0', 'cut-1'] }];
  const one = unlink(full, 'cut-1').commit.design;
  assert.deepEqual(one.alignmentGroups, [{ id: 'full', axis: 'x', source: 'fullSpan', dividerIds: ['cut-0'] }]);
  assert.equal(one.root, full.root);
  assert.deepEqual(unlink(one, 'cut-0').commit.design.alignmentGroups, []);
});

test('a remaining full-span member can move alone and link with the detached divider in one reversible step', () => {
  const full = workshopWindow([80_000_000, 80_000_000]);
  full.alignmentGroups = [{ id: 'full', axis: 'x', source: 'fullSpan', dividerIds: ['cut-0', 'cut-1'] }];
  const detached = applyDrawingAlignment(createDrawingEditSession(full), unlink(full, 'cut-1').commit);
  const independent = move(detached, 'cut-1', '110');
  const before = displayedDrawing(independent);
  assert.equal(coords(before)['cut-0'], 80_000_000);
  assert.equal(coords(before)['cut-1'], 110_000_000);

  for (const [anchor, candidate] of [['cut-0', 'cut-1'], ['cut-1', 'cut-0']]) {
    const options = drawingAlignmentOptions(before, validateDesign(before), anchor);
    assert.equal(options.group, undefined);
    assert.deepEqual(options.candidates.map(divider => divider.id), [candidate]);
  }

  const linked = applyDrawingAlignment(independent, link(before, 'cut-1', ['cut-0']).commit);
  const after = displayedDrawing(linked);
  assert.equal(linked.history.snapshots.length, independent.history.snapshots.length + 1);
  assert.deepEqual(after.alignmentGroups, [{ id: 'alignment-1', axis: 'x', source: 'manual', dividerIds: ['cut-1', 'cut-0'] }]);
  assert.equal(coords(after)['cut-0'], 110_000_000);
  assert.deepEqual(coords(displayedDrawing(move(linked, 'cut-0', '120'))), { ...coords(after), 'cut-0': 120_000_000, 'cut-1': 120_000_000 });
  const undone = changeDrawingHistory(linked, 'undo');
  assert.equal(displayedDrawing(undone), before);
  assert.equal(displayedDrawing(changeDrawingHistory(undone, 'redo')), after);
});

test('incompatible axes and locked dimensions reject the link and old previews cannot be applied', () => {
  const locked = workshopWindow();
  locked.root.children[1].children[0].fixedSpan = { x: 110_000_000 };
  const rejected = link(locked, 'cut-0', ['cut-1']);
  assert.equal(rejected.kind, 'rejected');
  assert.match(rejected.message, /مثبّت على 110 سم/);
  assert.match(link(locked, 'cut-0', ['horizontal-0']).message, /نفس اتجاه/);
  assert.equal(link(locked, 'cut-0', []).kind, 'pending');

  const design = workshopWindow();
  const initial = createDrawingEditSession(design);
  const plan = link(design, 'cut-0', ['cut-1']).commit;
  const activeDrag = changeDrawingDrag(initial, { kind: 'begin', dividerId: 'cut-0' });
  assert.equal(applyDrawingAlignment(activeDrag, plan), activeDrag);
  const updated = move(initial, 'cut-0', '85');
  const stale = applyDrawingAlignment(updated, plan);
  assert.equal(stale.history, updated.history);
  assert.match(stale.message.text, /اتغيّر المخطّط/);
});
