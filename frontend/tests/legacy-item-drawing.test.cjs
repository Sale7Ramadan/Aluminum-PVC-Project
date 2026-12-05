// الهدف: اختبار إعادة فتح رسومات القطع القديمة بأبعادها الأصلية وقواطعها القابلة للتحرير.
// Purpose: Verify that legacy item drawings reopen with their exact dimensions and editable dividers.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { validateDesign } = require('../dist/drawing-engine/constraints/validate-design.js');
const { moveDivider } = require('../dist/drawing-engine/operations/move-divider.js');
const { readItemDrawing } = require('../dist/drawing-engine/serialization/legacy-item-drawing.js');
const { readLayout } = require('../dist/drawing-engine/serialization/layout-codec.js');

const extent = { widthCm: 123.45, heightCm: 100 };
const crossed = JSON.stringify({ verticalDividers: [66.67, 33.33], horizontalDividers: [25] });
const segments = (geometry, axis) => geometry.dividers
  .filter(divider => divider.axis === axis)
  .map(({ coordinateTicks, startTicks, endTicks }) => [coordinateTicks, startTicks, endTicks]);

test('a blank legacy piece and either single-axis split keep their exact size and bounds', () => {
  const cases = [
    { verticalDividers: [], horizontalDividers: [], axis: null, divider: null },
    { verticalDividers: [33.33], horizontalDividers: [], axis: 'x', divider: [41_145_885, 0, 100_000_000] },
    { verticalDividers: [], horizontalDividers: [25], axis: 'y', divider: [25_000_000, 0, 123_450_000] },
  ];
  for (const { axis, divider, ...legacy } of cases) {
    const { design, geometry } = readItemDrawing(JSON.stringify(legacy), extent);
    assert.deepEqual(design.extent, { widthTicks: 123_450_000, heightTicks: 100_000_000 });
    assert.deepEqual(design.alignmentGroups, []);
    assert.equal(geometry.sectionCount, axis === null ? 1 : 2);
    assert.deepEqual(segments(geometry, axis), divider ? [divider] : []);
    assert.equal(geometry.dividers.length, divider ? 1 : 0);
  }
});

test('intersecting legacy cuts retain exact coordinates, complete spans and original measurements', () => {
  const saved = readLayout(crossed, extent);
  const { design, geometry } = readItemDrawing(crossed, extent);
  assert.deepEqual(segments(geometry, 'y'), [[25_000_000, 0, 123_450_000]]);
  assert.deepEqual(segments(geometry, 'x'), [
    [41_145_885, 0, 25_000_000], [82_304_115, 0, 25_000_000],
    [41_145_885, 25_000_000, 100_000_000], [82_304_115, 25_000_000, 100_000_000],
  ]);
  assert.equal(geometry.dividerLengthTicks, saved.measurements.dividerLengthTicks);
  assert.equal(geometry.sectionCount, 6);
  assert.equal(design.alignmentGroups.length, 2);
  assert.ok(design.alignmentGroups.every(group => group.source === 'fullSpan' && group.dividerIds.length === 2));
  assert.ok(design.root.children.every(branch => branch.children.every(leaf => leaf.assembly === null)));
});

test('editing either physical axis keeps the other cut continuous and leaves the starting drawing intact', () => {
  const { design, geometry } = readItemDrawing(crossed, extent);
  const verticalId = geometry.dividers.find(divider => divider.axis === 'x').id;
  const horizontalId = geometry.dividers.find(divider => divider.axis === 'y').id;
  const movedVertical = moveDivider(design, { dividerId: verticalId, atTicks: 45_000_000 });
  assert.equal(movedVertical.kind, 'applied');
  const withVertical = validateDesign(movedVertical.design);
  assert.equal(segments(withVertical, 'x').filter(([position]) => position === 45_000_000).length, 2);
  assert.deepEqual(segments(withVertical, 'y'), segments(geometry, 'y'));

  const movedHorizontal = moveDivider(movedVertical.design, { dividerId: horizontalId, atTicks: 30_000_000 });
  assert.equal(movedHorizontal.kind, 'applied');
  const result = validateDesign(movedHorizontal.design);
  assert.deepEqual(segments(result, 'y'), [[30_000_000, 0, 123_450_000]]);
  assert.deepEqual(segments(result, 'x').filter(([position]) => position === 45_000_000), [
    [45_000_000, 0, 30_000_000], [45_000_000, 30_000_000, 100_000_000],
  ]);
  assert.deepEqual(validateDesign(design), geometry);
});

test('the smaller root partition fits dense legacy grids when representable and reports the actual capacity limit otherwise', () => {
  const cuts = count => Array.from({ length: count }, (_, index) => (index + 1) * 4);
  for (const [vertical, horizontal] of [[11, 19], [19, 11]]) {
    const json = JSON.stringify({ verticalDividers: cuts(vertical), horizontalDividers: cuts(horizontal) });
    const { geometry } = readItemDrawing(json, extent);
    assert.equal(geometry.sections.length, 253);
    assert.equal(geometry.sectionCount, 240);
  }
  const tooDense = JSON.stringify({ verticalDividers: cuts(20), horizontalDividers: cuts(20) });
  assert.equal(readLayout(tooDense, extent).measurements.sectionCount, 441);
  assert.throws(() => readItemDrawing(tooDense, extent), { code: 'LIMIT_EXCEEDED' });
});

test('invalid legacy positions are rejected by the saved-layout reader', () => {
  const invalid = JSON.stringify({ verticalDividers: [50, 50], horizontalDividers: [] });
  assert.throws(() => readItemDrawing(invalid, extent), { code: 'INVALID_LEGACY' });
});
