const assert = require('node:assert/strict');
const { test } = require('node:test');
const { solveCoordinates } = require('../dist/drawing-engine/constraints/solve-coordinates.js');
const { validateDesign } = require('../dist/drawing-engine/constraints/validate-design.js');
const { linkDividers } = require('../dist/drawing-engine/operations/link-dividers.js');
const { moveDivider } = require('../dist/drawing-engine/operations/move-divider.js');
const { setFixedSpan } = require('../dist/drawing-engine/operations/set-fixed-span.js');
const { createHistory, recordDesign } = require('../dist/drawing-engine/history/design-history.js');
const { resizeFrame } = require('../dist/drawing-engine/operations/resize-frame.js');

const leaf = (id, fixedSpan) => ({ id, kind: 'leaf', assembly: null, ...(fixedSpan ? { fixedSpan } : {}) });
const split = (id, axis, cuts, children) => ({ id, kind: 'split', axis,
  dividers: cuts.map(([id, offsetTicks]) => ({ id, offsetTicks })), children });
const design = (root, alignmentGroups = []) => ({ schemaVersion: 2, unit: 'mm', kind: 'window',
  extent: { widthTicks: 100_000, heightTicks: 100_000 }, root, alignmentGroups });
const xs = value => new Map(validateDesign(value).dividers.map(item => [item.id, item.coordinateTicks]));

test('nested resizing preserves a fixed width while solving parent and child coordinates together', () => {
  const original = design(split('frame', 'x', [['outer', 40_000]], [
    leaf('left'), split('right', 'x', [['inner', 30_000]], [leaf('free'), leaf('fixed', { x: 30_000 })]),
  ]));
  const result = resizeFrame(original, { widthTicks: 120_000, heightTicks: 100_000 });
  assert.equal(result.kind, 'applied');
  assert.deepEqual([...xs(result.design)], [['outer', 48_000], ['inner', 90_000]]);
  assert.deepEqual([...xs(original)], [['outer', 40_000], ['inner', 70_000]]);
});

test('general resizing preserves three members and two groups across nested branches', () => {
  const row = (id, fixed) => split(id, 'x', [[id + '-a', 30_000], [id + '-b', 70_000]], [
    leaf(id + '-left', fixed ? { x: 30_000 } : undefined), leaf(id + '-mid'), leaf(id + '-right'),
  ]);
  const root = split('frame', 'y', [['top', 30_000]], [
    row('one', true), split('rest', 'y', [['lower', 40_000]], [row('two'), row('three')]),
  ]);
  const groups = ['a', 'b'].map(key => ({ id: key, axis: 'x', source: 'manual',
    dividerIds: ['one', 'two', 'three'].map(row => row + '-' + key) }));
  const original = design(root, groups);
  const result = resizeFrame(original, { widthTicks: 120_000, heightTicks: 120_000 });
  const reversed = resizeFrame(design(root, [...groups].reverse()), { widthTicks: 120_000, heightTicks: 120_000 });
  assert.equal(result.kind, 'applied');
  assert.deepEqual(reversed.design.root, result.design.root);
  for (const id of ['one', 'two', 'three']) {
    assert.equal(xs(result.design).get(id + '-a'), 30_000);
    assert.equal(xs(result.design).get(id + '-b'), 84_000);
  }
});

test('coordinate optimizer matches enumeration for nested rational target terms', () => {
  for (let span = 5; span <= 11; span++) {
    for (let pin = 0; pin <= span; pin++) {
      const equalities = [{ from: 0, to: 1, distance: span }, ...(pin ? [{ from: 0, to: 3, distance: pin }] : [])];
      const minimums = [{ from: 0, to: 2, distance: 1 }, { from: 2, to: 3, distance: 1 }, { from: 3, to: 1, distance: 1 }];
      const preferences = [
        { denominator: 5, terms: [{ index: 2, coefficient: 5 }, { index: 1, coefficient: -2 }] },
        { denominator: 3, terms: [{ index: 3, coefficient: 3 }, { index: 2, coefficient: -2 }, { index: 1, coefficient: -1 }] },
      ];
      let expected;
      let cost = Infinity;
      for (let a = 1; a < span; a++) {
        for (let b = a + 1; b < span; b++) {
          if (pin && b !== pin) continue;
          const next = 3 * Math.abs(5 * a - 2 * span) + 5 * Math.abs(3 * b - 2 * a - span);
          if (next < cost) {
            expected = [0, span, a, b];
            cost = next;
          }
        }
      }
      assert.deepEqual(solveCoordinates({ span, guess: [0, span, 2, 4], equalities, minimums, preferences }), expected);
    }
  }
});

test('O09 retains a three-divider alignment and previous history when a replacement lock conflicts', () => {
  const row = (id, coordinate) => split(id, 'x', [[id + '-divider', coordinate]], [
    leaf(id + '-left'), leaf(id + '-right'),
  ]);
  const root = split('frame', 'y', [['top-boundary', 30_000], ['bottom-boundary', 70_000]], [
    row('top', 40_000), row('middle', 45_000), row('bottom', 42_000),
  ]);
  const original = design(root);
  const anchor = 'top-divider';
  const members = [anchor, 'middle-divider', 'bottom-divider'];
  const aligned = linkDividers(original, { groupId: 'shared', dividerIds: members, anchorDividerId: anchor });
  assert.equal(aligned.kind, 'applied');
  assert.deepEqual(members.map(id => xs(aligned.design).get(id)), [40_000, 40_000, 40_000]);
  const moved = moveDivider(aligned.design, { dividerId: 'bottom-divider', atTicks: 41_000 });
  assert.deepEqual(members.map(id => xs(moved.design).get(id)), [41_000, 41_000, 41_000]);

  const first = setFixedSpan(aligned.design, { sectionId: 'top-left', axis: 'x', spanTicks: 40_000 });
  const second = setFixedSpan(first.design, { sectionId: 'middle-left', axis: 'x', spanTicks: 40_000 });
  const history = [aligned, first, second].reduce(recordDesign, createHistory(original));
  const denied = setFixedSpan(second.design, { sectionId: 'top-left', axis: 'x', spanTicks: 45_000 });
  assert.equal(denied.kind, 'rejected');
  assert.equal(denied.error.code, 'CONSTRAINT_CONFLICT');
  assert.ok(denied.error.relatedElementIds.includes('middle-left'));
  assert.ok(denied.error.relatedElementIds.includes('top-divider'));
  assert.equal(recordDesign(history, denied), history);
  assert.equal(second.design.root.children[0].children[0].fixedSpan.x, 40_000);
  assert.deepEqual(second.design.alignmentGroups[0].dividerIds, members);
});

test('O08 solves identical physical geometry when group order, members and display direction change', () => {
  const row = id => split(id, 'x', [[id + '-a', 40_000], [id + '-b', 70_000]], [
    leaf(id + '-left'), leaf(id + '-center'), leaf(id + '-right'),
  ]);
  const root = split('frame', 'y', [['rows', 30_000]], [row('upper'), row('lower')]);
  root.children[0].children[0].fixedSpan = { x: 40_000 };
  const groups = ['a', 'b'].map(id => ({
    id, axis: 'x', source: 'manual', dividerIds: ['upper-' + id, 'lower-' + id],
  }));
  const forward = design(root, groups);
  const reverse = design(root, [...groups].reverse().map(group => ({ ...group, dividerIds: [...group.dividerIds].reverse() })));
  // The hypothetical display flips a label, but the editor supplies the same inside-view tick coordinate.
  const previews = [
    { direction: 'ltr', design: forward, pixels: 74 },
    { direction: 'rtl', design: reverse, pixels: 26 },
  ].map(item => moveDivider(item.design, {
    dividerId: 'lower-b', atTicks: (item.direction === 'ltr' ? item.pixels : 100 - item.pixels) * 1_000,
  }));
  assert.ok(previews.every(item => item.kind === 'applied'));
  assert.deepEqual(previews[0].design.root, previews[1].design.root);
  assert.equal(xs(previews[1].design).get('upper-b'), 74_000);
});
