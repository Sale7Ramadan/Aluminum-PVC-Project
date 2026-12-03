// الهدف: فحص معاينة الدمج، والجهة المحتفظ بها، والقيود والارتباطات وسجل التراجع.
// Purpose: Verify merge previews, branch retention, constraints, alignment groups, and undo history.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const reference = require('../../tests/fixtures/drawing-engine/v2-partial-divider.json');
const { validateDesign } = require('../dist/drawing-viewer/drawing-engine/constraints/validate-design.js');
const { drawingRemovalTarget, reviewDrawingRemoval } =
  require('../dist/drawing-viewer/app/drawing-editor/drawing-divider-removal.js');
const {
  applyDrawingRemoval, changeDrawingDimension, changeDrawingDrag, changeDrawingHistory,
  createDrawingEditSession, displayedDrawing,
} = require('../dist/drawing-viewer/app/drawing-editor/drawing-edit-session.js');

const leaf = id => ({ id, kind: 'leaf', assembly: null });
const glass = (id, assemblyId) => ({
  ...leaf(id), assembly: { kind: 'fixed', id: assemblyId, panel: { kind: 'fixed', id: assemblyId + '-glass' } },
});
const windowDesign = (root, alignmentGroups = []) => ({
  schemaVersion: 2, unit: 'mm', kind: 'window', extent: { widthTicks: 180_000_000, heightTicks: 140_000_000 },
  root, alignmentGroups,
});
const flat = () => windowDesign({
  id: 'frame', kind: 'split', axis: 'x', children: [leaf('left'), leaf('middle'), leaf('right')],
  dividers: [{ id: 'left-cut', offsetTicks: 30_000_000 }, { id: 'right-cut', offsetTicks: 85_000_000 }],
});
function rows(top, bottom, source) {
  const row = (id, first) => ({
    id, kind: 'split', axis: 'x', children: [first, leaf(id + '-right')],
    dividers: [{ id: id + '-cut', offsetTicks: 70_000_000 }],
  });
  return windowDesign({
    id: 'frame', kind: 'split', axis: 'y', children: [row('top', top), row('bottom', bottom)],
    dividers: [{ id: 'rows-cut', offsetTicks: 50_000_000 }],
  }, [{ id: 'aligned', axis: 'x', source, dividerIds: ['top-cut', 'bottom-cut'] }]);
}
function prepare(design, id) {
  const geometry = validateDesign(design);
  const target = drawingRemovalTarget(design, geometry, id);
  assert.ok(target);
  return keepId => reviewDrawingRemoval(design, geometry, target, keepId);
}

test('an empty-neighbor preview merges exactly the two adjacent cells into one history entry', () => {
  const design = flat();
  const initial = createDrawingEditSession(design);
  const proposal = prepare(design, 'left-cut')();
  assert.equal(proposal.kind, 'ready');
  assert.equal(displayedDrawing(initial), design);
  assert.equal(initial.history.snapshots.length, 1);
  const { commit } = proposal;
  assert.equal(commit.selectionId, 'left');
  assert.deepEqual(commit.bounds, { leftTicks: 0, topTicks: 0, widthTicks: 85_000_000, heightTicks: 140_000_000 });
  assert.deepEqual(commit.removedDividers.map(divider => divider.id), ['left-cut']);
  assert.equal(commit.design.root.children[1], design.root.children[2]);
  assert.deepEqual(commit.geometry.dividers.map(divider => divider.coordinateTicks), [85_000_000]);
  const applied = applyDrawingRemoval(initial, commit);
  assert.equal(applied.history.snapshots.length, 2);
  assert.equal(displayedDrawing(applied), commit.design);
  assert.equal(displayedDrawing(changeDrawingHistory(applied, 'undo')), design);
});

test('nested removal requires a side, preserves the chosen assembly, and reports discarded glass and links', () => {
  const design = rows(glass('top-left', 'top-assembly'), glass('bottom-left', 'bottom-assembly'), 'manual');
  const review = prepare(design, 'rows-cut');
  assert.equal(review().kind, 'chooseSide');
  assert.equal(review('not-a-neighbor').kind, 'rejected');
  const { commit } = review('bottom');
  assert.equal(commit.design.root.id, 'frame');
  assert.equal(commit.design.root.children[0].assembly.id, 'bottom-assembly');
  assert.equal(commit.selectionId, 'bottom-left');
  assert.deepEqual(commit.bounds, { leftTicks: 0, topTicks: 0, widthTicks: 180_000_000, heightTicks: 140_000_000 });
  assert.deepEqual(commit.removedDividers.map(divider => divider.id), ['rows-cut', 'top-cut']);
  assert.deepEqual(commit.removedAssemblies.map(assembly => assembly.id), ['top-assembly']);
  assert.deepEqual(commit.affectedGroups.map(({ id, before, remaining }) => [id, before, remaining]), [['aligned', 2, 0]]);
  const [retained] = commit.geometry.dividers;
  assert.deepEqual([retained.id, retained.startTicks, retained.endTicks], ['bottom-cut', 0, 140_000_000]);

  const applied = applyDrawingRemoval(createDrawingEditSession(design), commit);
  const undone = changeDrawingHistory(applied, 'undo');
  assert.equal(displayedDrawing(undone), design);
  assert.equal(displayedDrawing(undone).alignmentGroups.length, 1);
  assert.equal(displayedDrawing(changeDrawingHistory(undone, 'redo')), commit.design);
});

test('a locked retained branch is rejected, while choosing the other side discloses the discarded lock', () => {
  const design = structuredClone(reference.design);
  const review = prepare(design, 'v1');
  assert.equal(review().kind, 'chooseSide');
  const blocked = review('left');
  assert.equal(blocked.kind, 'rejected');
  assert.match(blocked.message, /عرض الخانة 1 المثبّت على 70 سم/);
  const allowed = review('right');
  assert.equal(allowed.kind, 'ready');
  assert.equal(allowed.commit.removedLocks, 1);
  assert.deepEqual(allowed.commit.removedAssemblies.map(({ id }) => id), ['swing1']);
  assert.equal(design.root.children[0].fixedSpan.x, 70_000_000);
});

test('removing a single full-span member preserves the remaining segment and its group', () => {
  const design = rows(leaf('top-left'), leaf('bottom-left'), 'fullSpan');
  const { commit } = prepare(design, 'bottom-cut')();
  assert.equal(commit.selectionId, 'bottom');
  assert.deepEqual(commit.removedDividers.map(divider => divider.id), ['bottom-cut']);
  assert.deepEqual(commit.affectedGroups.map(({ before, remaining }) => [before, remaining]), [[2, 1]]);
  assert.deepEqual(commit.design.alignmentGroups.map(group => group.dividerIds), [['top-cut']]);
  assert.equal(commit.design.root.children[0], design.root.children[0]);
});

test('the session rejects a stale removal preview and blocks it during a drag', () => {
  const design = flat();
  const initial = createDrawingEditSession(design);
  const { commit } = prepare(design, 'left-cut')();
  const drag = changeDrawingDrag(initial, { kind: 'begin', dividerId: 'left-cut' });
  assert.equal(applyDrawingRemoval(drag, commit), drag);
  const changed = changeDrawingDimension(initial, {
    target: { kind: 'divider', id: 'right-cut' }, field: 'position', text: '95',
  });
  const stale = applyDrawingRemoval(changed, commit);
  assert.match(stale.message.text, /اتغيّر المخطّط/);
  assert.equal(stale.history, changed.history);
  assert.notEqual(displayedDrawing(stale), commit.design);
});
