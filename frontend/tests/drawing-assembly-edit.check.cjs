// الهدف: فحص التكوين المفرد واتجاهات الفتح والمعرّفات والتراجع عن الاستبدال أو الإزالة.
// Purpose: Verify single-panel configurations, physical opening directions, IDs, and history.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const reference = require('../../tests/fixtures/drawing-engine/v2-partial-divider.json');
const { deriveLayout } = require('../dist/drawing-viewer/drawing-engine/geometry/derive-layout.js');
const { deriveOpeningLayout } = require('../dist/drawing-viewer/drawing-engine/geometry/derive-opening-layout.js');
const { findSection, sectionElementIds } = require('../dist/drawing-viewer/drawing-engine/model/section-tree.js');
const {
  drawingAssemblyName, editableDrawingAssembly, reviewDrawingAssembly,
} = require('../dist/drawing-viewer/app/drawing-editor/drawing-assembly-edit.js');
const {
  applyDrawingAssembly, changeDrawingDimension, changeDrawingDrag, changeDrawingHistory,
  createDrawingEditSession, displayedDrawing,
} = require('../dist/drawing-viewer/app/drawing-editor/drawing-edit-session.js');

const sample = () => structuredClone(reference.design);
const section = (design, id) => findSection(design.root, id).section;
const review = (design, id, configuration) => reviewDrawingAssembly(design, deriveLayout(design), id, configuration);
const open = (design, id) => deriveOpeningLayout(design.root, deriveLayout(design)).find(item => item.sectionId === id);
const emptyDoor = () => ({
  schemaVersion: 2, unit: 'mm', kind: 'door', extent: { widthTicks: 90_000_000, heightTicks: 210_000_000 },
  root: { kind: 'leaf', id: 'assembly-edit-1', assembly: null }, alignmentGroups: [],
});

test('each supported single-panel kind covers the exact cell and preserves its physical opening settings', () => {
  const cases = [
    { kind: 'fixed' },
    { kind: 'hinged', hingeEdge: 'right', swing: 'outward' },
    { kind: 'tilt', pivotEdge: 'top', swing: 'outward' },
    { kind: 'tiltTurn', hingeEdge: 'left', tiltPivotEdge: 'bottom', turnSwing: 'outward', tiltSwing: 'inward' },
  ];
  const design = emptyDoor();
  const originalLayout = deriveLayout(design);
  for (const configuration of cases) {
    const result = review(design, design.root.id, configuration);
    assert.equal(result.kind, 'ready');
    assert.equal(result.commit.intent, 'add');
    const modified = result.commit.design;
    assert.deepEqual(deriveLayout(modified), originalLayout);
    const { panels, assemblyId } = open(modified, design.root.id);
    assert.deepEqual(panels.map(item => item.bounds), [originalLayout.sections[0].bounds]);
    assert.notEqual(assemblyId, design.root.id);
    assert.notEqual(assemblyId, panels[0].panel.id);
    assert.deepEqual(editableDrawingAssembly(modified.root.assembly), configuration);
  }
  assert.equal(design.root.assembly, null);
});

test('editing direction keeps the existing assembly, sash ID and distribution axis', () => {
  const design = sample();
  const before = section(design, 'left');
  const original = editableDrawingAssembly(before.assembly);
  assert.deepEqual(original, { kind: 'hinged', hingeEdge: 'left', swing: 'inward' });
  assert.equal(review(design, 'left', original).kind, 'unchanged');
  const edited = review(design, 'left', { ...original, hingeEdge: 'right', swing: 'outward' });
  assert.equal(edited.commit.intent, 'update');
  const after = section(edited.commit.design, 'left');
  assert.equal(after.assembly.id, before.assembly.id);
  assert.equal(after.assembly.axis, 'y');
  assert.equal(after.assembly.panels[0].panel.id, before.assembly.panels[0].panel.id);
  assert.equal(after.assembly.panels[0].endTicks, 140_000_000);
  assert.deepEqual(after.fixedSpan, before.fixedSpan);
  assert.equal(section(edited.commit.design, 'right'), section(design, 'right'));
});

test('replacement and removal are independently reversible, including an existing sliding assembly', () => {
  const design = sample();
  const original = section(design, 'right-bottom').assembly;
  assert.equal(drawingAssemblyName(original), 'تجميعة سحّابة');
  assert.equal(editableDrawingAssembly(original), undefined);
  const initial = createDrawingEditSession(design);
  const replacement = review(design, 'right-bottom', { kind: 'fixed' });
  assert.equal(replacement.commit.intent, 'replace');
  const replaced = applyDrawingAssembly(initial, replacement.commit);
  const modified = displayedDrawing(replaced);
  const newAssembly = section(modified, 'right-bottom').assembly;
  assert.notEqual(newAssembly.id, original.id);
  assert.equal(replaced.history.snapshots.length, 2);
  assert.equal(section(displayedDrawing(initial), 'right-bottom').assembly, original);
  const undone = changeDrawingHistory(replaced, 'undo');
  assert.equal(section(displayedDrawing(undone), 'right-bottom').assembly, original);
  const redone = changeDrawingHistory(undone, 'redo');
  assert.equal(displayedDrawing(redone), modified);

  const removal = review(modified, 'right-bottom', { kind: 'empty' });
  assert.equal(removal.commit.intent, 'remove');
  const removed = applyDrawingAssembly(replaced, removal.commit);
  assert.equal(section(displayedDrawing(removed), 'right-bottom').assembly, null);
  assert.equal(removed.history.snapshots.length, 3);
  assert.equal(review(displayedDrawing(removed), 'right-bottom', { kind: 'empty' }).kind, 'unchanged');
  assert.equal(section(displayedDrawing(changeDrawingHistory(removed, 'undo')), 'right-bottom').assembly, newAssembly);
});

test('new assemblies allocate independent IDs and a stale or invalid target cannot change history', () => {
  const design = sample();
  const first = review(design, 'right-top', { kind: 'hinged', hingeEdge: 'right', swing: 'inward' }).commit;
  const next = review(first.design, 'right-bottom', { kind: 'hinged', hingeEdge: 'left', swing: 'outward' }).commit;
  const ids = sectionElementIds(next.design.root);
  assert.equal(ids.length, new Set(ids).size);
  assert.notEqual(section(first.design, 'right-top').assembly.id, section(next.design, 'right-bottom').assembly.id);
  assert.equal(review(design, 'right', { kind: 'fixed' }).kind, 'rejected');
  assert.equal(review(design, 'missing', { kind: 'fixed' }).kind, 'rejected');
  const initial = createDrawingEditSession(design);
  const active = changeDrawingDrag(initial, { kind: 'begin', dividerId: 'h1' });
  assert.equal(applyDrawingAssembly(active, first), active);
  const resized = changeDrawingDimension(initial, { target: { id: 'h1', kind: 'divider' }, field: 'position', text: '45' });
  const rejected = applyDrawingAssembly(resized, first);
  assert.equal(rejected.history, resized.history);
  assert.match(rejected.message.text, /اتغيّر المخطّط/);
});
