const assert = require('node:assert/strict');
const { test } = require('node:test');
const { solveCoordinates } = require('../dist/drawing-engine/constraints/solve-coordinates.js');
const { validateDesign } = require('../dist/drawing-engine/constraints/validate-design.js');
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
