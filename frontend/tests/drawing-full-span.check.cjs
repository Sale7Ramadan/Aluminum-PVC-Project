// الهدف: فحص معاينة القاطع كامل المدى والنطاقات المتداخلة والتجميعات وسجل التراجع.
// Purpose: Verify full-span previews, nested scopes, assembly choices, and undo history.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const reference = require('../../tests/fixtures/drawing-engine/v2-partial-divider.json');
const { validateDesign } = require('../dist/drawing-viewer/drawing-engine/constraints/validate-design.js');
const { findSection } = require('../dist/drawing-viewer/drawing-engine/model/section-tree.js');
const { traceFullSpan } = require('../dist/drawing-viewer/drawing-engine/operations/add-full-span.js');
const { drawingFullSpanScopes, reviewDrawingFullSpan, reviewDrawingFullSpanAt } =
  require('../dist/drawing-viewer/app/drawing-editor/drawing-full-span.js');
const {
  applyDrawingFullSpan, changeDrawingDimension, changeDrawingDrag, changeDrawingHistory,
  createDrawingEditSession, displayedDrawing,
} = require('../dist/drawing-viewer/app/drawing-editor/drawing-edit-session.js');

const leaf = id => ({ kind: 'leaf', id, assembly: null });
const rows = (alignmentGroups = []) => ({
  schemaVersion: 2, kind: 'window', unit: 'mm', extent: { widthTicks: 180_000_000, heightTicks: 140_000_000 },
  root: {
    kind: 'split', id: 'frame', axis: 'y', dividers: [{ id: 'row-divider', offsetTicks: 70_000_000 }],
    children: [{
      kind: 'split', id: 'upper', axis: 'x', dividers: [{ id: 'upper-cut', offsetTicks: 80_000_000 }],
      children: [leaf('full-span-1'), leaf('upper-right')],
    }, leaf('lower')],
  },
  alignmentGroups,
});

function review(design, scopeId, axis, offset, choices = new Map()) {
  const geometry = validateDesign(design);
  const scope = drawingFullSpanScopes(design, geometry).find(item => item.id === scopeId);
  return reviewDrawingFullSpan(design, geometry, scope, axis, offset, choices);
}

test('full frame preview reuses the upper segment and records addition and linking together', () => {
  const design = rows();
  const original = structuredClone(design);
  const initial = createDrawingEditSession(design);
  const plan = review(design, 'frame', 'x', '٨٠');
  assert.deepEqual(plan.path.trace, traceFullSpan(validateDesign(design), design.root, 'x', 80_000_000));
  assert.deepEqual(plan.path.trace.targets.map(target => target.kind === 'existing' ? target.dividerId : target.leaf.id),
    ['upper-cut', 'lower']);
  assert.equal(plan.commit.dividerId, 'upper-cut');
  assert.equal(displayedDrawing(initial), design);
  assert.deepEqual(design, original);

  const added = applyDrawingFullSpan(initial, plan.commit);
  const result = displayedDrawing(added);
  const group = result.alignmentGroups[0];
  assert.equal(added.history.snapshots.length, 2);
  assert.equal(group.source, 'fullSpan');
  assert.notEqual(group.id, 'full-span-1');
  assert.equal(group.dividerIds[0], 'upper-cut');
  assert.equal(group.dividerIds.length, 2);
  const linked = validateDesign(result).dividers.filter(divider => group.dividerIds.includes(divider.id));
  assert.deepEqual(linked.map(({ coordinateTicks, startTicks, endTicks }) => [coordinateTicks, startTicks, endTicks]),
    [[80_000_000, 0, 70_000_000], [80_000_000, 70_000_000, 140_000_000]]);

  const moved = changeDrawingDimension(added, { target: { kind: 'divider', id: 'upper-cut' }, field: 'position', text: '95' });
  assert.deepEqual(validateDesign(displayedDrawing(moved)).dividers
    .filter(divider => group.dividerIds.includes(divider.id)).map(divider => divider.coordinateTicks), [95_000_000, 95_000_000]);
  const undone = changeDrawingHistory(added, 'undo');
  assert.equal(displayedDrawing(undone), design);
  assert.equal(displayedDrawing(changeDrawingHistory(undone, 'redo')), result);
});

test('an offset inside a nested scope becomes an exact physical coordinate and needs a choice for every assembly', () => {
  const design = structuredClone(reference.design);
  const choices = new Map([['right-top', 'first']]);
  const pending = review(design, 'right', 'x', '20.000001', choices);
  assert.equal(pending.path.atTicks, 90_000_001);
  assert.deepEqual(pending.path.trace.targets.map(target => target.leaf.id), ['right-top', 'right-bottom']);
  assert.equal(pending.commit, undefined);
  assert.equal(pending.needsAssemblyChoice, true);
  choices.set('right-bottom', 'remove');
  const plan = review(design, 'right', 'x', '20.000001', choices);
  const result = plan.commit.design;
  assert.equal(plan.commit.removesAssembly, true);
  const fixed = findSection(result.root, 'right-top').section.children;
  const sliding = findSection(result.root, 'right-bottom').section.children;
  assert.equal(fixed[0].assembly.panel.id, 'glass1');
  assert.equal(fixed[1].assembly, null);
  assert.ok(sliding.every(pane => pane.assembly === null));
  assert.equal(result.root.children[0], design.root.children[0]);
  const dividers = validateDesign(result).dividers.filter(divider => divider.coordinateTicks === 90_000_001);
  assert.deepEqual(dividers.map(({ startTicks, endTicks }) => [startTicks, endTicks]), [[0, 40_000_000], [40_000_000, 140_000_000]]);
  const restored = displayedDrawing(changeDrawingHistory(applyDrawingFullSpan(createDrawingEditSession(design), plan.commit), 'undo'));
  assert.equal(findSection(restored.root, 'right-bottom').section.assembly.id, 'slide1');
});

test('a full-span position supplied directly has the same scope and exact coordinates as the numeric tool', () => {
  const design = rows();
  const geometry = validateDesign(design);
  const placement = { scopeId: 'lower', axis: 'y', atTicks: 105_000_001 };
  const result = reviewDrawingFullSpanAt(design, geometry, placement);
  assert.deepEqual(result, review(design, 'lower', 'y', '35.000001'));
  assert.equal(result.needsAssemblyChoice, undefined);
  const cut = validateDesign(result.commit.design).dividers.find(divider => divider.id === result.commit.dividerId);
  assert.deepEqual([cut.coordinateTicks, cut.startTicks, cut.endTicks], [105_000_001, 0, 180_000_000]);
  assert.equal(reviewDrawingFullSpanAt(design, geometry, { ...placement, atTicks: 70_000_000 }).message.kind, 'error');
});

test('a dropped full-span position preserves the source until all required assembly decisions are supplied', () => {
  const design = structuredClone(reference.design);
  const geometry = validateDesign(design);
  const placement = { scopeId: 'right', axis: 'x', atTicks: 90_000_001 };
  const firstChoice = new Map([['right-top', 'second']]);
  const pending = reviewDrawingFullSpanAt(design, geometry, placement, firstChoice);
  assert.equal(pending.needsAssemblyChoice, true);
  assert.equal(pending.commit, undefined);
  assert.deepEqual(validateDesign(design), geometry);
  assert.equal(findSection(design.root, 'right-bottom').section.assembly.id, 'slide1');
  firstChoice.set('right-bottom', 'remove');
  const confirmed = reviewDrawingFullSpanAt(design, geometry, placement, firstChoice);
  assert.equal(confirmed.commit.removesAssembly, true);
  const session = applyDrawingFullSpan(createDrawingEditSession(design), confirmed.commit);
  assert.equal(session.history.snapshots.length, 2);
  assert.equal(displayedDrawing(changeDrawingHistory(session, 'undo')), design);
});

test('the same complete group is reported as existing and a conflicting group is rejected', () => {
  const restricted = rows([{ id: 'existing', axis: 'x', source: 'fullSpan', dividerIds: ['upper-cut'] }]);
  const conflict = review(restricted, 'frame', 'x', '80');
  assert.equal(conflict.commit, undefined);
  assert.equal(conflict.message.kind, 'error');
  assert.match(conflict.message.text, /ارتباط قائم/);
  const full = review(rows(), 'frame', 'x', '80').commit.design;
  const repeated = review(full, 'frame', 'x', '80');
  assert.equal(repeated.commit, undefined);
  assert.equal(repeated.message.kind, 'notice');
  assert.match(repeated.message.text, /مرتبطة أصلاً/);
});

test('horizontal full spans use the scope top and reject boundaries and stale commits', () => {
  const design = rows();
  const initial = createDrawingEditSession(design);
  const reviewAt = offset => review(design, 'lower', 'y', offset);
  assert.equal(reviewAt('35').path.atTicks, 105_000_000);
  assert.equal(reviewAt('70').path, undefined);
  assert.match(reviewAt('70').message.text, /حافتَي النطاق/);
  assert.equal(reviewAt('0').commit, undefined);
  const plan = reviewAt('35').commit;
  const drag = changeDrawingDrag(initial, { kind: 'begin', dividerId: 'row-divider' });
  assert.equal(applyDrawingFullSpan(drag, plan), drag);
  const updated = changeDrawingDimension(initial, { target: { kind: 'frame', id: 'frame' }, field: 'height', text: '150' });
  const stale = applyDrawingFullSpan(updated, plan);
  assert.equal(stale.history, updated.history);
  assert.match(stale.message.text, /اتغيّر المخطّط/);
});
