const assert = require('node:assert/strict');
const { test } = require('node:test');
const { addFullSpan } = require('../dist/drawing-engine/operations/add-full-span.js');
const { snapDivider } = require('../dist/drawing-engine/operations/snap-divider.js');
const { moveDivider } = require('../dist/drawing-engine/operations/move-divider.js');
const { unlinkDivider } = require('../dist/drawing-engine/operations/unlink-divider.js');
const { validateDesign } = require('../dist/drawing-engine/constraints/validate-design.js');
const { createHistory, recordDesign } = require('../dist/drawing-engine/history/design-history.js');

const leaf = id => ({ id, kind: 'leaf', assembly: null });
const split = (id, axis, cut, offsetTicks, children) =>
  ({ id, kind: 'split', axis, dividers: [{ id: cut, offsetTicks }], children });
const rows = (upper = leaf('top'), lower = leaf('bottom')) => ({
  schemaVersion: 2, kind: 'window', unit: 'mm', extent: { widthTicks: 10_000_000, heightTicks: 10_000_000 },
  root: split('root', 'y', 'rows', 4_000_000, [upper, lower]), alignmentGroups: [],
});
const cut = id => ({ dividerId: id, childIds: [id + '-left', id + '-right'] });
const coords = design => new Map(validateDesign(design).dividers.map(item => [item.id, item.coordinateTicks]));

test('O04 adds a full-span group, moves both segments, unlinks and moves independently', () => {
  const design = rows();
  const command = { scopeId: 'root', axis: 'x', atTicks: 3_000_000, groupId: 'full', cuts: [cut('top-cut'), cut('bottom-cut')] };
  const aligned = addFullSpan(design, command);
  assert.equal(aligned.kind, 'applied');
  assert.deepEqual(aligned.design.alignmentGroups, [
    { id: 'full', source: 'fullSpan', axis: 'x', dividerIds: ['top-cut', 'bottom-cut'] },
  ]);
  assert.equal(addFullSpan(aligned.design, { ...command, cuts: [] }).kind, 'unchanged');

  const moved = moveDivider(aligned.design, { dividerId: 'top-cut', atTicks: 5_000_000 });
  assert.equal(moved.kind, 'applied');
  assert.equal(coords(moved.design).get('bottom-cut'), 5_000_000);
  const unlinked = unlinkDivider(moved.design, { dividerId: 'bottom-cut' });
  assert.deepEqual(unlinked.design.alignmentGroups[0].dividerIds, ['top-cut']);
  const independent = moveDivider(unlinked.design, { dividerId: 'top-cut', atTicks: 6_000_000 });
  assert.equal(coords(independent.design).get('top-cut'), 6_000_000);
  assert.equal(coords(independent.design).get('bottom-cut'), 5_000_000);

  const history = [aligned, moved, unlinked, independent].reduce(recordDesign, createHistory(design));
  assert.equal(history.snapshots.length, 5);
});

test('full-span uses an existing cut and refuses partial groups or unconfirmed configured cuts', () => {
  const top = split('top', 'x', 'top-cut', 3_000_000, [leaf('left'), leaf('right')]);
  const bottom = leaf('bottom');
  bottom.assembly = { id: 'glass', kind: 'fixed', panel: { id: 'pane', kind: 'fixed' } };
  const design = rows(top, bottom);
  const command = { scopeId: 'root', axis: 'x', atTicks: 3_000_000, groupId: 'full', cuts: [cut('bottom-cut')] };
  const pending = addFullSpan(design, command);
  assert.deepEqual(pending.affectedIds, ['bottom', 'glass', 'pane']);
  const selection = { ...command, cuts: [{ ...cut('bottom-cut'), keepAssemblyIn: null }] };
  const plan = addFullSpan(design, selection);
  const applied = addFullSpan(design, { ...selection, planId: plan.planId });
  assert.equal(applied.kind, 'applied');
  assert.equal(applied.design.root.children[0], top);
  assert.deepEqual(applied.design.alignmentGroups[0].dividerIds, ['top-cut', 'bottom-cut']);

  const partial = { ...design, alignmentGroups: [{ id: 'existing', axis: 'x', source: 'fullSpan', dividerIds: ['top-cut'] }] };
  assert.equal(addFullSpan(partial, command).error.code, 'INVALID_ALIGNMENT');
  const one = addFullSpan(design, { ...command, scopeId: 'top', cuts: [] });
  assert.deepEqual(one.design.alignmentGroups[0].dividerIds, ['top-cut']);
});

test('O05 prefers a physical guide on ties and creates no persistent relationship', () => {
  const design = rows(
    split('top', 'x', 'moving', 2_000_000, [leaf('tl'), leaf('tr')]),
    split('bottom', 'x', 'guide', 4_000_000, [leaf('bl'), leaf('br')]),
  );
  const snapped = snapDivider(design, {
    dividerId: 'moving', atTicks: 4_100_000, toleranceTicks: 100_000,
    targets: [{ id: 'grid', kind: 'grid', atTicks: 4_200_000 }, { id: 'guide', kind: 'guide', atTicks: 4_000_000 }],
  });
  assert.equal(snapped.target.id, 'guide');
  assert.equal(coords(snapped.design).get('moving'), 4_000_000);
  assert.equal(snapped.design.alignmentGroups, design.alignmentGroups);
  const independent = moveDivider(snapped.design, { dividerId: 'guide', atTicks: 5_000_000 });
  assert.equal(coords(independent.design).get('moving'), 4_000_000);
});

test('snapping skips a rejected target and uses ordinary movement beyond the tolerance', () => {
  const design = rows(split('top', 'x', 'moving', 2_000_000, [leaf('tl'), leaf('tr')]));
  const snapped = snapDivider(design, {
    dividerId: 'moving', atTicks: 1, toleranceTicks: 3,
    targets: [{ id: 'edge', kind: 'guide', atTicks: 0 }, { id: 'next', kind: 'grid', atTicks: 3 }],
  });
  assert.equal(snapped.target.id, 'next');
  const ordinary = snapDivider(design, {
    dividerId: 'moving', atTicks: 100, toleranceTicks: 1, targets: [{ id: 'other', kind: 'guide', atTicks: 200 }],
  });
  assert.equal(ordinary.target, undefined);
  assert.equal(coords(ordinary.design).get('moving'), 100);
});
