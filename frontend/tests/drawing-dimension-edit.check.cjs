// الهدف: فحص دقة إدخال القياسات وأوامر M2 وسجل التغييرات والقيود.
// Purpose: Verify exact numeric input, M2 dimension commands, edit history, and constraints.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const sample = require('../../tests/fixtures/drawing-engine/v2-partial-divider.json');
const { deriveLayout } = require('../dist/drawing-viewer/drawing-engine/geometry/derive-layout.js');
const { DesignError } = require('../dist/drawing-viewer/drawing-engine/model/design-error.js');
const { findSection } = require('../dist/drawing-viewer/drawing-engine/model/section-tree.js');
const { findSectionResizeParent } = require('../dist/drawing-viewer/drawing-engine/operations/resize-section.js');
const { drawingConstraintFeedback } = require('../dist/drawing-viewer/app/drawing-editor/drawing-constraint-feedback.js');
const { readLayout } = require('../dist/drawing-viewer/drawing-engine/serialization/layout-codec.js');
const { centimetres, isUnchangedDrawingMeasurement, parseDrawingMeasurement } = require('../dist/drawing-viewer/app/drawing-editor/drawing-measure-input.js');
const { applyDrawingDimension } = require('../dist/drawing-viewer/app/drawing-editor/drawing-dimension-edit.js');
const {
  changeDrawingDimension, changeDrawingDimensions, changeDrawingDrag, changeDrawingHistory,
  createDrawingEditSession, displayedDrawing,
} = require('../dist/drawing-viewer/app/drawing-editor/drawing-edit-session.js');

const edit = (kind, id, field, text) => ({ target: { kind, id }, field, text });
const reference = () => readLayout(JSON.stringify(sample.design)).design;
const cut = (design, id) => deriveLayout(design).dividers.find(item => item.id === id).coordinateTicks;

test('measurement input converts Arabic, Latin and Eastern Arabic digits into equal integer ticks', () => {
  for (const value of ['63.450001', ' ٦٣٫٤٥٠٠٠١ ', '۶۳٫۴۵۰۰۰۱', '00063.450001']) {
    assert.deepEqual(parseDrawingMeasurement(value), { kind: 'parsed', ticks: 63_450_001 });
  }
  assert.deepEqual(parseDrawingMeasurement('.000001'), { kind: 'parsed', ticks: 1 });
  assert.deepEqual(parseDrawingMeasurement('١٠٠٠٠'), { kind: 'parsed', ticks: 10_000_000_000 });
});

test('measurement input rejects blank, extra precision, ambiguous notation and out-of-range values', () => {
  for (const [text, reason] of [
    ['', 'empty'], ['١٫٢٣٤٥٦٧٨', 'precision'], ['٦٣,٤٥', 'format'], ['١٬٠٠٠', 'format'],
    ['1e2', 'format'], ['1.2 سم', 'format'], ['0', 'range'], ['-2.25', 'range'],
    ['١٠٠٠٠٫٠٠٠٠٠١', 'range'], ['9999999999999999999999999999999', 'range'],
  ]) {
    assert.deepEqual(parseDrawingMeasurement(text), { kind: 'invalid', reason }, text);
  }
});

test('numeric edits resize the chosen section axis and frame axis without rounding or changing the other frame axis', () => {
  const original = reference();
  const before = structuredClone(original);
  const resize = applyDrawingDimension(original, edit('section', 'right-top', 'height', '٥٥٫١٢٣٤٥٦'));
  assert.equal(resize.kind, 'applied');
  assert.equal(cut(resize.design, 'h1'), 55_123_456);
  const bounds = deriveLayout(resize.design).sections.find(item => item.id === 'right-top').bounds;
  assert.deepEqual([bounds.widthTicks, bounds.heightTicks], [110_000_000, 55_123_456]);
  assert.deepEqual(original, before);

  const outer = {
    schemaVersion: 2, unit: 'mm', kind: 'door', extent: { widthTicks: 90_000_000, heightTicks: 210_000_000 },
    root: { id: 'door', kind: 'leaf', assembly: null }, alignmentGroups: [],
  };
  const changed = applyDrawingDimension(outer, edit('frame', 'door', 'width', '95.250000'));
  assert.equal(changed.kind, 'applied');
  assert.deepEqual(changed.design.extent, { widthTicks: 95_250_000, heightTicks: 210_000_000 });
  for (const text of ['٩٥٫٢٥١', '90.001']) {
    const rejected = applyDrawingDimension(outer, edit('frame', 'door', 'width', text));
    assert.equal(rejected.kind, 'rejected');
    assert.match(rejected.message, /مئة السنتيمتر/);
  }
  assert.equal(applyDrawingDimension(outer, edit('section', 'door', 'width', '95')).kind, 'rejected');
});

test('numeric movement keeps linked dividers together at the exact coordinate and never uses snapping', () => {
  const leaf = id => ({ id, kind: 'leaf', assembly: null });
  const row = id => ({
    id, kind: 'split', axis: 'x', dividers: [{ id: id + '-cut', offsetTicks: 70_000_000 }],
    children: [leaf(id + '-left'), leaf(id + '-right')],
  });
  const design = {
    schemaVersion: 2, unit: 'mm', kind: 'window', extent: { widthTicks: 180_000_000, heightTicks: 140_000_000 },
    root: { id: 'frame', kind: 'split', axis: 'y', dividers: [{ id: 'rows', offsetTicks: 70_000_000 }],
      children: [row('top'), row('bottom')] },
    alignmentGroups: [{ id: 'group', axis: 'x', source: 'manual', dividerIds: ['top-cut', 'bottom-cut'] }],
  };
  const result = applyDrawingDimension(design, edit('divider', 'top-cut', 'position', '٨٥٫١٢٣٤٥٦'));
  assert.equal(result.kind, 'applied');
  assert.deepEqual([cut(result.design, 'top-cut'), cut(result.design, 'bottom-cut')], [85_123_456, 85_123_456]);
  assert.equal(result.design.alignmentGroups, design.alignmentGroups);

  const exact = applyDrawingDimension(reference(), edit('divider', 'h1', 'position', '٦٣٫٤٥٠٠٠١'));
  assert.equal(exact.kind, 'applied');
  assert.equal(cut(exact.design, 'h1'), 63_450_001);
});

test('only accepted changed dimensions consume history and an active drag owns its preview', () => {
  const design = reference();
  const start = createDrawingEditSession(design);
  const same = changeDrawingDimension(start, edit('divider', 'h1', 'position', '٤٠٫٠٠٠٠٠٠'));
  assert.equal(same.history, start.history);
  assert.equal(same.dimensionFeedback.kind, 'unchanged');

  const misplaced = changeDrawingDimension(start, edit('divider', 'v1', 'position', '80'));
  assert.equal(misplaced.history, start.history);
  assert.match(misplaced.dimensionFeedback.text, /مثبّت/);

  const locked = changeDrawingDimension(start, edit('section', 'left', 'width', '71'));
  assert.equal(locked.history, start.history);
  assert.equal(locked.dimensionFeedback.kind, 'rejected');
  assert.match(locked.dimensionFeedback.text, /مثبّت/);
  assert.equal(displayedDrawing(locked), design);

  const changed = changeDrawingDimension(start, edit('divider', 'h1', 'position', '41.000001'));
  assert.equal(changed.history.snapshots.length, 2);
  assert.equal(changed.history.snapshots[0], design);
  assert.equal(changed.dimensionFeedback.kind, 'applied');
  assert.equal(cut(displayedDrawing(changed), 'h1'), 41_000_001);

  const active = changeDrawingDrag(changed, { kind: 'begin', dividerId: 'h1' });
  assert.equal(changeDrawingDimension(active, edit('frame', 'frame', 'width', '200')), active);
  assert.equal(active.dimensionFeedback, undefined);
});

test('completing the measurement dialog reports the same constrained divider error as applying its field', () => {
  const design = reference();
  const initial = createDrawingEditSession(design);
  const position = edit('divider', 'v1', 'position', '80');
  const submitted = changeDrawingDimensions(initial, [position]);
  assert.deepEqual(submitted.dimensionFeedback, changeDrawingDimension(initial, position).dimensionFeedback);
  assert.equal(submitted.dimensionFeedback.kind, 'rejected');
  assert.match(submitted.dimensionFeedback.text, /مثبّت/);
  assert.equal(submitted.history, initial.history);
  assert.equal(displayedDrawing(submitted), design);
  assert.equal(changeDrawingDimensions(submitted, []), submitted);
});

test('completing two measurements commits them together or retains the original snapshot on rejection', () => {
  const design = reference();
  const initial = createDrawingEditSession(design);
  const width = edit('frame', 'frame', 'width', '190');
  const invalidHeight = edit('frame', 'frame', 'height', '151.000001');
  const rejected = changeDrawingDimensions(initial, [width, invalidHeight]);
  assert.equal(rejected.history, initial.history);
  assert.equal(displayedDrawing(rejected), design);
  assert.equal(rejected.dimensionFeedback.edit, invalidHeight);
  assert.match(rejected.dimensionFeedback.text, /مئة السنتيمتر/);

  const height = edit('frame', 'frame', 'height', '151');
  const completed = changeDrawingDimensions(rejected, [width, height]);
  assert.equal(completed.history.snapshots.length, 2);
  assert.equal(completed.dimensionFeedback.kind, 'applied');
  assert.deepEqual(displayedDrawing(completed).extent, { widthTicks: 190_000_000, heightTicks: 151_000_000 });
  assert.equal(displayedDrawing(changeDrawingHistory(completed, 'undo')), design);
});

test('compact formatting uses two decimals, drops trailing zeros, and leaves exact precision accessible', () => {
  assert.equal(centimetres(70_000_000), '70');
  assert.equal(centimetres(63_400_000), '63.4');
  assert.equal(centimetres(63_450_001), '63.45');
  assert.equal(centimetres(63_455_000), '63.46');
  assert.equal(centimetres(63_450_001, true), '63.450001');
  assert.equal(centimetres(1), '<0.01');
  assert.equal(centimetres(1, true), '0.000001');
  assert.equal(centimetres(1_500_000_000), '1500');
});

test('equivalent compact submissions preserve the committed ticks and an exact-mode change can reduce precision by a tick', () => {
  const original = reference();
  const initial = createDrawingEditSession(original);
  const precise = changeDrawingDimension(initial, edit('divider', 'h1', 'position', '63.450001'));
  const current = cut(displayedDrawing(precise), 'h1');
  assert.equal(current, 63_450_001);
  for (const text of ['63.45', '63.4500', '٦٣٫٤٥']) {
    assert.equal(isUnchangedDrawingMeasurement(text, current), true);
  }
  assert.equal(isUnchangedDrawingMeasurement('<0.01', 1), true);
  assert.equal(isUnchangedDrawingMeasurement('63.45', current, true), false);
  assert.equal(isUnchangedDrawingMeasurement('63.450001', current, true), true);
  const changed = changeDrawingDimension(precise, edit('divider', 'h1', 'position', '63.45'));
  assert.equal(cut(displayedDrawing(changed), 'h1'), 63_450_000);
  assert.equal(changed.history.snapshots.length, 3);
});

test('section resize boundary detects frame-dependent axes independently and finds nested boundaries', () => {
  const design = reference();
  const left = findSection(design.root, 'left');
  const upperRight = findSection(design.root, 'right-top');
  assert.equal(findSectionResizeParent(design.root, left, 'x').split.id, 'frame');
  assert.equal(findSectionResizeParent(design.root, left, 'y'), undefined);
  assert.equal(findSectionResizeParent(design.root, upperRight, 'y').split.id, 'right');
  assert.equal(findSectionResizeParent(design.root, upperRight, 'x').split.id, 'frame');
  const root = findSection(design.root, design.root.id);
  assert.equal(findSectionResizeParent(design.root, root, 'x'), undefined);
  assert.equal(findSectionResizeParent(design.root, root, 'y'), undefined);
});

test('constraint feedback identifies reported fixed spans on the relevant axis without guessing', () => {
  const design = reference();
  const direct = applyDrawingDimension(design, edit('section', 'left', 'width', '71'));
  assert.equal(direct.kind, 'rejected');
  assert.match(direct.message, /عرض الخانة 1 مثبّت على 70 سم/);

  const constrained = drawingConstraintFeedback(
    new DesignError('CONSTRAINT_CONFLICT', 'v1', ['left', 'left', 'v1']), design, 'x', 'position',
  );
  assert.match(constrained, /من القيود عرض الخانة 1 مثبّت على 70 سم/);
  assert.match(constrained, /جرّب موضعاً آخر/);
  assert.equal((constrained.match(/الخانة 1/g) ?? []).length, 1);

  const wrongAxis = drawingConstraintFeedback(
    new DesignError('CONSTRAINT_CONFLICT', 'h1', ['left']), design, 'y', 'dimension',
  );
  const noEvidence = drawingConstraintFeedback(
    new DesignError('CONSTRAINT_CONFLICT', 'left', ['right-top', 'missing']), design, 'x', 'dimension',
  );
  for (const fallback of [wrongAxis, noEvidence]) {
    assert.match(fallback, /قيود المخطّط/);
    assert.doesNotMatch(fallback, /مثبّت|70|الخانة/);
  }
});
