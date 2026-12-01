const assert = require('node:assert/strict');
const { test } = require('node:test');
const { resizeAssembly } = require('../dist/drawing-engine/geometry/resize-assembly.js');
const { setAssembly } = require('../dist/drawing-engine/operations/set-assembly.js');

const hinged = { id: 'sash', kind: 'hinged', hingeEdge: 'left', swing: 'inward' };
const fixed = { id: 'fixed', kind: 'fixed' };
const extent = (widthTicks, heightTicks = 100_000) => ({ widthTicks, heightTicks });

test('assembly resizing shares rounded swing boundaries and leaves the source intact', () => {
  const assembly = { id: 'a', kind: 'swing', axis: 'x', panels: [
    { panel: hinged, startTicks: 0, endTicks: 3 },
    { panel: fixed, startTicks: 3, endTicks: 5 },
  ] };
  const result = resizeAssembly(assembly, extent(5), extent(4));
  assert.deepEqual(result.panels.map(item => [item.startTicks, item.endTicks]), [[0, 2], [2, 4]]);
  assert.equal(result.panels[0].panel, hinged);
  assert.equal(assembly.panels[0].endTicks, 3);
});

test('assembly resizing rejects the loss of a sliding overlap and a zero-length panel', () => {
  const assembly = { id: 'a', kind: 'sliding', axis: 'x', tracks: [{ id: 'one' }, { id: 'two' }], panels: [
    { panel: { ...fixed, trackId: 'one' }, startTicks: 0, endTicks: 3 },
    { panel: { id: 'slider', kind: 'sliding', direction: 'positive', trackId: 'two' }, startTicks: 2, endTicks: 5 },
  ] };
  assert.throws(() => resizeAssembly(assembly, extent(5), extent(2)), { code: 'INVALID_ASSEMBLY', elementId: 'slider' });
  const narrow = { ...assembly, panels: [{ ...assembly.panels[0], endTicks: 1 }, { ...assembly.panels[1], startTicks: 1 }] };
  assert.throws(() => resizeAssembly(narrow, extent(5), extent(2)), { code: 'INVALID_ASSEMBLY', elementId: 'fixed' });
});

test('setting and clearing a leaf assembly is atomic, including a rejected replacement', () => {
  const design = { schemaVersion: 2, unit: 'mm', kind: 'window', extent: extent(100_000),
    root: { id: 'frame', kind: 'leaf', assembly: null }, alignmentGroups: [] };
  const assembly = { id: 'a', kind: 'fixed', panel: fixed };
  const applied = setAssembly(design, { sectionId: 'frame', assembly });
  assert.equal(applied.kind, 'applied');
  assert.equal(setAssembly(applied.design, { sectionId: 'frame', assembly }).kind, 'unchanged');
  assert.equal(setAssembly(applied.design, { sectionId: 'frame', assembly: { ...assembly, id: 'frame' } }).kind, 'rejected');
  assert.equal(applied.design.root.assembly, assembly);
  assert.equal(setAssembly(applied.design, { sectionId: 'frame', assembly: null }).design.root.assembly, null);
  assert.equal(design.root.assembly, null);
});
