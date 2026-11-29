const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { readLayout, writeDesignV2 } = require('../dist/drawing-engine/serialization/layout-codec.js');
const { splitSection } = require('../dist/drawing-engine/operations/split-section.js');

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

test('split rejects a configured leaf and duplicate IDs atomically', () => {
  const { design } = fixture('v2-partial-divider');
  const snapshot = JSON.stringify(design);
  const command = { sectionId: 'left', axis: 'x', count: 2, dividerIds: ['new-divider'], childIds: ['new-left', 'new-right'] };
  const configured = splitSection(design, command);
  assert.equal(configured.kind, 'rejected');
  assert.equal(configured.error.code, 'INVALID_SPLIT_TARGET');
  assert.equal(JSON.stringify(design), snapshot);
  const initial = emptyDesign();
  const duplicate = splitSection(initial, { ...command, sectionId: 'frame', childIds: ['frame', 'other'] });
  assert.equal(duplicate.kind, 'rejected');
  assert.equal(duplicate.error.code, 'DUPLICATE_ID');
  assert.equal(initial.root.kind, 'leaf');
});
