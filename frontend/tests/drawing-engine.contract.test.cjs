const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { readLayout, writeDesignV2 } = require('../dist/drawing-engine/serialization/layout-codec.js');
const { solveFlatSplit } = require('../dist/drawing-engine/constraints/solve-flat-split.js');
const { resizeFrame } = require('../dist/drawing-engine/operations/resize-frame.js');
const { resizeSection } = require('../dist/drawing-engine/operations/resize-section.js');
const { setFixedSpan } = require('../dist/drawing-engine/operations/set-fixed-span.js');
const { splitSection } = require('../dist/drawing-engine/operations/split-section.js');
const { removeDivider } = require('../dist/drawing-engine/operations/remove-divider.js');
const { createHistory, recordDesign } = require('../dist/drawing-engine/history/design-history.js');
const { moveDivider } = require('../dist/drawing-engine/operations/move-divider.js');
const { linkDividers } = require('../dist/drawing-engine/operations/link-dividers.js');
const { unlinkDivider } = require('../dist/drawing-engine/operations/unlink-divider.js');

function fixture(name) {
  return JSON.parse(readFileSync(join(__dirname, '../../tests/fixtures/drawing-engine', name + '.json'), 'utf8'));
}

function readDesign(design) {
  return readLayout(JSON.stringify(design));
}

function rejectsDesign(design, code, elementId) {
  assert.throws(() => readDesign(design), { code, elementId });
}

function leaf(id) {
  return { id, kind: 'leaf', assembly: null };
}

function emptyDesign(widthTicks = 10_000_000, heightTicks = 10_000_000) {
  return { schemaVersion: 2, unit: 'mm', kind: 'window', extent: { widthTicks, heightTicks }, root: leaf('frame'), alignmentGroups: [] };
}

function partition(id, axis, dividerId, offsetTicks, children) {
  return { id, kind: 'split', axis, dividers: [{ id: dividerId, offsetTicks }], children };
}

function flatSplit(widths, pinnedChildren = [], axis = 'x') {
  let offset = 0;
  const dividers = widths.slice(0, -1).map((width, index) => {
    offset += width;
    return { id: 'cut-' + index, offsetTicks: offset };
  });
  const children = widths.map((width, index) => pinnedChildren.includes(index)
    ? { ...leaf('cell-' + index), fixedSpan: { [axis]: width } }
    : leaf('cell-' + index));
  return { id: 'flat', kind: 'split', axis, dividers, children };
}

function linkedDividerDesign() {
  const design = emptyDesign(180_000_000, 140_000_000);
  const top = partition('top', 'x', 'top-divider', 70_000_000, [leaf('top-left'), leaf('top-right')]);
  const bottom = partition('bottom', 'x', 'bottom-divider', 50_000_000, [leaf('bottom-left'), leaf('bottom-right')]);
  const bottomRow = partition('bottom-row', 'x', 'row-start', 20_000_000, [leaf('side'), bottom]);
  design.root = partition('frame', 'y', 'rows', 70_000_000, [top, bottomRow]);
  design.alignmentGroups = [{ id: 'aligned', axis: 'x', source: 'manual', dividerIds: ['top-divider', 'bottom-divider'] }];
  return design;
}

test('V1 reads stored percentages at their exact positions', () => {
  const { extent, layout, expected } = fixture('v1-precision');
  const input = JSON.stringify(layout);
  const v1 = readLayout(input, extent);
  assert.equal(v1.schemaVersion, 1);
  assert.deepEqual(v1.verticalDividers, layout.verticalDividers);
  assert.deepEqual(v1.verticalDividersTicks, expected.verticalDividersTicks);
  assert.deepEqual(v1.horizontalDividersTicks, expected.horizontalDividersTicks);
  assert.equal(v1.measurements.sectionCount, expected.sectionCount);
  assert.throws(() => readLayout(input, { ...extent, widthCm: 123.451 }), { code: 'INVALID_LEGACY' });
});

test('V2 derives the shared unequal, nested layout and survives a round trip', () => {
  const { design, expected } = fixture('v2-partial-divider');
  const v2 = readDesign(design);
  const { geometry } = v2;
  assert.equal(geometry.perimeterTicks, expected.perimeterTicks);
  assert.equal(geometry.dividerLengthTicks, expected.dividerLengthTicks);
  assert.equal(String(geometry.areaSquareTicks), expected.areaSquareTicks);
  assert.equal(geometry.sectionCount, expected.sectionCount);
  for (const section of expected.sections) {
    const { bounds } = geometry.sections.find(actual => actual.id === section.id);
    assert.equal(bounds.widthTicks, section.widthTicks);
    assert.equal(bounds.heightTicks, section.heightTicks);
  }
  const { sectionId, ...partial } = geometry.dividers.find(divider => divider.id === expected.partialDivider.id);
  assert.equal(sectionId, 'right');
  assert.deepEqual(partial, expected.partialDivider);
  assert.deepEqual(readLayout(writeDesignV2(v2.design)), v2);
});

test('constraints use frame coordinates and keep fixed spans exact', () => {
  const { design, expected } = fixture('invalid-alignment');
  rejectsDesign(design, expected.code, expected.elementId);

  // The lower divider is 30 cm inside a section starting 10 cm from the left.
  const bottom = design.root.children[1];
  bottom.dividers[0].offsetTicks = 30_000_000;
  design.root.children[1] = {
    id: 'bottom-wrap', kind: 'split', axis: 'x',
    dividers: [{ id: 'offset-origin', offsetTicks: 10_000_000 }],
    children: [leaf('notch'), bottom],
  };
  assert.equal(readDesign(design).geometry.dividers.find(item => item.id === 'v-bottom').coordinateTicks, 40_000_000);
  design.alignmentGroups[0].dividerIds[1] = 'h';
  rejectsDesign(design, 'INVALID_ALIGNMENT', 'group');
  design.alignmentGroups[0].dividerIds[1] = 'missing';
  rejectsDesign(design, 'INVALID_ALIGNMENT', 'group');
  design.alignmentGroups[0].dividerIds[1] = 'v-bottom';
  design.root.children[0].children[0].fixedSpan.x++;
  rejectsDesign(design, 'INVALID_FIXED_SPAN', 'top-left');
});

test('opening mechanisms are independent of the placement axis and tracks have valid references', () => {
  const { design } = fixture('v2-partial-divider');
  const swing = design.root.children[0].assembly;
  swing.panels = [
    { panel: { id: 'tilt', kind: 'tilt', pivotEdge: 'bottom', swing: 'inward' }, startTicks: 0, endTicks: 50_000_000 },
    {
      panel: { id: 'tilt-turn', kind: 'tiltTurn', hingeEdge: 'right', tiltPivotEdge: 'top', turnSwing: 'outward', tiltSwing: 'inward' },
      startTicks: 50_000_000, endTicks: 140_000_000,
    },
  ];
  assert.deepEqual(readDesign(design).design.root.children[0].assembly, swing);
  const sliding = design.root.children[1].children[1].assembly;
  sliding.panels[1].panel.trackId = 'missing';
  rejectsDesign(design, 'INVALID_ASSEMBLY', 'sash1');
  sliding.panels[1].panel.trackId = 'back';
  rejectsDesign(design, 'INVALID_ASSEMBLY', 'sash1');
  sliding.panels[1].panel.trackId = 'front';
  sliding.panels[1].startTicks = 65_000_000;
  rejectsDesign(design, 'INVALID_ASSEMBLY', 'sash1');
});

test('the V2 reader rejects invalid contracts and handles the maximum frame exactly', () => {
  const design = emptyDesign(10_000_000_000, 10_000_000_000);
  const json = JSON.stringify(design);
  assert.equal(readLayout(json).geometry.areaSquareTicks, 100_000_000_000_000_000_000n);
  assert.throws(() => readLayout(json.replace('10000000000', '10000000000.00000000001')), { code: 'INVALID_CONTRACT' });
  assert.throws(() => readLayout(json.replace('"assembly":null', '"unknown":null')), { code: 'INVALID_CONTRACT' });
  assert.throws(() => readLayout(json.replace('"assembly":null', '"assembly":null,"assembly":null')), { code: 'INVALID_CONTRACT' });
  rejectsDesign({ ...design, schemaVersion: 3 }, 'UNSUPPORTED_VERSION');
  rejectsDesign({ ...design, extent: { ...design.extent, widthTicks: 10001 } }, 'INVALID_FRAME');
  rejectsDesign({ ...design, root: { ...design.root, id: 'ا'.repeat(131_072) } }, 'LIMIT_EXCEEDED');
});

test('split distributes remainder ticks and preserves the input snapshot and unaffected branches', () => {
  const initial = emptyDesign();
  initial.root.fixedSpan = { x: initial.extent.widthTicks };
  const snapshot = JSON.stringify(initial);
  const result = splitSection(initial, {
    sectionId: 'frame', axis: 'x', count: 3,
    dividerIds: ['a', 'b'], childIds: ['first', 'second', 'third'],
  });
  assert.equal(result.kind, 'applied');
  assert.equal(result.design.root.id, 'frame');
  assert.deepEqual(result.design.root.fixedSpan, initial.root.fixedSpan);
  assert.deepEqual(result.design.root.children.map(item => item.assembly), [null, null, null]);
  const sections = readDesign(result.design).geometry.sections;
  assert.deepEqual(sections.slice(1).map(item => item.bounds.widthTicks), [3_333_334, 3_333_333, 3_333_333]);
  assert.equal(JSON.stringify(initial), snapshot);

  const nested = splitSection(result.design, {
    sectionId: 'second', axis: 'y', count: 2, dividerIds: ['c'], childIds: ['upper', 'lower'],
  });
  assert.equal(nested.kind, 'applied');
  assert.equal(nested.design.root.children[0], result.design.root.children[0]);
  const [divider] = readDesign(nested.design).geometry.dividers.filter(item => item.id === 'c');
  assert.equal(divider.startTicks, 3_333_334);
  assert.equal(divider.endTicks, 6_666_667);
});

test('split asks before moving a configured assembly and rejects duplicate IDs atomically', () => {
  const { design } = fixture('v2-partial-divider');
  const snapshot = JSON.stringify(design);
  const command = { sectionId: 'left', axis: 'y', count: 2, dividerIds: ['new-divider'], childIds: ['new-left', 'new-right'] };
  const configured = splitSection(design, command);
  assert.equal(configured.kind, 'confirmationRequired');
  const options = { ...command, keepAssemblyIn: 'new-right' };
  const plan = splitSection(design, options);
  assert.equal(plan.kind, 'confirmationRequired');
  assert.notEqual(plan.planId, configured.planId);
  const applied = splitSection(design, { ...options, planId: plan.planId });
  assert.equal(applied.kind, 'applied');
  assert.equal(applied.design.root.children[0].children[0].assembly, null);
  const originalAssembly = design.root.children[0].assembly;
  const retained = applied.design.root.children[0].children[1].assembly;
  assert.equal(retained.id, originalAssembly.id);
  assert.equal(retained.panels.at(-1).endTicks * 2, originalAssembly.panels.at(-1).endTicks);
  assert.equal(JSON.stringify(design), snapshot);
  const initial = emptyDesign();
  const duplicate = splitSection(initial, { ...command, sectionId: 'frame', childIds: ['frame', 'other'] });
  assert.equal(duplicate.kind, 'rejected');
  assert.equal(duplicate.error.code, 'DUPLICATE_ID');
  assert.equal(initial.root.kind, 'leaf');
});

test('resize scales vertical dividers proportionally and preserves the original design', () => {
  const design = emptyDesign(100_000_000, 90_000_000);
  design.root = partition('frame', 'x', 'vertical', 40_000_000, [leaf('left'), leaf('right')]);
  const snapshot = JSON.stringify(design);

  const resized = resizeFrame(design, { widthTicks: 120_000_000, heightTicks: 90_000_000 });
  assert.equal(resized.kind, 'applied');
  assert.deepEqual(resized.design.root.dividers[0], { id: 'vertical', offsetTicks: 48_000_000 });
  assert.equal(resized.design.root.children, design.root.children);
  assert.equal(readDesign(resized.design).geometry.sections.find(section => section.id === 'right').bounds.widthTicks, 72_000_000);
  assert.equal(JSON.stringify(design), snapshot);
  assert.deepEqual(resizeFrame(design, design.extent), { kind: 'unchanged' });
});

test('resize handles a blank frame and scales horizontal dividers only when height changes', () => {
  const blank = emptyDesign(100_000_000, 100_000_000);
  const widened = resizeFrame(blank, { widthTicks: 120_000_000, heightTicks: 100_000_000 });
  assert.equal(widened.kind, 'applied');
  assert.equal(widened.design.root, blank.root);
  assert.equal(widened.design.extent.widthTicks, 120_000_000);

  const design = emptyDesign(100_000_000, 100_000_000);
  design.root = partition('frame', 'y', 'horizontal', 40_000_000, [leaf('top'), leaf('bottom')]);
  const widthOnly = resizeFrame(design, { widthTicks: 120_000_000, heightTicks: 100_000_000 });
  assert.equal(widthOnly.kind, 'applied');
  assert.equal(widthOnly.design.root, design.root);

  design.root.children[0].fixedSpan = { x: 100_000_000 };
  const heightOnly = resizeFrame(design, { widthTicks: 100_000_000, heightTicks: 120_000_000 });
  assert.equal(heightOnly.kind, 'applied');
  assert.equal(heightOnly.design.root.dividers[0].offsetTicks, 48_000_000);
});

test('resize rounds half a tick up and preserves exact products near the frame limit', () => {
  const cases = [
    { oldWidth: 40_000, newWidth: 30_000, offset: 6, expected: 5 },
    { oldWidth: 10_000_000_000, newWidth: 9_999_990_000, offset: 9_999_500_001, expected: 9_999_490_001 },
  ];

  for (const { oldWidth, newWidth, offset, expected } of cases) {
    const design = emptyDesign(oldWidth, 100_000);
    design.root = partition('frame', 'x', 'vertical', offset, [leaf('left'), leaf('right')]);

    const resized = resizeFrame(design, { widthTicks: newWidth, heightTicks: design.extent.heightTicks });
    assert.equal(resized.kind, 'applied');
    assert.equal(resized.design.root.dividers[0].offsetTicks, expected);
  }
});

test('resize preserves a fixed near span and rejects an invalid frame size without editing the design', () => {
  const design = emptyDesign(100_000_000, 90_000_000);
  const left = { ...leaf('left'), fixedSpan: { x: 40_000_000 } };
  design.root = partition('frame', 'x', 'vertical', 40_000_000, [left, leaf('right')]);
  const snapshot = JSON.stringify(design);

  const fixed = resizeFrame(design, { widthTicks: 120_000_000, heightTicks: 90_000_000 });
  assert.equal(fixed.kind, 'applied');
  assert.equal(fixed.design.root.dividers[0].offsetTicks, 40_000_000);
  assert.equal(fixed.design.root.children[0], left);
  const right = readDesign(fixed.design).geometry.sections.find(section => section.id === 'right');
  assert.equal(right.bounds.widthTicks, 80_000_000);
  const invalid = resizeFrame(design, { widthTicks: 10001, heightTicks: 90_000_000 });
  assert.equal(invalid.kind, 'rejected');
  assert.equal(invalid.error.code, 'INVALID_FRAME');
  assert.equal(JSON.stringify(design), snapshot);
});

test('resize preserves a fixed far span on the vertical axis', () => {
  const design = emptyDesign(100_000_000, 100_000_000);
  const bottom = { ...leaf('bottom'), fixedSpan: { y: 60_000_000 } };
  design.root = partition('frame', 'y', 'horizontal', 40_000_000, [leaf('top'), bottom]);
  const snapshot = JSON.stringify(design);

  const resized = resizeFrame(design, { widthTicks: 100_000_000, heightTicks: 120_000_000 });
  assert.equal(resized.kind, 'applied');
  assert.equal(resized.design.root.dividers[0].offsetTicks, 60_000_000);
  const { sections } = readDesign(resized.design).geometry;
  assert.equal(sections.find(section => section.id === 'bottom').bounds.heightTicks, 60_000_000);
  assert.equal(JSON.stringify(design), snapshot);
});

test('resize reports conflicting fixed spans and rejects a span with no room for the other leaf', () => {
  const design = emptyDesign(100_000_000, 100_000_000);
  const left = { ...leaf('left'), fixedSpan: { x: 40_000_000 } };
  const right = { ...leaf('right'), fixedSpan: { x: 60_000_000 } };
  design.root = partition('frame', 'x', 'vertical', 40_000_000, [left, right]);
  const snapshot = JSON.stringify(design);

  const conflicting = resizeFrame(design, { widthTicks: 120_000_000, heightTicks: 100_000_000 });
  assert.equal(conflicting.kind, 'rejected');
  assert.equal(conflicting.error.code, 'CONSTRAINT_CONFLICT');
  assert.equal(conflicting.error.elementId, 'frame');
  assert.deepEqual(conflicting.error.relatedElementIds, ['vertical', 'left', 'right']);
  assert.equal(JSON.stringify(design), snapshot);

  const unlocked = { ...design, root: { ...design.root, children: [left, leaf('right')] } };
  const tooSmall = resizeFrame(unlocked, { widthTicks: 40_000_000, heightTicks: 100_000_000 });
  assert.equal(tooSmall.kind, 'rejected');
  assert.equal(tooSmall.error.code, 'CONSTRAINT_CONFLICT');
  assert.deepEqual(tooSmall.error.relatedElementIds, ['vertical', 'left']);
});

test('resize rejects a fixed perpendicular span that follows the whole frame', () => {
  const design = emptyDesign(100_000_000, 100_000_000);
  const left = { ...leaf('left'), fixedSpan: { y: 100_000_000 } };
  design.root = partition('frame', 'x', 'vertical', 40_000_000, [left, leaf('right')]);
  const snapshot = JSON.stringify(design);

  const blocked = resizeFrame(design, { widthTicks: 100_000_000, heightTicks: 120_000_000 });
  assert.equal(blocked.kind, 'rejected');
  assert.equal(blocked.error.code, 'CONSTRAINT_CONFLICT');
  assert.equal(blocked.error.elementId, 'left');
  assert.deepEqual(blocked.error.relatedElementIds, ['left']);
  assert.equal(JSON.stringify(design), snapshot);
});

function alignedPairFrame(axis = 'x') {
  const design = emptyDesign(100_000_000, 100_000_000);
  const first = partition('first', axis, 'first-divider', 40_000_000, [leaf('first-near'), leaf('first-far')]);
  const second = partition('second', axis, 'second-divider', 40_000_000, [leaf('second-near'), leaf('second-far')]);
  design.root = partition('frame', axis === 'x' ? 'y' : 'x', 'outer-divider', 50_000_000, [first, second]);
  design.alignmentGroups = [{ id: 'aligned', axis, source: 'manual', dividerIds: ['first-divider', 'second-divider'] }];
  return design;
}

test('resize preserves a shared fixed coordinate and the orthogonal fixed row span', () => {
  const design = alignedPairFrame();
  design.root.children[0].children[0].fixedSpan = { x: 40_000_000, y: 50_000_000 };
  design.root.children[1].children[0].fixedSpan = { x: 40_000_000 };
  const snapshot = JSON.stringify(design);

  const resized = resizeFrame(design, { widthTicks: 120_000_000, heightTicks: 140_000_000 });
  assert.equal(resized.kind, 'applied');
  const { dividers, sections } = readDesign(resized.design).geometry;
  assert.deepEqual(dividers.map(divider => [divider.id, divider.coordinateTicks]), [
    ['outer-divider', 50_000_000], ['first-divider', 40_000_000], ['second-divider', 40_000_000],
  ]);
  assert.equal(sections.find(section => section.id === 'first-far').bounds.widthTicks, 80_000_000);
  assert.equal(sections.find(section => section.id === 'second').bounds.heightTicks, 90_000_000);
  assert.equal(resized.design.alignmentGroups, design.alignmentGroups);
  assert.equal(JSON.stringify(design), snapshot);
});

test('resize keeps aligned dividers proportional on the vertical axis without fixed spans', () => {
  const design = alignedPairFrame('y');

  const resized = resizeFrame(design, { widthTicks: 100_000_000, heightTicks: 120_000_000 });
  assert.equal(resized.kind, 'applied');
  const { dividers } = readDesign(resized.design).geometry;
  assert.deepEqual(dividers.map(divider => [divider.id, divider.coordinateTicks]), [
    ['outer-divider', 50_000_000], ['first-divider', 48_000_000], ['second-divider', 48_000_000],
  ]);
});

test('resize reports both aligned dividers and their conflicting fixed spans atomically', () => {
  const design = alignedPairFrame();
  design.root.children[0].children[0].fixedSpan = { x: 40_000_000 };
  design.root.children[1].children[1].fixedSpan = { x: 60_000_000 };
  design.alignmentGroups[0].dividerIds.reverse();
  const snapshot = JSON.stringify(design);

  const blocked = resizeFrame(design, { widthTicks: 120_000_000, heightTicks: 100_000_000 });
  assert.equal(blocked.kind, 'rejected');
  assert.equal(blocked.error.code, 'CONSTRAINT_CONFLICT');
  assert.equal(blocked.error.elementId, 'aligned');
  assert.deepEqual(blocked.error.relatedElementIds, ['first-divider', 'second-divider', 'first-near', 'second-far']);
  assert.equal(JSON.stringify(design), snapshot);
});

test('resize uses the earliest equally proportional positions around a fixed middle cell', () => {
  const design = emptyDesign(100_000_000, 100_000_000);
  design.root = flatSplit([30_000_000, 30_000_000, 40_000_000], [1]);
  const snapshot = JSON.stringify(design);

  const resized = resizeFrame(design, { widthTicks: 120_000_000, heightTicks: 100_000_000 });
  assert.equal(resized.kind, 'applied');
  assert.deepEqual(resized.design.root.dividers.map(divider => divider.offsetTicks), [36_000_000, 66_000_000]);
  assert.equal(resized.design.root.children, design.root.children);
  const { sections } = readDesign(resized.design).geometry;
  assert.deepEqual(sections.slice(1).map(section => section.bounds.widthTicks), [36_000_000, 30_000_000, 54_000_000]);
  assert.equal(JSON.stringify(design), snapshot);
});

test('resize preserves several fixed heights and evaluates fractional preferences exactly', () => {
  const design = emptyDesign(100_000_000, 120_000_000);
  design.root = flatSplit([20_000_000, 30_000_000, 20_000_000, 30_000_000, 20_000_000], [0, 2, 4], 'y');

  const resized = resizeFrame(design, { widthTicks: 100_000_000, heightTicks: 100_000_000 });
  assert.equal(resized.kind, 'applied');
  assert.deepEqual(resized.design.root.dividers.map(divider => divider.offsetTicks), [
    20_000_000, 38_333_334, 58_333_334, 80_000_000,
  ]);
  const { sections } = readDesign(resized.design).geometry;
  assert.deepEqual([sections[1].bounds.heightTicks, sections[3].bounds.heightTicks, sections[5].bounds.heightTicks],
    [20_000_000, 20_000_000, 20_000_000]);
});

test('resize rejects fixed widths that leave no space for a free section', () => {
  const design = emptyDesign(100_000_000, 100_000_000);
  design.root = flatSplit([40_000_000, 20_000_000, 40_000_000], [0, 2]);
  const snapshot = JSON.stringify(design);

  const resized = resizeFrame(design, { widthTicks: 80_000_000, heightTicks: 100_000_000 });
  assert.equal(resized.kind, 'rejected');
  assert.equal(resized.error.code, 'CONSTRAINT_CONFLICT');
  assert.equal(resized.error.elementId, 'flat');
  assert.deepEqual(resized.error.relatedElementIds, ['cut-0', 'cut-1', 'cell-0', 'cell-2']);
  assert.equal(JSON.stringify(design), snapshot);
});

test('resize fits positive spans when rounded proportional cuts would coincide', () => {
  const design = emptyDesign(20_000, 100_000);
  design.root = partition('frame', 'x', 'first-divider', 1, [leaf('left'), leaf('middle'), leaf('right')]);
  design.root.dividers.push({ id: 'second-divider', offsetTicks: 2 });
  const snapshot = JSON.stringify(design);

  const resized = resizeFrame(design, { widthTicks: 10_000, heightTicks: 100_000 });
  assert.equal(resized.kind, 'applied');
  assert.deepEqual(resized.design.root.dividers.map(item => item.offsetTicks), [1, 2]);
  assert.equal(JSON.stringify(design), snapshot);
});

test('resize handles singleton groups, nested alignments and configured leaves', () => {
  const grouped = emptyDesign(100_000_000, 100_000_000);
  grouped.root = partition('frame', 'x', 'vertical', 40_000_000, [leaf('left'), leaf('right')]);
  grouped.alignmentGroups = [{ id: 'aligned', axis: 'x', source: 'fullSpan', dividerIds: ['vertical'] }];
  const nested = linkedDividerDesign();
  nested.alignmentGroups = [];
  nested.root.children[0].children[0].assembly = { kind: 'fixed', id: 'nested-assembly', panel: { kind: 'fixed', id: 'nested-pane' } };
  const configured = emptyDesign();
  configured.root.assembly = { kind: 'fixed', id: 'assembly', panel: { kind: 'fixed', id: 'pane' } };

  for (const design of [grouped, linkedDividerDesign(), nested, configured]) {
    const snapshot = JSON.stringify(design);
    const resized = resizeFrame(design, { widthTicks: 120_000_000, heightTicks: design.extent.heightTicks });
    assert.equal(resized.kind, 'applied');
    assert.equal(readDesign(resized.design).design.extent.widthTicks, 120_000_000);
    assert.equal(JSON.stringify(design), snapshot);
  }
});

test('resize scales nested dividers on their own axes and preserves the original tree', () => {
  const design = emptyDesign(180_000_000, 100_000_000);
  const farRight = partition('far-right', 'y', 'row', 40_000_000, [leaf('upper-right'), leaf('lower-right')]);
  const right = partition('right', 'x', 'inner', 50_000_000, [leaf('right-left'), farRight]);
  design.root = partition('frame', 'x', 'outer', 70_000_000, [leaf('left'), right]);
  const snapshot = JSON.stringify(design);

  const resized = resizeFrame(design, { widthTicks: 216_000_000, heightTicks: 120_000_000 });
  assert.equal(resized.kind, 'applied');
  assert.equal(resized.design.root.children[1].dividers[0].offsetTicks, 60_000_000);
  const { dividers } = readDesign(resized.design).geometry;
  assert.deepEqual(dividers.map(divider => [divider.id, divider.coordinateTicks]), [
    ['outer', 84_000_000], ['inner', 144_000_000], ['row', 48_000_000],
  ]);
  assert.equal(dividers[2].startTicks, 144_000_000);
  assert.equal(JSON.stringify(design), snapshot);
});

test('resize gives an inner divider the rounded span of its resized parent', () => {
  const design = emptyDesign(40_000, 100_000);
  const left = partition('left', 'x', 'inner', 2, [leaf('first'), leaf('second')]);
  design.root = partition('frame', 'x', 'outer', 3, [left, leaf('right')]);

  const resized = resizeFrame(design, { widthTicks: 30_000, heightTicks: 100_000 });
  assert.equal(resized.kind, 'applied');
  assert.equal(resized.design.root.dividers[0].offsetTicks, 2);
  assert.equal(resized.design.root.children[0].dividers[0].offsetTicks, 1);
});

test('resize keeps nested sections positive when proportional rounding causes overlap', () => {
  const design = emptyDesign(40_000, 100_000);
  const left = partition('left', 'x', 'first-divider', 1, [leaf('first'), leaf('middle'), leaf('last')]);
  left.dividers.push({ id: 'nested-second', offsetTicks: 2 });
  design.root = partition('frame', 'x', 'outer', 10, [left, leaf('right')]);
  const snapshot = JSON.stringify(design);

  const resized = resizeFrame(design, { widthTicks: 20_000, heightTicks: 100_000 });
  assert.equal(resized.kind, 'applied');
  const { geometry } = readDesign(resized.design);
  assert.ok(geometry.sections.every(item => item.bounds.widthTicks > 0 && item.bounds.heightTicks > 0));
  assert.equal(JSON.stringify(design), snapshot);
});

function nestedMoveDesign() {
  const design = emptyDesign(180_000_000, 140_000_000);
  const left = partition('left', 'x', 'left-divider', 35_000_000, [leaf('left-first'), leaf('left-second')]);
  const right = partition('right', 'x', 'right-divider', 55_000_000, [leaf('right-first'), leaf('right-second')]);
  design.root = partition('frame', 'x', 'outer', 70_000_000, [left, right]);
  return design;
}

test('move scales independent nested sections on both sides of the moved divider', () => {
  const design = nestedMoveDesign();
  const snapshot = JSON.stringify(design);

  const moved = moveDivider(design, { dividerId: 'outer', atTicks: 90_000_000 });
  assert.equal(moved.kind, 'applied');
  assert.equal(moved.design.extent, design.extent);
  assert.equal(moved.design.root.children[0].dividers[0].offsetTicks, 45_000_000);
  assert.equal(moved.design.root.children[1].dividers[0].offsetTicks, 45_000_000);
  const { dividers } = readDesign(moved.design).geometry;
  assert.deepEqual(dividers.map(divider => [divider.id, divider.coordinateTicks]), [
    ['outer', 90_000_000], ['left-divider', 45_000_000], ['right-divider', 135_000_000],
  ]);
  assert.equal(JSON.stringify(design), snapshot);
});

test('move keeps a nested fixed span and rejects an exhausted neighboring section', () => {
  const design = nestedMoveDesign();
  design.root.children[1].children[0].fixedSpan = { x: 55_000_000 };
  const snapshot = JSON.stringify(design);

  const fixed = moveDivider(design, { dividerId: 'outer', atTicks: 90_000_000 });
  assert.equal(fixed.kind, 'applied');
  const kept = readDesign(fixed.design).geometry.sections.find(section => section.id === 'right-first');
  assert.equal(kept.bounds.widthTicks, 55_000_000);

  const exhausted = moveDivider(design, { dividerId: 'outer', atTicks: 180_000_000 });
  assert.equal(exhausted.kind, 'rejected');
  assert.equal(exhausted.error.code, 'INVALID_DIVIDER');
  assert.equal(exhausted.error.elementId, 'outer');
  assert.equal(JSON.stringify(design), snapshot);
});

test('move scales a nested subtree while keeping its aligned divider at the shared position', () => {
  const design = linkedDividerDesign();
  const snapshot = JSON.stringify(design);

  const moved = moveDivider(design, { dividerId: 'rows', atTicks: 80_000_000 });
  assert.equal(moved.kind, 'applied');
  const members = readDesign(moved.design).geometry.dividers.filter(divider => divider.id.endsWith('-divider'));
  assert.deepEqual(members.map(divider => divider.coordinateTicks), [70_000_000, 70_000_000]);
  assert.equal(JSON.stringify(design), snapshot);
});

test('resize section moves the far edge first and uses the near edge at the parent boundary', () => {
  const design = emptyDesign(100_000_000, 100_000_000);
  design.root = partition('frame', 'x', 'near', 20_000_000, [leaf('left'), leaf('middle'), leaf('right')]);
  design.root.dividers.push({ id: 'far', offsetTicks: 60_000_000 });
  const snapshot = JSON.stringify(design);

  const middle = resizeSection(design, { sectionId: 'middle', axis: 'x', spanTicks: 45_000_000 });
  assert.equal(middle.kind, 'applied');
  assert.deepEqual(middle.design.root.dividers.map(divider => divider.offsetTicks), [20_000_000, 65_000_000]);
  const middleGeometry = readDesign(middle.design).geometry.sections.find(section => section.id === 'middle');
  assert.equal(middleGeometry.bounds.leftTicks, 20_000_000);
  assert.equal(middleGeometry.bounds.widthTicks, 45_000_000);

  const right = resizeSection(design, { sectionId: 'right', axis: 'x', spanTicks: 35_000_000 });
  assert.equal(right.kind, 'applied');
  const rightGeometry = readDesign(right.design).geometry.sections.find(section => section.id === 'right');
  assert.equal(rightGeometry.bounds.leftTicks, 65_000_000);
  assert.equal(rightGeometry.bounds.leftTicks + rightGeometry.bounds.widthTicks, 100_000_000);
  assert.equal(rightGeometry.bounds.widthTicks, 35_000_000);
  assert.equal(JSON.stringify(design), snapshot);
  assert.deepEqual(resizeSection(design, { sectionId: 'middle', axis: 'x', spanTicks: 40_000_000 }), { kind: 'unchanged' });
});

test('resize section calculates a nested height from its physical position', () => {
  const design = emptyDesign(180_000_000, 140_000_000);
  const top = leaf('top');
  const bottom = partition('bottom', 'y', 'nested', 35_000_000, [leaf('middle'), leaf('lower')]);
  design.root = partition('frame', 'y', 'horizontal', 60_000_000, [top, bottom]);

  const resized = resizeSection(design, { sectionId: 'middle', axis: 'y', spanTicks: 40_000_000 });
  assert.equal(resized.kind, 'applied');
  assert.equal(resized.design.root.children[0], top);
  const { sections, dividers } = readDesign(resized.design).geometry;
  assert.equal(dividers.find(divider => divider.id === 'nested').coordinateTicks, 100_000_000);
  assert.equal(sections.find(section => section.id === 'middle').bounds.heightTicks, 40_000_000);
});

test('resize section redistributes the neighboring divider to keep a fixed width', () => {
  const design = emptyDesign(100_000_000, 100_000_000);
  design.root = flatSplit([20_000_000, 30_000_000, 20_000_000, 30_000_000], [2]);
  const snapshot = JSON.stringify(design);

  const resized = resizeSection(design, { sectionId: 'cell-1', axis: 'x', spanTicks: 40_000_000 });
  assert.equal(resized.kind, 'applied');
  assert.equal(resized.design.extent, design.extent);
  assert.equal(resized.design.root.dividers[0], design.root.dividers[0]);
  assert.deepEqual(resized.design.root.dividers.map(divider => divider.offsetTicks), [
    20_000_000, 60_000_000, 80_000_000,
  ]);
  const { sections } = readDesign(resized.design).geometry;
  assert.deepEqual(sections.slice(1).map(section => section.bounds.widthTicks),
    [20_000_000, 40_000_000, 20_000_000, 20_000_000]);
  assert.equal(JSON.stringify(design), snapshot);
});

test('resize section keeps the far boundary of a nested flat split and rejects an impossible request', () => {
  const design = emptyDesign(120_000_000, 100_000_000);
  const inner = flatSplit([20_000_000, 30_000_000, 20_000_000, 30_000_000], [2]);
  design.root = partition('frame', 'x', 'outer', 20_000_000, [leaf('outside'), inner]);
  const snapshot = JSON.stringify(design);
  const command = { sectionId: 'cell-3', axis: 'x', spanTicks: 40_000_000 };

  const resized = resizeSection(design, command);
  assert.equal(resized.kind, 'applied');
  assert.equal(resized.design.root.dividers, design.root.dividers);
  assert.equal(resized.design.root.children[0], design.root.children[0]);
  assert.deepEqual(resized.design.root.children[1].dividers.map(divider => divider.offsetTicks), [
    20_000_000, 40_000_000, 60_000_000,
  ]);
  const last = readDesign(resized.design).geometry.sections.find(section => section.id === 'cell-3').bounds;
  assert.equal(last.leftTicks, 80_000_000);
  assert.equal(last.widthTicks, 40_000_000);

  const blocked = resizeSection(design, { ...command, spanTicks: 90_000_000 });
  assert.equal(blocked.kind, 'rejected');
  assert.equal(blocked.error.code, 'CONSTRAINT_CONFLICT');
  assert.equal(blocked.error.elementId, 'flat');
  assert.equal(JSON.stringify(design), snapshot);
});

test('resize section uses inherited and aligned boundaries without altering the source', () => {
  const design = linkedDividerDesign();
  const snapshot = JSON.stringify(design);
  const frame = resizeSection(design, { sectionId: 'frame', axis: 'x', spanTicks: 160_000_000 });
  assert.equal(frame.kind, 'rejected');
  assert.equal(frame.error.code, 'INVALID_RESIZE_TARGET');
  assert.equal(frame.error.elementId, 'frame');

  const vertical = resizeSection(design, { sectionId: 'top-left', axis: 'y', spanTicks: 60_000_000 });
  assert.equal(vertical.kind, 'applied');
  assert.equal(vertical.design.root.dividers[0].offsetTicks, 60_000_000);

  const horizontal = resizeSection(design, { sectionId: 'top-left', axis: 'x', spanTicks: 80_000_000 });
  assert.equal(horizontal.kind, 'applied');
  const members = readDesign(horizontal.design).geometry.dividers.filter(divider => divider.id.endsWith('-divider'));
  assert.deepEqual(members.map(divider => divider.coordinateTicks), [80_000_000, 80_000_000]);
  assert.equal(JSON.stringify(design), snapshot);
});

test('set fixed span locks the measured length and releases only the requested axis', () => {
  const design = emptyDesign(100_000_000, 120_000_000);
  const top = leaf('top');
  const bottom = partition('bottom', 'x', 'vertical', 40_000_000, [leaf('left'), leaf('right')]);
  design.root = partition('frame', 'y', 'horizontal', 60_000_000, [top, bottom]);
  const snapshot = JSON.stringify(design);
  const widthLock = { sectionId: 'left', axis: 'x', spanTicks: 40_000_000 };

  const height = setFixedSpan(design, { sectionId: 'left', axis: 'y', spanTicks: 60_000_000 });
  assert.equal(height.kind, 'applied');
  const locked = setFixedSpan(height.design, widthLock);
  assert.equal(locked.kind, 'applied');
  assert.equal(locked.design.root.children[0], top);
  assert.equal(locked.design.root.children[1].dividers, bottom.dividers);
  assert.deepEqual(locked.design.root.children[1].children[0].fixedSpan, { x: 40_000_000, y: 60_000_000 });
  assert.deepEqual(setFixedSpan(locked.design, widthLock), { kind: 'unchanged' });

  const changeWidth = { ...widthLock, spanTicks: 45_000_000 };
  const blocked = resizeSection(locked.design, changeWidth);
  assert.equal(blocked.kind, 'rejected');
  assert.equal(blocked.error.code, 'INVALID_FIXED_SPAN');
  assert.equal(blocked.error.elementId, 'left');

  const released = setFixedSpan(locked.design, { ...widthLock, spanTicks: null });
  assert.equal(released.kind, 'applied');
  assert.deepEqual(released.design.root.children[1].children[0].fixedSpan, { y: 60_000_000 });
  assert.equal(released.design.root.children[1].dividers, bottom.dividers);
  const resized = resizeSection(released.design, changeWidth);
  assert.equal(resized.kind, 'applied');
  assert.equal(resized.design.root.children[1].dividers[0].offsetTicks, 45_000_000);
  assert.equal(JSON.stringify(design), snapshot);
});

test('set fixed span removes the last lock without changing the section bounds', () => {
  const design = emptyDesign();
  design.root.fixedSpan = { x: design.extent.widthTicks };
  const command = { sectionId: 'frame', axis: 'x', spanTicks: null };

  const released = setFixedSpan(design, command);
  assert.equal(released.kind, 'applied');
  assert.equal(Object.hasOwn(released.design.root, 'fixedSpan'), false);
  assert.equal(released.design.extent, design.extent);
  assert.equal(design.root.fixedSpan.x, design.extent.widthTicks);
  assert.deepEqual(setFixedSpan(released.design, command), { kind: 'unchanged' });
});

test('set fixed span changes an existing lock and its divider in the same operation', () => {
  const design = emptyDesign(100_000_000, 100_000_000);
  const left = { ...leaf('left'), fixedSpan: { x: 40_000_000, y: 100_000_000 } };
  design.root = partition('frame', 'x', 'vertical', 40_000_000, [left, leaf('right')]);
  const snapshot = JSON.stringify(design);

  const changed = setFixedSpan(design, { sectionId: 'left', axis: 'x', spanTicks: 50_000_000 });
  assert.equal(changed.kind, 'applied');
  assert.equal(changed.design.root.dividers[0].offsetTicks, 50_000_000);
  assert.deepEqual(changed.design.root.children[0].fixedSpan, { x: 50_000_000, y: 100_000_000 });
  assert.equal(JSON.stringify(design), snapshot);
});

test('set fixed span keeps the old lock when the neighboring section blocks a change', () => {
  const design = emptyDesign(100_000_000, 100_000_000);
  const left = { ...leaf('left'), fixedSpan: { x: 40_000_000 } };
  const right = { ...leaf('right'), fixedSpan: { x: 60_000_000 } };
  design.root = partition('frame', 'x', 'vertical', 40_000_000, [left, right]);
  const snapshot = JSON.stringify(design);

  const blocked = setFixedSpan(design, { sectionId: 'left', axis: 'x', spanTicks: 50_000_000 });
  assert.equal(blocked.kind, 'rejected');
  assert.equal(blocked.error.code, 'CONSTRAINT_CONFLICT');
  assert.ok(blocked.error.relatedElementIds.includes('right'));
  assert.equal(JSON.stringify(design), snapshot);

  const unlocked = { ...design, root: { ...design.root, children: [leaf('left'), right] } };
  const unmeasured = setFixedSpan(unlocked, { sectionId: 'left', axis: 'x', spanTicks: 50_000_000 });
  assert.equal(unmeasured.kind, 'rejected');
  assert.equal(unmeasured.error.code, 'CONSTRAINT_CONFLICT');
  assert.ok(unmeasured.error.relatedElementIds.includes('right'));
});

test('move changes an independent divider without editing the original design', () => {
  const design = emptyDesign(180_000_000, 140_000_000);
  design.root = partition('frame', 'x', 'vertical', 70_000_000, [leaf('left'), leaf('right')]);
  const snapshot = JSON.stringify(design);

  const moved = moveDivider(design, { dividerId: 'vertical', atTicks: 80_000_000 });
  assert.equal(moved.kind, 'applied');
  const { sections } = readDesign(moved.design).geometry;
  assert.deepEqual(sections.slice(1).map(section => section.bounds.widthTicks), [80_000_000, 100_000_000]);
  assert.equal(moved.design.root.dividers[0].id, 'vertical');
  assert.equal(JSON.stringify(design), snapshot);
  assert.deepEqual(moveDivider(design, { dividerId: 'vertical', atTicks: 70_000_000 }), { kind: 'unchanged' });
});

test('move translates a nested horizontal divider from frame to local coordinates', () => {
  const design = emptyDesign(180_000_000, 140_000_000);
  const top = leaf('top');
  const bottom = partition('bottom', 'y', 'nested', 35_000_000, [leaf('middle'), leaf('lower')]);
  design.root = partition('frame', 'y', 'horizontal', 60_000_000, [top, bottom]);

  const moved = moveDivider(design, { dividerId: 'nested', atTicks: 100_000_000 });
  assert.equal(moved.kind, 'applied');
  assert.equal(moved.design.root.children[0], top);
  assert.equal(moved.design.root.children[1].dividers[0].offsetTicks, 40_000_000);
  const { dividers } = readDesign(moved.design).geometry;
  assert.equal(dividers.find(divider => divider.id === 'nested').coordinateTicks, 100_000_000);
});

test('move rejects a fixed-span violation and a collapsed leaf atomically', () => {
  const design = emptyDesign(180_000_000, 140_000_000);
  const left = { ...leaf('left'), fixedSpan: { x: 70_000_000 } };
  design.root = partition('frame', 'x', 'vertical', 70_000_000, [left, leaf('right')]);
  const snapshot = JSON.stringify(design);

  const fixed = moveDivider(design, { dividerId: 'vertical', atTicks: 80_000_000 });
  assert.equal(fixed.kind, 'rejected');
  assert.equal(fixed.error.code, 'CONSTRAINT_CONFLICT');
  assert.ok(fixed.error.relatedElementIds.includes('left'));

  const collapsed = moveDivider(design, { dividerId: 'vertical', atTicks: 0 });
  assert.equal(collapsed.kind, 'rejected');
  assert.equal(collapsed.error.code, 'INVALID_DIVIDER');
  assert.equal(collapsed.error.elementId, 'vertical');
  assert.equal(JSON.stringify(design), snapshot);
});

test('move rejects an unknown divider and resizes a configured neighbor', () => {
  const configured = emptyDesign();
  const glass = { ...leaf('glass'), assembly: { kind: 'fixed', id: 'assembly', panel: { kind: 'fixed', id: 'pane' } } };
  configured.root = partition('frame', 'x', 'vertical', 4_000_000, [glass, leaf('right')]);

  const snapshot = JSON.stringify(configured);
  const missing = moveDivider(configured, { dividerId: 'missing', atTicks: 6_000_000 });
  assert.equal(missing.kind, 'rejected');
  assert.equal(missing.error.code, 'INVALID_MOVE_TARGET');
  assert.equal(missing.error.elementId, 'missing');
  const applied = moveDivider(configured, { dividerId: 'vertical', atTicks: 6_000_000 });
  assert.equal(applied.kind, 'applied');
  assert.equal(applied.design.root.children[0].assembly, glass.assembly);
  assert.equal(JSON.stringify(configured), snapshot);
});

test('move keeps linked dividers aligned across different section origins', () => {
  const design = linkedDividerDesign();
  const snapshot = JSON.stringify(design);

  const moved = moveDivider(design, { dividerId: 'bottom-divider', atTicks: 80_000_000 });
  assert.equal(moved.kind, 'applied');
  const [top, bottomRow] = moved.design.root.children;
  assert.equal(top.dividers[0].offsetTicks, 80_000_000);
  assert.equal(bottomRow.children[1].dividers[0].offsetTicks, 60_000_000);
  assert.equal(bottomRow.dividers[0], design.root.children[1].dividers[0]);
  assert.deepEqual(moved.design.alignmentGroups, design.alignmentGroups);

  const { dividers } = readDesign(moved.design).geometry;
  const members = dividers.filter(divider => design.alignmentGroups[0].dividerIds.includes(divider.id));
  assert.deepEqual(members.map(divider => divider.coordinateTicks), [80_000_000, 80_000_000]);
  assert.equal(JSON.stringify(design), snapshot);
  assert.deepEqual(moveDivider(design, { dividerId: 'top-divider', atTicks: 70_000_000 }), { kind: 'unchanged' });
});

test('move rejects the whole group when another member borders a fixed span', () => {
  const design = linkedDividerDesign();
  design.root.children[0].children[0].fixedSpan = { x: 70_000_000 };
  const snapshot = JSON.stringify(design);

  const moved = moveDivider(design, { dividerId: 'bottom-divider', atTicks: 80_000_000 });
  assert.equal(moved.kind, 'rejected');
  assert.equal(moved.error.code, 'CONSTRAINT_CONFLICT');
  assert.ok(moved.error.relatedElementIds.includes('top-left'));
  assert.equal(JSON.stringify(design), snapshot);
});

test('move keeps the whole group aligned when another member borders a configured leaf', () => {
  const design = linkedDividerDesign();
  const bottom = design.root.children[1].children[1];
  bottom.children[0].assembly = { kind: 'fixed', id: 'assembly', panel: { kind: 'fixed', id: 'pane' } };
  const snapshot = JSON.stringify(design);

  const moved = moveDivider(design, { dividerId: 'top-divider', atTicks: 80_000_000 });
  assert.equal(moved.kind, 'applied');
  assert.equal(moved.design.root.children[1].children[1].children[0].assembly, bottom.children[0].assembly);
  const members = readDesign(moved.design).geometry.dividers.filter(divider => divider.id.endsWith('-divider'));
  assert.deepEqual(members.map(divider => divider.coordinateTicks), [80_000_000, 80_000_000]);
  assert.equal(JSON.stringify(design), snapshot);
});

const linkCommand = {
  groupId: 'manual-link',
  dividerIds: ['bottom-divider', 'top-divider'],
  anchorDividerId: 'top-divider',
};

function unlinkedDividerDesign() {
  const design = linkedDividerDesign();
  design.alignmentGroups = [];
  design.root.children[1].children[1].dividers[0].offsetTicks = 55_000_000;
  return design;
}

test('link keeps the chosen divider in place and makes both dividers move together afterward', () => {
  const design = unlinkedDividerDesign();
  const snapshot = JSON.stringify(design);

  const linked = linkDividers(design, linkCommand);
  assert.equal(linked.kind, 'applied');
  assert.equal(linked.design.root.children[0], design.root.children[0]);
  assert.deepEqual(linked.design.alignmentGroups, [{
    id: linkCommand.groupId, axis: 'x', source: 'manual', dividerIds: linkCommand.dividerIds,
  }]);
  assert.equal(linked.design.root.children[1].children[1].dividers[0].offsetTicks, 50_000_000);
  assert.equal(JSON.stringify(design), snapshot);

  const moved = moveDivider(linked.design, { dividerId: 'bottom-divider', atTicks: 80_000_000 });
  assert.equal(moved.kind, 'applied');
  const members = readDesign(moved.design).geometry.dividers.filter(divider => linkCommand.dividerIds.includes(divider.id));
  assert.deepEqual(members.map(divider => divider.coordinateTicks), [80_000_000, 80_000_000]);
});

test('link can register already aligned dividers without moving a configured neighbor', () => {
  const design = linkedDividerDesign();
  design.alignmentGroups = [];
  const bottom = design.root.children[1].children[1];
  bottom.children[0].assembly = { kind: 'fixed', id: 'assembly', panel: { kind: 'fixed', id: 'pane' } };

  const linked = linkDividers(design, linkCommand);
  assert.equal(linked.kind, 'applied');
  assert.equal(linked.design.root, design.root);
  assert.deepEqual(linked.design.alignmentGroups[0].dividerIds, linkCommand.dividerIds);
});

test('link rejects different axes, missing dividers, and existing membership', () => {
  const independent = unlinkedDividerDesign();
  const grouped = linkedDividerDesign();
  const cases = [
    [independent, { ...linkCommand, dividerIds: ['rows', 'top-divider'] }],
    [independent, { ...linkCommand, dividerIds: ['missing', 'top-divider'] }],
    [grouped, linkCommand],
  ];

  for (const [design, command] of cases) {
    const snapshot = JSON.stringify(design);
    const linked = linkDividers(design, command);
    assert.equal(linked.kind, 'rejected');
    assert.equal(linked.error.code, 'INVALID_ALIGNMENT');
    assert.equal(linked.error.elementId, command.groupId);
    assert.equal(JSON.stringify(design), snapshot);
  }
});

test('link replaces the selected single-member records and preserves unrelated full spans', () => {
  const design = unlinkedDividerDesign();
  const unrelated = { id: 'unrelated-span', axis: 'x', source: 'fullSpan', dividerIds: ['row-start'] };
  design.alignmentGroups = [
    { id: 'top-span', axis: 'x', source: 'fullSpan', dividerIds: ['top-divider'] },
    { id: 'bottom-span', axis: 'x', source: 'fullSpan', dividerIds: ['bottom-divider'] },
    unrelated,
  ];
  const snapshot = JSON.stringify(design);
  const linked = linkDividers(design, linkCommand);
  assert.equal(linked.kind, 'applied');
  assert.deepEqual(linked.design.alignmentGroups, [
    unrelated, { id: linkCommand.groupId, axis: 'x', source: 'manual', dividerIds: linkCommand.dividerIds },
  ]);
  const { dividers } = readDesign(linked.design).geometry;
  assert.deepEqual(dividers.filter(divider => linkCommand.dividerIds.includes(divider.id))
    .map(divider => divider.coordinateTicks), [70_000_000, 70_000_000]);
  assert.equal(JSON.stringify(design), snapshot);
});

test('link leaves the original geometry and groups intact when movement or validation fails', () => {
  const design = unlinkedDividerDesign();
  const bottom = design.root.children[1].children[1];
  bottom.children[0].fixedSpan = { x: 55_000_000 };
  design.root.children[1].children[0].fixedSpan = { x: 20_000_000 };
  const fixedSnapshot = JSON.stringify(design);

  const blocked = linkDividers(design, linkCommand);
  assert.equal(blocked.kind, 'rejected');
  assert.equal(blocked.error.code, 'CONSTRAINT_CONFLICT');
  assert.ok(blocked.error.relatedElementIds.includes('bottom-left'));
  assert.equal(JSON.stringify(design), fixedSnapshot);

  const unblocked = unlinkedDividerDesign();
  const snapshot = JSON.stringify(unblocked);
  const duplicate = linkDividers(unblocked, { ...linkCommand, groupId: 'top-divider' });
  assert.equal(duplicate.kind, 'rejected');
  assert.equal(duplicate.error.code, 'DUPLICATE_ID');
  assert.equal(duplicate.error.elementId, 'top-divider');
  assert.equal(JSON.stringify(unblocked), snapshot);
});

test('unlink keeps divider positions, removes a two-member manual group, and restores independent movement', () => {
  const linked = linkDividers(unlinkedDividerDesign(), linkCommand);
  assert.equal(linked.kind, 'applied');
  const snapshot = JSON.stringify(linked.design);

  const unlinked = unlinkDivider(linked.design, { dividerId: 'bottom-divider' });
  assert.equal(unlinked.kind, 'applied');
  assert.equal(unlinked.design.root, linked.design.root);
  assert.deepEqual(unlinked.design.alignmentGroups, []);
  assert.equal(JSON.stringify(linked.design), snapshot);

  const moved = moveDivider(unlinked.design, { dividerId: 'top-divider', atTicks: 80_000_000 });
  assert.equal(moved.kind, 'applied');
  const { dividers } = readDesign(moved.design).geometry;
  assert.equal(dividers.find(divider => divider.id === 'top-divider').coordinateTicks, 80_000_000);
  assert.equal(dividers.find(divider => divider.id === 'bottom-divider').coordinateTicks, 70_000_000);
});

test('unlink preserves a manual group with two remaining members and keeps unrelated groups', () => {
  const design = linkedDividerDesign();
  design.root.dividers.push({ id: 'extra-row', offsetTicks: 105_000_000 });
  design.root.children.push(partition('third', 'x', 'third-divider', 70_000_000, [leaf('third-left'), leaf('third-right')]));
  design.alignmentGroups[0].dividerIds.push('third-divider');
  const unrelated = { id: 'other-alignment', axis: 'x', source: 'fullSpan', dividerIds: ['row-start'] };
  design.alignmentGroups.push(unrelated);
  const snapshot = JSON.stringify(design);

  const unlinked = unlinkDivider(design, { dividerId: 'bottom-divider' });
  assert.equal(unlinked.kind, 'applied');
  assert.equal(unlinked.design.root, design.root);
  assert.deepEqual(unlinked.design.alignmentGroups[0], {
    id: 'aligned', axis: 'x', source: 'manual', dividerIds: ['top-divider', 'third-divider'],
  });
  assert.equal(unlinked.design.alignmentGroups[1], unrelated);
  assert.equal(JSON.stringify(design), snapshot);
});

test('unlink keeps a one-member full-span group and removes it when the last member leaves', () => {
  const design = linkedDividerDesign();
  design.alignmentGroups[0].source = 'fullSpan';

  const first = unlinkDivider(design, { dividerId: 'bottom-divider' });
  assert.equal(first.kind, 'applied');
  assert.deepEqual(first.design.alignmentGroups, [{
    id: 'aligned', axis: 'x', source: 'fullSpan', dividerIds: ['top-divider'],
  }]);

  const last = unlinkDivider(first.design, { dividerId: 'top-divider' });
  assert.equal(last.kind, 'applied');
  assert.deepEqual(last.design.alignmentGroups, []);
  assert.equal(last.design.root, design.root);
});

test('unlink leaves an independent divider unchanged and rejects an unknown divider', () => {
  const design = unlinkedDividerDesign();
  const snapshot = JSON.stringify(design);

  assert.deepEqual(unlinkDivider(design, { dividerId: 'top-divider' }), { kind: 'unchanged' });
  const unknown = unlinkDivider(design, { dividerId: 'missing' });
  assert.equal(unknown.kind, 'rejected');
  assert.equal(unknown.error.code, 'INVALID_ALIGNMENT');
  assert.equal(unknown.error.elementId, 'missing');
  assert.equal(JSON.stringify(design), snapshot);
});

function enumerateFlatOffsets(split, oldSpan, newSpan, pins) {
  let best;
  let bestCost = Infinity;
  const offsets = [];

  function visit(start, index, cost) {
    const fixed = split.children[index].fixedSpan?.[split.axis];
    if (index === split.dividers.length) {
      if (newSpan > start && (fixed === undefined || newSpan - start === fixed) && cost < bestCost) {
        best = [...offsets];
        bestCost = cost;
      }
      return;
    }

    const divider = split.dividers[index];
    const pinned = pins.get(divider.id);
    for (let end = start + 1; end < newSpan; end++) {
      if ((fixed !== undefined && end - start !== fixed) || (pinned !== undefined && end !== pinned)) continue;
      offsets.push(end);
      visit(end, index + 1, cost + Math.abs(end * oldSpan - divider.offsetTicks * newSpan));
      offsets.pop();
    }
  }

  visit(0, 0, 0);
  return best;
}

test('flat split solver agrees with exhaustive small layouts, including equal costs and pinned edges', () => {
  for (const widths of [[2, 2, 3], [1, 3, 2, 1], [2, 1, 2, 2]]) {
    const oldSpan = widths.reduce((sum, width) => sum + width, 0);
    for (let mask = 0; mask < 2 ** widths.length; mask++) {
      const locked = widths.map((_, index) => index).filter(index => (mask & (1 << index)) !== 0);
      const split = flatSplit(widths, locked);
      for (let newSpan = widths.length; newSpan <= 9; newSpan++) {
        const cases = [new Map(), new Map([['cut-0', 2]]), new Map([['cut-0', 2], ['cut-1', 4]])];
        for (const pins of cases) {
          const expected = enumerateFlatOffsets(split, oldSpan, newSpan, pins);
          if (expected === undefined) {
            assert.throws(() => solveFlatSplit(split, oldSpan, newSpan, pins), { code: 'CONSTRAINT_CONFLICT' });
          } else {
            const solved = solveFlatSplit(split, oldSpan, newSpan, pins);
            assert.deepEqual(solved.dividers.map(divider => divider.offsetTicks), expected);
          }
        }
      }
    }
  }
});

test('O06 confirms adjacent subtree removal, rejects stale plans and prunes discarded references', () => {
  const design = linkedDividerDesign();
  const history = createHistory(design);
  const first = removeDivider(design, { dividerId: 'rows' });
  assert.equal(first.kind, 'confirmationRequired');
  assert.equal(recordDesign(history, first), history);
  const command = { dividerId: 'rows', keepSectionId: 'bottom-row' };
  const plan = removeDivider(design, command);
  assert.ok(plan.affectedIds.includes('top-divider'));
  assert.ok(plan.affectedIds.includes('aligned'));
  assert.ok(plan.affectedIds.includes('bottom-row'));
  const edited = { ...design, kind: 'door' };
  const stale = removeDivider(edited, { ...command, planId: plan.planId });
  assert.equal(stale.error.code, 'STALE_CONFIRMATION');
  const result = removeDivider(design, { ...command, planId: plan.planId });
  assert.equal(result.kind, 'applied');
  assert.equal(result.design.root.id, 'frame');
  assert.deepEqual(result.design.alignmentGroups, []);
  const { dividers } = readDesign(result.design).geometry;
  assert.deepEqual(dividers.map(item => [item.id, item.coordinateTicks, item.endTicks]), [
    ['row-start', 20_000_000, 140_000_000], ['bottom-divider', 70_000_000, 140_000_000],
  ]);
  assert.equal(recordDesign(history, result).snapshots.length, 2);
  assert.equal(design.alignmentGroups.length, 1);
});

test('removal extends two empty neighbors and rejects an incompatible retained lock', () => {
  const plain = emptyDesign();
  plain.root = flatSplit([3_000_000, 4_000_000, 3_000_000]);
  const merged = removeDivider(plain, { dividerId: 'cut-0' });
  assert.equal(merged.kind, 'applied');
  assert.deepEqual(merged.design.root.children.map(item => item.id), ['cell-0', 'cell-2']);
  assert.equal(merged.design.root.dividers[0].offsetTicks, 7_000_000);

  const locked = emptyDesign();
  locked.root = flatSplit([3_000_000, 4_000_000, 3_000_000], [0]);
  const command = { dividerId: 'cut-0', keepSectionId: 'cell-0' };
  const plan = removeDivider(locked, command);
  assert.equal(plan.kind, 'confirmationRequired');
  const rejected = removeDivider(locked, { ...command, planId: plan.planId });
  assert.equal(rejected.kind, 'rejected');
  assert.equal(rejected.error.code, 'CONSTRAINT_CONFLICT');
  assert.equal(locked.root.children[0].fixedSpan.x, 3_000_000);
});

test('Drawing presets survive serialization and reject invalid slot or glass', () => {
  const base = fixture('v2-partial-divider').design;
  const design = { ...base, profileSlot: 3, glassMm: 24 };
  assert.deepEqual(readLayout(writeDesignV2(design)).design, design);
  assert.deepEqual(readDesign(design).geometry, readDesign(base).geometry);
  for (let profileSlot = 1; profileSlot <= 12; profileSlot++) {
    const preset = { ...design, profileSlot };
    assert.deepEqual(readLayout(writeDesignV2(preset)).design, preset);
  }
  for (const invalid of [{profileSlot: 0}, {profileSlot: 13}, {glassMm: 7}, {glassMm: '24'}]) {
    rejectsDesign({ ...design, ...invalid }, 'INVALID_CONTRACT');
  }
});

test('workshop finishes retain custom glass and accessories without changing dimensions', () => {
  const { design } = fixture('v2-partial-divider');
  const finish = { glass:6.5, glassRef:'blue', tint:'#abcdef', colour:'#001122', finishName:'navy', extras:['seal', 'handle'] };
  const saved = readLayout(writeDesignV2({...design, finish})).design;
  assert.deepEqual(saved.finish, finish);
  assert.deepEqual(saved.extent, design.extent);
});

test('invalid thickness and invalid workshop extras are rejected', () => {
  const { design } = fixture('v2-partial-divider');
  for (const finish of [{glass:0},{glass:201},{extras:['']},{extras:[1]},{extras:Array(65).fill('seal')}]) {
    assert.throws(() => readDesign({...design,finish}), {code:'INVALID_CONTRACT'});
  }
});
