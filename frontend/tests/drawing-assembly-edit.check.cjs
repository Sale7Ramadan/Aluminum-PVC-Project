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
const { previewSwingDraft, startSwingDraft } = require('../dist/drawing-viewer/app/drawing-editor/drawing-swing-edit.js');
const {
  drawingAssemblyName, drawingAssemblyThumbnail, editableDrawingAssembly, prepareDrawingAssemblyPreset, reviewDrawingAssembly,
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

test('library configurations use actual cell dimensions and require room for both sliding sashes', () => {
  const design = emptyDoor();
  const geometry = deriveLayout(design);
  const widthTicks = design.extent.widthTicks;
  const id = design.root.id;
  const presets = [
    [{ kind: 'fixed' }, ['fixed']],
    [{ kind: 'hinged', hingeEdge: 'left', swing: 'inward' }, ['hinged']],
    [{ kind: 'sliding' }, ['sliding', 'sliding']],
  ];
  for (const [preset, kinds] of presets) {
    const configuration = prepareDrawingAssemblyPreset(preset, widthTicks);
    const result = reviewDrawingAssembly(design, geometry, id, configuration, 'preset');
    assert.equal(result.kind, 'ready');
    assert.equal(result.commit.intent, 'add');
    assert.deepEqual(deriveLayout(result.commit.design), geometry);
    const opening = open(result.commit.design, id);
    assert.deepEqual(opening.panels.map(item => item.panel.kind), kinds);
    const end = opening.panels.at(-1).bounds;
    assert.equal(end.leftTicks + end.widthTicks, widthTicks);
    if (preset.kind === 'sliding') assert.equal(result.commit.design.root.assembly.tracks.length, 2);
  }
  assert.equal(prepareDrawingAssemblyPreset({ kind: 'sliding' }, 1), undefined);
  const fitted = prepareDrawingAssemblyPreset({ kind: 'sliding' }, 3);
  assert.equal(fitted.draft.panels.length, 2);
  assert.deepEqual(fitted.draft.panels.map(({ end }) => end), ['0.000002', '0.000003']);
});

test('library thumbnails use the same geometric openings as placing the preset on their sample frame', () => {
  const presets = [
    { kind: 'fixed' }, { kind: 'hinged', hingeEdge: 'left', swing: 'inward' }, { kind: 'sliding' },
  ];
  for (const preset of presets) {
    const thumbnail = drawingAssemblyThumbnail(preset);
    const frame = thumbnail.geometry.sections[0];
    const design = emptyDoor();
    design.extent = { widthTicks: frame.bounds.widthTicks, heightTicks: frame.bounds.heightTicks };
    design.root.id = frame.id;
    const configuration = prepareDrawingAssemblyPreset(preset, design.extent.widthTicks);
    const result = reviewDrawingAssembly(design, thumbnail.geometry, frame.id, configuration, 'preset');
    assert.equal(result.kind, 'ready');
    assert.deepEqual(thumbnail.openings, deriveOpeningLayout(result.commit.design.root, thumbnail.geometry));
  }
});

test('a changed library preset replaces an existing assembly of the same kind with one undo step', () => {
  const design = sample();
  const geometry = deriveLayout(design);
  const id = 'left';
  const previous = section(design, id).assembly;
  const configuration = prepareDrawingAssemblyPreset({ kind: 'hinged', hingeEdge: 'right', swing: 'outward' }, 70_000_000);
  const plan = reviewDrawingAssembly(design, geometry, id, configuration, 'preset');
  assert.equal(plan.kind, 'ready');
  assert.equal(plan.commit.intent, 'replace');
  const initial = createDrawingEditSession(design);
  const applied = applyDrawingAssembly(initial, plan.commit);
  const current = section(displayedDrawing(applied), id).assembly;
  assert.notEqual(current.id, previous.id);
  assert.deepEqual(editableDrawingAssembly(current), configuration);
  assert.equal(applied.history.snapshots.length, 2);
  assert.equal(displayedDrawing(changeDrawingHistory(applied, 'undo')), design);
  assert.equal(reviewDrawingAssembly(design, geometry, id, editableDrawingAssembly(previous), 'preset').kind, 'unchanged');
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

test('a horizontal fixed and hinged assembly keeps precise widths and leaves the section layout intact', () => {
  const design = emptyDoor();
  const draft = startSwingDraft(design.extent.widthTicks);
  assert.deepEqual(startSwingDraft(90_000_001).panels.map(panel => panel.length), ['45.000001', '45']);
  draft.panels[0] = { ...draft.panels[0], kind: 'fixed', length: '٣٠٫٠٠٠٠٠١' };
  draft.panels[1] = { ...draft.panels[1], length: '59.999999', swing: 'outward' };
  const result = review(design, design.root.id, { kind: 'swing', draft });
  assert.equal(result.kind, 'ready');
  assert.equal(result.commit.intent, 'add');
  const next = result.commit.design;
  assert.equal(design.root.assembly, null);
  assert.deepEqual(deriveLayout(next), deriveLayout(design));
  assert.equal(drawingAssemblyName(next.root.assembly), 'تجميعة مفصلية بعدّة عناصر');
  const { panels } = open(next, design.root.id);
  assert.deepEqual(panels.map(item => [item.bounds.leftTicks, item.bounds.widthTicks]), [[0, 30_000_001], [30_000_001, 59_999_999]]);
  assert.deepEqual(panels.map(item => [item.panel.kind, item.panel.hingeEdge, item.panel.swing]), [
    ['fixed', undefined, undefined], ['hinged', 'right', 'outward'],
  ]);
  const editable = editableDrawingAssembly(next.root.assembly);
  assert.equal(review(next, design.root.id, editable).kind, 'unchanged');
  const [fixed, hinged] = editable.draft.panels;
  const equivalent = { ...editable, draft: { ...editable.draft, panels: [fixed, { ...hinged, length: '٥٩٫٩٩٩٩٩٩' }] } };
  assert.equal(review(next, design.root.id, equivalent).kind, 'unchanged');
});

test('vertical swing editing preserves IDs through reorder, independent openings, and one undo step', () => {
  const design = emptyDoor();
  const draft = startSwingDraft(design.extent.heightTicks);
  const first = review(design, design.root.id, { kind: 'swing', draft: { ...draft, axis: 'y' } });
  const previous = first.commit.design;
  const original = previous.root.assembly;
  const existing = editableDrawingAssembly(original).draft;
  const [firstPanel, secondPanel] = existing.panels;
  const revised = [
    { ...secondPanel, length: '100', hingeEdge: 'bottom', swing: 'outward' },
    { ...firstPanel, length: '70', hingeEdge: 'top', swing: 'inward' },
    { key: 'new-fixed', length: '40', kind: 'fixed', hingeEdge: 'left', swing: 'inward' },
  ];
  const edit = review(previous, design.root.id, { kind: 'swing', draft: { ...existing, panels: revised } });
  assert.equal(edit.commit.intent, 'update');
  const next = edit.commit.design;
  assert.equal(next.root.assembly.id, original.id);
  const { panels, axis } = open(next, design.root.id);
  assert.equal(axis, 'y');
  assert.deepEqual(panels.map(item => [item.bounds.topTicks, item.bounds.heightTicks]), [
    [0, 100_000_000], [100_000_000, 70_000_000], [170_000_000, 40_000_000],
  ]);
  assert.deepEqual(panels.map(item => [item.panel.kind, item.panel.hingeEdge, item.panel.swing]), [
    ['hinged', 'bottom', 'outward'], ['hinged', 'top', 'inward'], ['fixed', undefined, undefined],
  ]);
  assert.deepEqual(panels.slice(0, 2).map(item => item.panel.id), [secondPanel.id, firstPanel.id]);
  assert.equal(new Set(sectionElementIds(next.root)).size, sectionElementIds(next.root).length);
  const applied = applyDrawingAssembly(createDrawingEditSession(previous), edit.commit);
  assert.equal(applied.history.snapshots.length, 2);
  const undone = changeDrawingHistory(applied, 'undo');
  assert.equal(displayedDrawing(undone), previous);
  assert.equal(displayedDrawing(changeDrawingHistory(undone, 'redo')), next);
});

test('swing preparation reports the active dimension and exact shortfall or excess', () => {
  const design = emptyDoor();
  const draft = startSwingDraft(design.extent.widthTicks);
  const [first, second] = draft.panels;
  const edit = (panels, axis = 'x') => review(design, design.root.id, { kind: 'swing', draft: { ...draft, axis, panels } });
  for (const [value, message] of [
    ['', /عرض الدرفة 2.*أدخل القياس/], ['0', /أكبر من صفر/], ['1.0000001', /ست منازل عشرية/],
    ['44.999999', /عرض الخانة.*زيد المجموع 0\.000001 سم/], ['45.000001', /نقّص المجموع 0\.000001 سم/],
  ]) {
    const result = edit([first, { ...second, length: value }]);
    assert.equal(result.kind, 'rejected');
    assert.match(result.message, message);
  }
  assert.match(edit([first, { ...second, length: '' }], 'y').message, /ارتفاع الدرفة 2/);
  assert.match(edit([first, second], 'y').message, /ارتفاع الخانة.*زيد المجموع 120 سم/);
  assert.match(edit([{ ...first, kind: 'fixed' }, { ...second, kind: 'fixed' }]).message, /درفة مفصلية واحدة على الأقل/);
  assert.equal(design.root.assembly, null);
});

test('replacing other mechanisms is explicit and a narrow opening can keep one hinged panel', () => {
  const design = sample();
  const before = section(design, 'left').assembly;
  const replacement = review(design, 'left', { kind: 'swing', draft: startSwingDraft(70_000_000) });
  assert.equal(replacement.commit.intent, 'replace');
  assert.notEqual(section(replacement.commit.design, 'left').assembly.id, before.id);
  assert.equal(section(design, 'left').assembly, before);

  const narrow = emptyDoor();
  const leaf = narrow.root;
  narrow.root = {
    kind: 'split', id: 'root', axis: 'x', dividers: [{ id: 'cut', offsetTicks: 1 }],
    children: [leaf, { kind: 'leaf', id: 'neighbor', assembly: null }],
  };
  const draft = startSwingDraft(1);
  const add = review(narrow, leaf.id, { kind: 'swing', draft });
  assert.equal(add.kind, 'ready');
  const added = section(add.commit.design, leaf.id).assembly;
  assert.equal(added.panels.length, 1);
  assert.equal(editableDrawingAssembly(added).kind, 'hinged');
});

test('an unfinished swing draft keeps previewing measured panels and tracks additions, deletions and opening changes', () => {
  const design = emptyDoor();
  const base = startSwingDraft(design.extent.widthTicks);
  const original = review(design, design.root.id, { kind: 'swing', draft: base }).commit.design;
  const bounds = deriveLayout(original).sections[0].bounds;
  const [first, second] = editableDrawingAssembly(original.root.assembly).draft.panels;
  const added = { ...second, key: 'new', id: undefined, length: '' };
  const draft = { ...base, panels: [{ ...first, swing: 'outward', length: '٤٠٫٠٠٠٠٠١' }, second, added] };
  const preview = previewSwingDraft(draft, bounds, original.root.id);
  assert.deepEqual(preview.summary, { totalTicks: 85_000_001, remainingTicks: 4_999_999, incompleteCount: 1 });
  assert.deepEqual(preview.opening.panels.map(item => [item.panel.id, item.panel.swing, item.bounds.widthTicks]), [
    [first.id, 'outward', 40_000_001], [second.id, 'inward', 45_000_000],
  ]);
  assert.equal(review(original, original.root.id, { kind: 'swing', draft }).kind, 'rejected');

  const deleted = { ...draft, panels: [draft.panels[0], { ...second, kind: 'fixed', length: '49.999999' }] };
  const refreshed = previewSwingDraft(deleted, bounds, original.root.id);
  assert.deepEqual(refreshed.summary, { totalTicks: 90_000_000, remainingTicks: 0, incompleteCount: 0 });
  assert.equal(refreshed.opening.panels[1].panel.kind, 'fixed');
  assert.equal(review(original, original.root.id, { kind: 'swing', draft: deleted }).kind, 'ready');
  assert.deepEqual(original.root.assembly.panels.map(({ panel }) => [panel.kind, panel.swing]), [
    ['hinged', 'inward'], ['hinged', 'inward'],
  ]);
});

test('the vertical swing preview shows surplus and keeps the rendered part within the physical opening', () => {
  const design = emptyDoor();
  const bounds = { ...design.extent, leftTicks: 12_000_000, topTicks: 8_000_000 };
  const base = startSwingDraft(design.extent.heightTicks);
  const [first, second] = base.panels;
  const draft = {
    axis: 'y', panels: [
      { ...first, kind: 'fixed', length: '100' }, { ...second, length: '120' },
      { ...first, key: 'extra', length: '10' },
    ],
  };
  const { summary, opening } = previewSwingDraft(draft, bounds, design.root.id);
  assert.deepEqual(summary, { totalTicks: 230_000_000, remainingTicks: -20_000_000, incompleteCount: 0 });
  assert.deepEqual(opening.panels.map(({ bounds: pane }) => [pane.leftTicks, pane.topTicks, pane.heightTicks]), [
    [12_000_000, 8_000_000, 100_000_000], [12_000_000, 108_000_000, 110_000_000],
  ]);
  assert.equal(review(design, design.root.id, { kind: 'swing', draft }).kind, 'rejected');
});

test('Three and four sliders, paired and mixed presets preserve the full span', () => {
  for (const preset of [{kind:'sliding',count:3},{kind:'sliding',count:4},{kind:'pair',fixedLeft:false},{kind:'pair',fixedLeft:true}]) {
    const view = drawingAssemblyThumbnail(preset);
    assert.equal(view.openings[0].panels.length, preset.count ?? 2);
    const draft = prepareDrawingAssemblyPreset(preset, 100000001).draft;
    if (preset.kind === 'sliding') assert.equal(draft.panels.at(-1).end,'100.000001');
    else assert.equal(draft.panels[0].length,'50.000001');
  }
});

test('Folding preview identifies the stacking edge and four panels', () => {
  const opening = drawingAssemblyThumbnail({kind:'folding'}).openings[0];
  assert.equal(opening.foldSide, 'left');
  assert.equal(opening.panels.length, 4);
});

test('A glass drop binds thickness only to the new fixed pane and preserves other finishes', () => {
  const base = emptyDoor();
  const first = review(base, base.root.id, {kind:'fixed', glass:8}).commit.design;
  assert.equal(first.root.assembly.panel.finish.glass, 8);
  assert.equal(first.glassMm, undefined);
  assert.equal(base.root.assembly, null);
  first.root.assembly.panel.finish.tint = 'أخضر';
  const changed = reviewDrawingAssembly(first, deriveLayout(first), first.root.id, {kind:'fixed', glass:12}, 'preset');
  assert.equal(changed.commit.intent, 'replace');
  assert.deepEqual(changed.commit.design.root.assembly.panel.finish, {glass:12, tint:'أخضر'});
  assert.equal(first.root.assembly.panel.finish.glass, 8);
});
