// الهدف: فحص معاينة التقسيم والاحتفاظ بالتجميعة أو إزالتها وتسجيل العملية في التاريخ.
// Purpose: Verify split previews, assembly retention or removal, and committed history.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const reference = require('../../tests/fixtures/drawing-engine/v2-partial-divider.json');
const { validateDesign } = require('../dist/drawing-viewer/drawing-engine/constraints/validate-design.js');
const { findSection } = require('../dist/drawing-viewer/drawing-engine/model/section-tree.js');
const { splitSection } = require('../dist/drawing-viewer/drawing-engine/operations/split-section.js');
const { parseDrawingSplitCount, planDrawingSplit } = require('../dist/drawing-viewer/app/drawing-editor/drawing-split.js');
const {
  applyDrawingSplit, changeDrawingDimension, changeDrawingDrag, changeDrawingHistory,
  createDrawingEditSession, displayedDrawing,
} = require('../dist/drawing-viewer/app/drawing-editor/drawing-edit-session.js');

test('the empty frame preview uses exact equal-split bounds, fresh IDs and a single history transition', () => {
  const design = {
    schemaVersion: 2, kind: 'door', unit: 'mm',
    extent: { widthTicks: 90_010_000, heightTicks: 210_000_000 },
    root: { kind: 'leaf', id: 'split-1', assembly: null }, alignmentGroups: [],
  };
  const session = createDrawingEditSession(design);
  assert.equal(parseDrawingSplitCount(' ٣ '), 3);
  assert.equal(parseDrawingSplitCount('۳'), 3);
  const preview = planDrawingSplit(design, design.root.id, 'x', 3);
  assert.equal(preview.kind, 'ready');
  assert.equal(displayedDrawing(session), design);
  assert.equal(session.history.snapshots.length, 1);
  assert.deepEqual(preview.panes.map(pane => pane.bounds), [
    { leftTicks: 0, topTicks: 0, widthTicks: 30_003_334, heightTicks: 210_000_000 },
    { leftTicks: 30_003_334, topTicks: 0, widthTicks: 30_003_333, heightTicks: 210_000_000 },
    { leftTicks: 60_006_667, topTicks: 0, widthTicks: 30_003_333, heightTicks: 210_000_000 },
  ]);
  assert.ok(preview.panes.every(pane => pane.id !== design.root.id));
  assert.deepEqual(validateDesign(preview.design).dividers.map(divider => divider.coordinateTicks), [30_003_334, 60_006_667]);

  const applied = applyDrawingSplit(session, preview);
  assert.equal(applied.history.snapshots.length, 2);
  assert.equal(displayedDrawing(applied), preview.design);
  assert.equal(displayedDrawing(changeDrawingHistory(applied, 'undo')), design);
  const redone = changeDrawingHistory(changeDrawingHistory(applied, 'undo'), 'redo');
  assert.equal(displayedDrawing(redone), preview.design);
});

test('configured leaf requires a decision and keeps the original sash in the chosen new section', () => {
  const design = structuredClone(reference.design);
  const original = findSection(design.root, 'left').section;
  // Existing element IDs may use the same namespace as new IDs.
  original.assembly.panels[0].panel.id = 'split-1';
  assert.equal(planDrawingSplit(design, 'left', 'y', 2).kind, 'chooseAssembly');
  assert.equal(planDrawingSplit(design, 'left', 'y', 2, 8).kind, 'chooseAssembly');
  const retained = planDrawingSplit(design, 'left', 'y', 2, 1);
  assert.equal(retained.kind, 'ready');
  assert.deepEqual(retained.panes.map(pane => pane.bounds.topTicks), [0, 70_000_000]);
  const split = findSection(retained.design.root, 'left').section;
  assert.deepEqual(split.fixedSpan, { x: 70_000_000 });
  assert.equal(retained.keepAssemblyIn, split.children[1].id);
  assert.equal(split.children[0].assembly, null);
  assert.equal(split.children[1].assembly.id, original.assembly.id);
  assert.equal(split.children[1].assembly.panels[0].panel.id, 'split-1');
  assert.notEqual(split.children[0].id, 'split-1');
  assert.equal(split.children[1].assembly.panels[0].endTicks, 70_000_000);
  assert.equal(original.assembly.panels[0].endTicks, 140_000_000);
});

test('an exact partial cut keeps its physical position, leaves other cells intact, and can be moved after one undoable insertion', () => {
  const design = structuredClone(reference.design);
  findSection(design.root, 'right-top').section.assembly = null;
  findSection(design.root, 'right-bottom').section.assembly = null;
  const initial = createDrawingEditSession(design);
  for (const [sectionId, axis, offsetTicks, coordinateTicks] of [
    ['right-top', 'x', 20_000_001, 90_000_001],
    ['right-bottom', 'y', 16_000_001, 56_000_001],
  ]) {
    const preview = planDrawingSplit(design, sectionId, axis, { offsetTicks });
    assert.equal(preview.kind, 'ready');
    assert.equal(preview.dividerIds.length, 1);
    assert.equal(preview.design.alignmentGroups, design.alignmentGroups);
    assert.equal(findSection(preview.design.root, 'left').section, findSection(design.root, 'left').section);
    const dividerId = preview.dividerIds[0];
    const readCut = value => validateDesign(value).dividers.find(item => item.id === dividerId);
    assert.equal(readCut(preview.design).coordinateTicks, coordinateTicks);
    const applied = applyDrawingSplit(initial, preview);
    assert.equal(applied.history.snapshots.length, 2);
    const next = changeDrawingDimension(applied, {
      target: { kind: 'divider', id: dividerId }, field: 'position', text: axis === 'x' ? '95.125001' : '60.125001',
    });
    assert.equal(readCut(displayedDrawing(next)).coordinateTicks, axis === 'x' ? 95_125_001 : 60_125_001);
    const undone = changeDrawingHistory(applied, 'undo');
    assert.equal(displayedDrawing(undone), design);
    assert.equal(displayedDrawing(changeDrawingHistory(undone, 'redo')), preview.design);
  }
});

test('an exact partial cut rejects the boundaries before asking about an assembly and binds confirmation to the position', () => {
  const design = structuredClone(reference.design);
  for (const offsetTicks of [-1, 0, 0.5, 140_000_000, 140_000_001]) {
    assert.match(planDrawingSplit(design, 'left', 'y', { offsetTicks }).message, /حافتَي الخانة/);
  }
  const offsetTicks = 35_000_001;
  assert.equal(planDrawingSplit(design, 'left', 'y', { offsetTicks }).kind, 'chooseAssembly');
  const keep = planDrawingSplit(design, 'left', 'y', { offsetTicks }, 1);
  assert.equal(keep.kind, 'ready');
  assert.equal(keep.panes[1].bounds.topTicks, offsetTicks);
  const children = findSection(keep.design.root, 'left').section.children;
  assert.equal(children[0].assembly, null);
  assert.equal(children[1].assembly.id, findSection(design.root, 'left').section.assembly.id);
  const command = {
    sectionId: 'left', axis: 'y', count: 2, offsetTicks, dividerIds: ['exact-cut'],
    childIds: ['exact-first', 'exact-second'], keepAssemblyIn: 'exact-second',
  };
  const pending = splitSection(design, command);
  assert.equal(pending.kind, 'confirmationRequired');
  assert.equal(splitSection(design, { ...command, offsetTicks: offsetTicks + 1, planId: pending.planId }).error.code, 'STALE_CONFIRMATION');
  assert.equal(splitSection(design, {
    ...command, count: 3, dividerIds: ['exact-cut', 'another-cut'], childIds: [...command.childIds, 'third'],
  }).error.code, 'INVALID_DIVIDER');
});

test('cancel leaves the source untouched and undo restores a removed assembly with its original IDs', () => {
  const design = structuredClone(reference.design);
  const session = createDrawingEditSession(design);
  const withoutGlass = planDrawingSplit(design, 'right-top', 'x', 3, 'remove');
  assert.equal(withoutGlass.kind, 'ready');
  assert.equal(withoutGlass.keepAssemblyIn, null);
  assert.equal(findSection(displayedDrawing(session).root, 'right-top').section.assembly.id, 'fixed1');
  const applied = applyDrawingSplit(session, withoutGlass);
  assert.equal(applied.history.snapshots.length, 2);
  const split = findSection(displayedDrawing(applied).root, 'right-top').section;
  assert.ok(split.children.every(child => child.assembly === null));
  assert.deepEqual(validateDesign(displayedDrawing(applied)).dividers.filter(cut => cut.sectionId === 'right-top')
    .map(cut => [cut.startTicks, cut.endTicks]), [[0, 40_000_000], [0, 40_000_000]]);
  const restored = displayedDrawing(changeDrawingHistory(applied, 'undo'));
  assert.equal(restored, design);
  assert.equal(findSection(restored.root, 'right-top').section.assembly.panel.id, 'glass1');
});

test('outdated plans, active drags and invalid split input cannot replace the current design', () => {
  const design = structuredClone(reference.design);
  const session = createDrawingEditSession(design);
  const preview = planDrawingSplit(design, 'right-top', 'x', 3, 'remove');
  assert.equal(preview.kind, 'ready');
  const drag = changeDrawingDrag(session, { kind: 'begin', dividerId: 'h1' });
  assert.equal(applyDrawingSplit(drag, preview), drag);
  const resized = changeDrawingDimension(session, {
    target: { kind: 'divider', id: 'h1' }, field: 'position', text: '50',
  });
  const stale = applyDrawingSplit(resized, preview);
  assert.equal(stale.history, resized.history);
  assert.match(stale.message.text, /اتغيّر المخطّط/);
  assert.match(planDrawingSplit(design, 'right', 'x', 2).message, /اختار خانة/);
  for (const invalid of ['0', '1', '2.5', 'two', '']) {
    assert.match(planDrawingSplit(design, 'right-top', 'x', parseDrawingSplitCount(invalid)).message, /عدداً صحيحاً/);
  }
  assert.match(planDrawingSplit(design, 'right-top', 'x', 256).message, /الحد المسموح/);
});

test('a collapsed sash yields a usable message and explicit removal still allows the split', () => {
  const design = {
    schemaVersion: 2, kind: 'window', unit: 'mm',
    extent: { widthTicks: 10_000, heightTicks: 20_000 },
    root: { kind: 'leaf', id: 'tight', assembly: { id: 'frame-sash', kind: 'swing', axis: 'x', panels: [
      { startTicks: 0, endTicks: 1, panel: { kind: 'fixed', id: 'glass' } },
      { startTicks: 1, endTicks: 10_000, panel: { kind: 'hinged', id: 'sash', hingeEdge: 'right', swing: 'inward' } },
    ] } },
    alignmentGroups: [],
  };
  validateDesign(design);
  const blocked = planDrawingSplit(design, 'tight', 'x', 4, 0);
  assert.equal(blocked.kind, 'rejected');
  assert.match(blocked.message, /التجميعة ما بتناسب/);
  assert.equal(planDrawingSplit(design, 'tight', 'x', 4, 'remove').kind, 'ready');
});
