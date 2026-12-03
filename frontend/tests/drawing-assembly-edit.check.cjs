// الهدف: فحص التجميعات واتجاهات الفتح ومسارات السحّاب ودقة المواضع والتاريخ.
// Purpose: Verify assembly configurations, opening directions, sliding tracks, precision, and history.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const reference = require('../../tests/fixtures/drawing-engine/v2-partial-divider.json');
const { deriveLayout } = require('../dist/drawing-viewer/drawing-engine/geometry/derive-layout.js');
const { deriveOpeningLayout } = require('../dist/drawing-viewer/drawing-engine/geometry/derive-opening-layout.js');
const { findSection, sectionElementIds } = require('../dist/drawing-viewer/drawing-engine/model/section-tree.js');
const { parseDrawingMeasurement } = require('../dist/drawing-viewer/app/drawing-editor/drawing-measure-input.js');
const { readSlidingDraft, startSlidingDraft } = require('../dist/drawing-viewer/app/drawing-editor/drawing-sliding-edit.js');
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
  assert.equal(editableDrawingAssembly(original).kind, 'sliding');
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

test('sliding edits keep exact positions, track depth, assembly IDs and existing panel IDs', () => {
  const design = sample();
  const original = section(design, 'right-bottom').assembly;
  const existing = readSlidingDraft(original);
  assert.equal(review(design, 'right-bottom', { kind: 'sliding', draft: existing }).kind, 'unchanged');
  const normalized = { ...existing, panels: existing.panels.map((panel, index) => ({
    ...panel, start: index === 0 ? '٠٫٠٠' : '50.000000',
  })) };
  assert.equal(review(design, 'right-bottom', { kind: 'sliding', draft: normalized }).kind, 'unchanged');

  const changed = { ...existing, tracks: [...existing.tracks].reverse(),
    panels: existing.panels.map((panel, index) => index === 0 ? { ...panel, end: '٦٠٫٠٠٠٠٠١' } : panel) };
  const result = review(design, 'right-bottom', { kind: 'sliding', draft: changed });
  assert.equal(result.commit.intent, 'update');
  const edited = section(result.commit.design, 'right-bottom').assembly;
  assert.equal(edited.id, original.id);
  assert.deepEqual(edited.tracks, [...original.tracks].reverse());
  assert.deepEqual(edited.panels.map(item => item.panel), original.panels.map(item => item.panel));
  assert.equal(edited.panels[0].endTicks, 60_000_001);
  assert.equal(original.panels[0].endTicks, 60_000_000);
  assert.deepEqual(deriveLayout(result.commit.design), deriveLayout(design));
  const applied = applyDrawingAssembly(createDrawingEditSession(design), result.commit);
  assert.equal(applied.history.snapshots.length, 2);
  assert.equal(displayedDrawing(changeDrawingHistory(applied, 'undo')), design);
});

test('a vertical sliding assembly accepts several tracks, an independent fixed pane and separately chosen directions', () => {
  const design = emptyDoor();
  const initial = startSlidingDraft(design.extent.heightTicks);
  const thirdTrack = { key: 'third-track' };
  const fixed = { key: 'third-panel', kind: 'fixed', direction: 'both', trackKey: null, start: '35.000001', end: '150' };
  const draft = { ...initial, axis: 'y',
    tracks: [...initial.tracks, thirdTrack], panels: [initial.panels[1], fixed, initial.panels[0]] };
  const result = review(design, design.root.id, { kind: 'sliding', draft });
  assert.equal(result.kind, 'ready');
  const { assembly } = result.commit.design.root;
  assert.equal(assembly.kind, 'sliding');
  assert.equal(assembly.axis, 'y');
  assert.equal(assembly.tracks.length, 3);
  assert.deepEqual(assembly.panels.map(item => [item.startTicks, item.endTicks]), [
    [0, 105_000_000], [35_000_001, 150_000_000], [105_000_000, 210_000_000],
  ]);
  assert.deepEqual(assembly.panels.map(item => item.panel.direction), ['positive', undefined, 'negative']);
  assert.equal(assembly.panels[1].panel.trackId, undefined);
  const geometry = open(result.commit.design, design.root.id);
  assert.equal(geometry.panels[1].bounds.topTicks, 35_000_001);
  assert.equal(geometry.panels[1].bounds.widthTicks, 90_000_000);
  const ids = sectionElementIds(result.commit.design.root);
  assert.equal(ids.length, new Set(ids).size);
});

test('sliding edits reject gaps, overflow, invalid track references, and overlap on the same track', () => {
  const design = sample();
  const draft = readSlidingDraft(section(design, 'right-bottom').assembly);
  const editSecond = change => review(design, 'right-bottom', {
    kind: 'sliding', draft: { ...draft, panels: [draft.panels[0], { ...draft.panels[1], ...change }] },
  });
  assert.match(editSecond({ trackKey: draft.panels[0].trackKey }).message, /نفس المسار/);
  assert.match(editSecond({ start: '61' }).message, /تغطّي الخانة بالكامل/);
  assert.match(editSecond({ end: '111' }).message, /ضمن حدودها/);
  assert.match(editSecond({ trackKey: 'missing' }).message, /مساراً موجوداً للوح 2/);
  assert.match(editSecond({ kind: 'fixed' }).message, /ضلفة متحرّكة/);
  assert.match(editSecond({ start: '10.0000001' }).message, /ست منازل عشرية/);
  assert.equal(parseDrawingMeasurement('٠').kind, 'invalid');
  assert.deepEqual(parseDrawingMeasurement('٠٫٠', { allowZero: true }), { kind: 'parsed', ticks: 0 });
  assert.equal(section(design, 'right-bottom').assembly.panels[1].startTicks, 50_000_000);
});
