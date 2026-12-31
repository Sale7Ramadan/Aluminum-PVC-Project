// الهدف: فحص تاريخ المحرّر للسحب والتعديل الرقمي والنسخ والعكس وتطبيق القوالب.
// Purpose: Verify editor history across drag, numeric edits, copy, mirror, and template application.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const sample = require('../../tests/fixtures/drawing-engine/v2-partial-divider.json');
const { deriveLayout } = require('../dist/drawing-viewer/drawing-engine/geometry/derive-layout.js');
const { findSection, sectionElementIds } = require('../dist/drawing-viewer/drawing-engine/model/section-tree.js');
const { readLayout } = require('../dist/drawing-viewer/drawing-engine/serialization/layout-codec.js');
const { reviewDrawingCopy, reviewDrawingMirror } = require('../dist/drawing-viewer/app/drawing-editor/drawing-transform.js');
const { BUILT_IN_DRAWING_TEMPLATES } = require('../dist/drawing-viewer/app/drawing-editor/drawing-template-catalog.js');
const { reviewDrawingTemplate } = require('../dist/drawing-viewer/app/drawing-editor/drawing-template-edit.js');
const {
  applyDrawingTemplate, applyDrawingTransform, changeDrawingDimension, changeDrawingDrag, changeDrawingHistory, createDrawingEditSession,
  displayedDrawing, drawingHistoryAvailability,
} = require('../dist/drawing-viewer/app/drawing-editor/drawing-edit-session.js');

const openSample = () => createDrawingEditSession(readLayout(JSON.stringify(sample.design)).design);
const dragTo = (session, dividerId, atTicks) => changeDrawingDrag(
  changeDrawingDrag(session, { kind: 'begin', dividerId }), { kind: 'preview', atTicks },
);
const editPosition = (session, id, text) => changeDrawingDimension(session, {
  target: { kind: 'divider', id }, field: 'position', text,
});

function linkedDesign() {
  const leaf = id => ({ id, kind: 'leaf', assembly: null });
  const split = (id, axis, dividerId, offsetTicks, ...children) => ({
    id, kind: 'split', axis, dividers: [{ id: dividerId, offsetTicks }], children,
  });
  return {
    schemaVersion: 2, kind: 'window', unit: 'mm',
    extent: { widthTicks: 180_000_000, heightTicks: 140_000_000 },
    root: split('frame', 'y', 'rows', 70_000_000,
      split('top', 'x', 'top-cut', 80_000_000, leaf('a'), leaf('b')),
      split('bottom', 'x', 'bottom-offset', 20_000_000, leaf('c'),
        split('nested', 'x', 'nested-cut', 60_000_000, leaf('d'), leaf('e')))),
    alignmentGroups: [{ id: 'linked', axis: 'x', source: 'manual', dividerIds: ['top-cut', 'nested-cut'] }],
  };
}

function assertLinkedPosition(session, atTicks) {
  const cuts = deriveLayout(displayedDrawing(session)).dividers;
  for (const id of ['top-cut', 'nested-cut']) {
    assert.equal(cuts.find(cut => cut.id === id).coordinateTicks, atTicks, id);
  }
}

test('undo and redo restore each exact snapshot of a nested linked drag followed by a numeric edit', () => {
  const initial = createDrawingEditSession(linkedDesign());
  assert.deepEqual(drawingHistoryAvailability(initial), { undo: false, redo: false });
  assert.equal(changeDrawingHistory(initial, 'undo'), initial);
  assert.equal(changeDrawingHistory(initial, 'redo'), initial);

  let drag = dragTo(initial, 'nested-cut', 90_000_000);
  drag = changeDrawingDrag(drag, { kind: 'preview', atTicks: 95_000_000 });
  const dragged = changeDrawingDrag(drag, { kind: 'finish' });
  assert.equal(dragged.history.snapshots.length, 2);
  assertLinkedPosition(dragged, 95_000_000);

  const edited = editPosition(dragged, 'top-cut', '92.000001');
  assert.equal(edited.dimensionFeedback.kind, 'applied');
  assertLinkedPosition(edited, 92_000_001);
  assert.deepEqual(drawingHistoryAvailability(edited), { undo: true, redo: false });

  const firstUndo = changeDrawingHistory(edited, 'undo');
  assert.equal(firstUndo.history.snapshots, edited.history.snapshots);
  assert.equal(displayedDrawing(firstUndo), displayedDrawing(dragged));
  assert.equal(firstUndo.dimensionFeedback, undefined);
  assert.match(firstUndo.message.text, /التراجع/);
  assert.deepEqual(drawingHistoryAvailability(firstUndo), { undo: true, redo: true });

  const secondUndo = changeDrawingHistory(firstUndo, 'undo');
  assert.equal(displayedDrawing(secondUndo), displayedDrawing(initial));
  assertLinkedPosition(secondUndo, 80_000_000);
  assert.deepEqual(drawingHistoryAvailability(secondUndo), { undo: false, redo: true });
  assert.equal(changeDrawingHistory(secondUndo, 'undo'), secondUndo);

  const firstRedo = changeDrawingHistory(secondUndo, 'redo');
  assert.equal(displayedDrawing(firstRedo), displayedDrawing(dragged));
  const secondRedo = changeDrawingHistory(firstRedo, 'redo');
  assert.equal(displayedDrawing(secondRedo), displayedDrawing(edited));
  assertLinkedPosition(secondRedo, 92_000_001);
  assert.match(secondRedo.message.text, /إعادة/);
  assert.equal(changeDrawingHistory(secondRedo, 'redo'), secondRedo);
});

test('an active drag suspends both history actions and a cancelled or rejected drag preserves the redo branch', () => {
  const initial = openSample();
  const edited = editPosition(editPosition(initial, 'h1', '45'), 'h1', '49');
  const branch = changeDrawingHistory(edited, 'undo');
  const preview = dragTo(branch, 'h1', 52_000_000);
  assert.notEqual(displayedDrawing(preview), displayedDrawing(branch));
  assert.deepEqual(drawingHistoryAvailability(preview), { undo: false, redo: false });
  assert.equal(changeDrawingHistory(preview, 'undo'), preview);
  assert.equal(changeDrawingHistory(preview, 'redo'), preview);

  const cancelled = changeDrawingDrag(preview, { kind: 'cancel' });
  assert.equal(cancelled.history, branch.history);
  assert.deepEqual(drawingHistoryAvailability(cancelled), { undo: true, redo: true });
  const invalid = changeDrawingDrag(preview, { kind: 'preview', atTicks: 145_000_000 });
  const rejected = changeDrawingDrag(invalid, { kind: 'finish' });
  assert.equal(rejected.message.kind, 'error');
  assert.equal(rejected.history, branch.history);
  assert.equal(displayedDrawing(changeDrawingHistory(rejected, 'redo')), displayedDrawing(edited));
  assert.equal(displayedDrawing(changeDrawingHistory(cancelled, 'undo')), displayedDrawing(initial));
});

test('only an accepted new edit after undo discards the old redo branch', () => {
  const initial = openSample();
  const edited = editPosition(initial, 'h1', '45');
  const undone = changeDrawingHistory(edited, 'undo');
  const noChange = editPosition(undone, 'h1', '40.000000');
  assert.equal(noChange.dimensionFeedback.kind, 'unchanged');
  assert.equal(noChange.history, undone.history);
  const rejected = editPosition(noChange, 'v1', '80');
  assert.equal(rejected.dimensionFeedback.kind, 'rejected');
  assert.equal(rejected.history, undone.history);
  const redone = changeDrawingHistory(rejected, 'redo');
  assert.equal(displayedDrawing(redone), displayedDrawing(edited));
  assert.equal(redone.dimensionFeedback, undefined);

  const alternate = editPosition(rejected, 'h1', '50');
  assert.equal(alternate.dimensionFeedback.kind, 'applied');
  assert.equal(alternate.history.snapshots.length, 2);
  assert.deepEqual(drawingHistoryAvailability(alternate), { undo: true, redo: false });
  assert.equal(changeDrawingHistory(alternate, 'redo'), alternate);
  assert.equal(displayedDrawing(changeDrawingHistory(alternate, 'undo')), displayedDrawing(initial));
});

test('copy previews external links and replacement before the session records one reversible change', () => {
  const design = linkedDesign();
  const target = findSection(design.root, 'c').section;
  target.assembly = { kind: 'fixed', id: 'section-copy-1', panel: { kind: 'fixed', id: 'existing-glass' } };
  const initial = createDrawingEditSession(design);
  const source = design.root.children[0];
  const candidate = reviewDrawingCopy(design, 'top', 'c');
  assert.equal(candidate.kind, 'ready');
  assert.deepEqual(candidate.impact, { replacedAssembly: 'لوح ثابت', detachedGroupIds: ['linked'] });
  assert.equal(candidate.commit.base, design);
  assert.equal(displayedDrawing(initial), design);
  assert.equal(initial.history.snapshots.length, 1);
  assert.equal(candidate.commit.design.root.children[0], source);
  assert.deepEqual(candidate.commit.design.alignmentGroups, design.alignmentGroups);
  const copied = findSection(candidate.commit.design.root, candidate.commit.copiedSectionId).section;
  assert.equal(copied.kind, 'split');
  const used = new Set(sectionElementIds(design.root));
  assert.ok(sectionElementIds(copied).every(id => !used.has(id)));
  const applied = applyDrawingTransform(initial, candidate.commit);
  assert.equal(applied.history.snapshots.length, 2);
  const previous = changeDrawingHistory(applied, 'undo');
  assert.equal(displayedDrawing(previous), design);
  assert.equal(displayedDrawing(changeDrawingHistory(previous, 'redo')), candidate.commit.design);
});

test('copy rejects incompatible destinations and an old copy preview cannot replace an updated snapshot', () => {
  const design = linkedDesign();
  const source = design.root.children[0];
  assert.equal(reviewDrawingCopy(design, 'top', 'top').kind, 'rejected');
  assert.equal(reviewDrawingCopy(design, 'c', 'top').kind, 'rejected');
  const blocked = { ...design, root: { ...design.root, children: [{ ...source, fixedSpan: { x: 180_000_000 } }, design.root.children[1]] } };
  assert.match(reviewDrawingCopy(blocked, 'top', 'c').message, /تتعارض مع قيود/);
  const initial = createDrawingEditSession(design);
  const candidate = reviewDrawingCopy(design, 'c', 'd');
  assert.equal(candidate.kind, 'ready');
  assert.equal(candidate.impact, undefined);
  const activeDrag = changeDrawingDrag(initial, { kind: 'begin', dividerId: 'top-cut' });
  assert.equal(applyDrawingTransform(activeDrag, candidate.commit), activeDrag);
  const mirrored = applyDrawingTransform(initial, reviewDrawingMirror(design, 'x').commit);
  const stale = applyDrawingTransform(mirrored, candidate.commit);
  assert.equal(stale.history, mirrored.history);
  assert.match(stale.message.text, /اتغيّر المخطّط/);
});

test('mirror previews both physical axes, reverses hinges and preserves the original snapshot', () => {
  const initial = openSample();
  const design = displayedDrawing(initial);
  const before = deriveLayout(design).dividers;
  for (const axis of ['x', 'y']) {
    const reviewed = reviewDrawingMirror(design, axis);
    assert.equal(reviewed.kind, 'ready');
    const plan = reviewed.commit;
    const mirrored = deriveLayout(plan.design).dividers;
    for (const cut of before.filter(cut => cut.axis === axis)) {
      const reflected = mirrored.find(item => item.id === cut.id);
      const dimension = axis === 'x' ? design.extent.widthTicks : design.extent.heightTicks;
      assert.equal(reflected.coordinateTicks, dimension - cut.coordinateTicks);
    }
    const twice = reviewDrawingMirror(plan.design, axis);
    assert.deepEqual(twice.commit.design, design);
    const applied = applyDrawingTransform(initial, plan);
    assert.equal(applied.history.snapshots.length, 2);
    assert.equal(displayedDrawing(changeDrawingHistory(applied, 'undo')), design);
    assert.equal(displayedDrawing(initial), design);
  }
  const original = findSection(design.root, 'left').section.assembly.panels[0].panel;
  const after = reviewDrawingMirror(design, 'x').commit.design;
  const reflected = findSection(after.root, 'left').section.assembly.panels[0].panel;
  assert.equal(reflected.hingeEdge, 'right');
  assert.equal(reflected.swing, original.swing);
  assert.equal(reviewDrawingMirror({ ...design, root: { kind: 'leaf', id: 'frame', assembly: null }, alignmentGroups: [] }, 'x').kind, 'unchanged');
});

test('starter templates are valid V2 designs and each application gets independent panel and track IDs', () => {
  const current = displayedDrawing(openSample());
  assert.equal(new Set(BUILT_IN_DRAWING_TEMPLATES.map(item => item.templateId)).size, 4);
  for (const template of BUILT_IN_DRAWING_TEMPLATES) {
    assert.equal(template.templateRevision, 1);
    const original = structuredClone(template.design);
    const first = reviewDrawingTemplate(current, template);
    assert.equal(first.kind, 'ready');
    assert.equal(first.needsConfirmation, true);
    assert.deepEqual(first.commit.design.extent, original.extent);
    assert.notEqual(first.commit.design.extent, template.design.extent);
    assert.equal(first.commit.design.kind, original.kind);
    const used = new Set([...sectionElementIds(current.root), ...sectionElementIds(original.root)]);
    const firstIds = sectionElementIds(first.commit.design.root);
    assert.ok(firstIds.every(id => !used.has(id)));
    const second = reviewDrawingTemplate(first.commit.design, template);
    assert.equal(second.kind, 'ready');
    const secondIds = sectionElementIds(second.commit.design.root);
    assert.ok(secondIds.every(id => !firstIds.includes(id) && !used.has(id)));
    assert.deepEqual(template.design, original);

    const assembly = second.commit.design.root.assembly;
    assert.equal(assembly.kind, original.root.assembly.kind);
    if (assembly.kind === 'sliding') {
      assert.deepEqual(assembly.panels.map(item => item.panel.trackId), assembly.tracks.map(track => track.id));
      assert.deepEqual(assembly.panels.map(item => item.panel.direction), ['positive', 'negative']);
    }
  }
});

test('a cloned template remaps linked dividers and preserves their exact geometry and locks', () => {
  const current = displayedDrawing(openSample());
  const source = linkedDesign();
  source.root.children[0].fixedSpan = { y: 70_000_000 };
  const original = structuredClone(source);
  const template = { ...BUILT_IN_DRAWING_TEMPLATES[0], design: source };
  const review = reviewDrawingTemplate(current, template);
  assert.equal(review.kind, 'ready');
  const result = review.commit.design;
  const group = result.alignmentGroups[0];
  assert.notEqual(group.id, source.alignmentGroups[0].id);
  assert.deepEqual(group.dividerIds, [result.root.children[0].dividers[0].id, result.root.children[1].children[1].dividers[0].id]);
  assert.deepEqual(group.dividerIds.map(id => review.geometry.dividers.find(item => item.id === id).coordinateTicks), [80_000_000, 80_000_000]);
  assert.deepEqual(result.root.children[0].fixedSpan, source.root.children[0].fixedSpan);
  assert.notEqual(result.root.children[0].fixedSpan, source.root.children[0].fixedSpan);
  assert.deepEqual(source, original);
});

test('applying templates preserves undo, refuses stale plans, and confirms a change to a blank frame size', () => {
  const template = BUILT_IN_DRAWING_TEMPLATES.find(item => item.templateId === 'hinged-door');
  const empty = { ...template.design, root: { kind: 'leaf', id: 'empty', assembly: null } };
  assert.equal(reviewDrawingTemplate(empty, template).needsConfirmation, false);
  const resized = { ...empty, extent: { ...empty.extent, widthTicks: 91_000_000 } };
  assert.equal(reviewDrawingTemplate(resized, template).needsConfirmation, true);

  const initial = openSample();
  const design = displayedDrawing(initial);
  const prepared = reviewDrawingTemplate(design, template);
  assert.equal(prepared.kind, 'ready');
  assert.equal(displayedDrawing(initial), design);
  const active = changeDrawingDrag(initial, { kind: 'begin', dividerId: 'h1' });
  assert.equal(applyDrawingTemplate(active, prepared.commit), active);
  const applied = applyDrawingTemplate(initial, prepared.commit);
  assert.equal(applied.history.snapshots.length, 2);
  assert.equal(displayedDrawing(applied), prepared.commit.design);
  const undone = changeDrawingHistory(applied, 'undo');
  assert.equal(displayedDrawing(undone), design);
  assert.equal(displayedDrawing(changeDrawingHistory(undone, 'redo')), prepared.commit.design);
  const stale = applyDrawingTemplate(applied, prepared.commit);
  assert.equal(stale.history, applied.history);
  assert.match(stale.message.text, /اتغيّر المخطّط/);
});

test('templates with invalid geometry or reused IDs cannot be prepared', () => {
  const current = displayedDrawing(openSample());
  const template = BUILT_IN_DRAWING_TEMPLATES[0];
  const broken = { ...template, design: { ...template.design, extent: { widthTicks: 0, heightTicks: 0 } } };
  assert.equal(reviewDrawingTemplate(current, broken).kind, 'rejected');
  assert.equal(reviewDrawingTemplate(current, template, () => current.root.id).kind, 'rejected');
  assert.equal(reviewDrawingTemplate(current, template, () => 'repeated-id').kind, 'rejected');
});

test('Equal distribution uses the selected split and rejects missing dividers', () => {
  const { equalizeDivision } = require('../dist/drawing-viewer/app/drawing-editor/drawing-transform.js');
  const base = displayedDrawing(openSample());
  assert.equal(equalizeDivision(base, 'v1'), undefined); // Fixed width.
  const result = equalizeDivision(base, 'h1');
  assert.equal(result.root.children[1].dividers[0].offsetTicks, base.extent.heightTicks / 2);
  assert.equal(base.root.children[1].dividers[0].offsetTicks, 40000000);
  assert.equal(equalizeDivision(base, 'missing'), undefined);
});
