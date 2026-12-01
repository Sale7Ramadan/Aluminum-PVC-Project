const assert = require('node:assert/strict');
const { test } = require('node:test');
const { copySection } = require('../dist/drawing-engine/operations/copy-section.js');
const { mirrorDesign } = require('../dist/drawing-engine/operations/mirror-design.js');
const { validateDesign } = require('../dist/drawing-engine/constraints/validate-design.js');
const { sectionElementIds } = require('../dist/drawing-engine/model/section-tree.js');
const { createHistory, currentDesign } = require('../dist/drawing-engine/history/design-history.js');
const { beginDividerDrag, previewDividerDrag, finishDividerDrag } = require('../dist/drawing-engine/history/divider-drag.js');

const leaf = (id, assembly = null) => ({ id, kind: 'leaf', assembly });
const split = (id, axis, cut, offsetTicks, children) =>
  ({ id, kind: 'split', axis, dividers: [{ id: cut, offsetTicks }], children });

function assemblyDesign() {
  const tracks = [{ id: 'front' }, { id: 'back' }];
  const sliding = { id: 'sliding', kind: 'sliding', axis: 'x', tracks, panels: [
    { startTicks: 0, endTicks: 3_000_000, panel: { id: 'mobile', kind: 'sliding', trackId: 'front', direction: 'positive' } },
    { startTicks: 2_500_000, endTicks: 5_000_000, panel: { id: 'fixed', kind: 'fixed', trackId: 'back' } },
  ] };
  const swing = { id: 'swing', kind: 'swing', axis: 'y', panels: [
    { startTicks: 0, endTicks: 3_000_000, panel: { id: 'hinged', kind: 'hinged', hingeEdge: 'left', swing: 'inward' } },
  ] };
  const first = split('first', 'x', 'a', 5_000_000, [leaf('sliding-leaf', sliding), leaf('swing-leaf', swing)]);
  const second = split('second', 'x', 'b', 5_000_000, [leaf('second-left'), leaf('second-right')]);
  const third = split('third', 'x', 'c', 7_000_000, [leaf('third-left'), leaf('third-right')]);
  const source = { id: 'source', kind: 'split', axis: 'y',
    dividers: [{ id: 'one', offsetTicks: 3_000_000 }, { id: 'two', offsetTicks: 4_000_000 }],
    children: [first, second, third] };
  const external = split('external', 'x', 'd', 7_000_000, [leaf('external-left'), leaf('external-right')]);
  return {
    schemaVersion: 2, kind: 'window', unit: 'mm', extent: { widthTicks: 10_000_000, heightTicks: 15_000_000 },
    root: { id: 'frame', axis: 'y', kind: 'split', dividers: [
      { id: 'source-end', offsetTicks: 6_000_000 }, { id: 'external-end', offsetTicks: 9_000_000 },
    ], children: [source, external, leaf('target')] },
    alignmentGroups: [
      { id: 'internal', axis: 'x', source: 'manual', dividerIds: ['a', 'b'] },
      { id: 'outside', axis: 'x', source: 'manual', dividerIds: ['c', 'd'] },
    ],
  };
}

test('O07 copies track references and internal alignment, with preview of a detached external group', () => {
  const design = assemblyDesign();
  const source = design.root.children[0];
  const newIds = [...sectionElementIds(source), 'internal'].map(id => 'copy-' + id);
  const command = { sourceId: 'source', targetId: 'target', newIds };
  const plan = copySection(design, command);
  assert.equal(plan.kind, 'confirmationRequired');
  assert.deepEqual(plan.detachedGroupIds, ['outside']);
  assert.equal(copySection({ ...design, kind: 'door' }, { ...command, planId: plan.planId }).error.code, 'STALE_CONFIRMATION');

  const result = copySection(design, { ...command, planId: plan.planId });
  assert.equal(result.kind, 'applied');
  assert.equal(result.design.root.children[0], source);
  const copied = result.design.root.children[2];
  const assembly = copied.children[0].children[0].assembly;
  assert.equal(copied.id, 'copy-source');
  assert.deepEqual(assembly.tracks.map(track => track.id), ['copy-front', 'copy-back']);
  assert.deepEqual(assembly.panels.map(item => item.panel.trackId), ['copy-front', 'copy-back']);
  assert.deepEqual(result.design.alignmentGroups.map(group => [group.id, group.dividerIds]), [
    ['internal', ['a', 'b']], ['outside', ['c', 'd']], ['copy-internal', ['copy-a', 'copy-b']],
  ]);
  const once = mirrorDesign(result.design, 'x');
  const twice = mirrorDesign(once.design, 'x');
  assert.deepEqual(twice.design, result.design);
});

test('mirror reflects sash directions and positions, while keeping track depth and hinge swing', () => {
  const design = assemblyDesign();
  const snapshot = JSON.stringify(design);
  const result = mirrorDesign(design, 'x');
  assert.equal(result.kind, 'applied');
  const [swung, slid] = result.design.root.children[0].children[0].children;
  assert.equal(swung.assembly.panels[0].panel.hingeEdge, 'right');
  assert.equal(swung.assembly.panels[0].panel.swing, 'inward');
  assert.deepEqual(slid.assembly.tracks.map(item => item.id), ['front', 'back']);
  const mobile = slid.assembly.panels.find(item => item.panel.id === 'mobile');
  assert.deepEqual([mobile.startTicks, mobile.endTicks, mobile.panel.direction], [2_000_000, 5_000_000, 'negative']);
  const original = validateDesign(design).dividers.find(item => item.id === 'c');
  const mirrored = validateDesign(result.design).dividers.find(item => item.id === 'c');
  assert.equal(original.coordinateTicks + mirrored.coordinateTicks, design.extent.widthTicks);
  const vertical = mirrorDesign(design, 'y');
  assert.deepEqual(mirrorDesign(vertical.design, 'y').design, design);
  assert.equal(JSON.stringify(design), snapshot);
});

test('copy refuses an incompatible fixed span or reused IDs and confirms configured replacement', () => {
  const design = assemblyDesign();
  const source = design.root.children[0];
  const command = { sourceId: 'source', targetId: 'target', newIds: [...sectionElementIds(source), 'internal'].map(id => 'new-' + id) };
  source.fixedSpan = { y: 6_000_000 };
  design.root.dividers[1].offsetTicks = 10_000_000;
  assert.equal(copySection(design, command).error.code, 'CONSTRAINT_CONFLICT');
  assert.equal(copySection(design, { ...command, newIds: ['target', ...command.newIds.slice(1)] }).error.code, 'DUPLICATE_ID');
  const targetId = 'external-left';
  const leafSource = source.children[0].children[0];
  design.root.children[1].children[0].assembly = { id: 'old', kind: 'fixed', panel: { id: 'old-pane', kind: 'fixed' } };
  const configured = { sourceId: leafSource.id, targetId, newIds: sectionElementIds(leafSource).map(id => 'new-' + id) };
  const plan = copySection(design, configured);
  assert.deepEqual(plan.affectedIds, ['external-left', 'old', 'old-pane']);
  const result = copySection(design, { ...configured, planId: plan.planId });
  assert.equal(result.kind, 'applied');
  assert.equal(result.design.root.children[1].children[0].assembly.panels.at(-1).endTicks, 7_000_000);
});

test('drag can use a temporary snap, atomically recording its final physical position', () => {
  const design = assemblyDesign();
  const history = createHistory(design);
  const drag = beginDividerDrag(history, 'source-end');
  const previewed = previewDividerDrag(drag, 7_100_000, {
    toleranceTicks: 200_000, targets: [{ id: 'guide', kind: 'guide', atTicks: 7_000_000 }],
  });
  assert.equal(previewed.last.target.id, 'guide');
  assert.equal(currentDesign(history), design);
  const next = finishDividerDrag(history, previewed, true);
  assert.equal(next.snapshots.length, 2);
  assert.equal(currentDesign(next).root.dividers[0].offsetTicks, 7_000_000);
  assert.deepEqual(currentDesign(next).alignmentGroups, design.alignmentGroups);
});
