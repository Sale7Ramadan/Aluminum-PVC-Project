// الهدف: التحقق من الرسم والتحديد مع الحفاظ على القياسات الأصلية والهندسة الاسمية.
// Purpose: Verify drawing projection and selection without changing nominal geometry.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const sample = require('../../tests/fixtures/drawing-engine/v2-partial-divider.json');
const { deriveOpeningLayout } = require('../dist/drawing-viewer/drawing-engine/geometry/derive-opening-layout.js');
const { readLayout } = require('../dist/drawing-viewer/drawing-engine/serialization/layout-codec.js');
const { createDrawingTargets, findDrawingTarget, resolveDrawingHit } = require('../dist/drawing-viewer/app/drawing-editor/drawing-selection.js');
const {
  createDrawingSvgView, drawingDividerPositionButton, drawingMeasurementButtons, fitsDrawingLabel,
} = require('../dist/drawing-viewer/app/drawing-editor/drawing-svg-view-model.js');
const { INITIAL_VIEWPORT, reframeViewport, viewportBox } = require('../dist/drawing-viewer/app/drawing-editor/drawing-viewport.js');
const {
  changeDrawingDimension, createDrawingEditSession, displayedDrawing,
} = require('../dist/drawing-viewer/app/drawing-editor/drawing-edit-session.js');

const input = () => readLayout(JSON.stringify(sample.design)).geometry;
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} is not close to ${expected}`);

test('full and partial cuts retain their physical direction and endpoints', () => {
  const geometry = input();
  const original = structuredClone(geometry);
  const { frame, dividers, sections } = createDrawingSvgView(geometry);
  const [full, partial] = dividers;

  near(frame.width / frame.height, 180 / 140);
  near(full.x1, frame.x + frame.width * 70 / 180);
  near(full.x2, full.x1);
  near(full.y1, frame.y);
  near(full.y2, frame.bottom);
  near(partial.x1, full.x1);
  near(partial.x2, frame.right);
  near(partial.y1, frame.y + frame.height * 40 / 140);
  near(partial.y2, partial.y1);
  assert.ok(sections.find(item => item.id === 'left').centerX < full.x1);
  assert.ok(sections.find(item => item.id === 'right-top').centerY < partial.y1);
  assert.deepEqual(geometry, original);
});

test('compact measurement labels use Latin digits with a readable lower bound for tiny sections', () => {
  const geometry = input();
  const { widthDimension, heightDimension, sections } = createDrawingSvgView(geometry);
  assert.equal(widthDimension.text, '180');
  assert.equal(heightDimension.text, '140');
  assert.deepEqual(sections.map(({ widthCm, heightCm }) => [widthCm, heightCm]), [
    ['70', '140'], ['110', '40'], ['110', '100'],
  ]);
  assert.equal(fitsDrawingLabel(sections[0], 16), true);
  assert.equal(fitsDrawingLabel(sections[0], 42), false);

  const design = structuredClone(sample.design);
  design.root.children[0].fixedSpan.x = 1;
  design.root.children[0].assembly = null;
  design.root.dividers[0].offsetTicks = 1;
  design.root.children[1].children[1].assembly = null;
  const scene = createDrawingSvgView(readLayout(JSON.stringify(design)).geometry);
  const tiny = scene.sections[0];
  assert.equal(tiny.widthCm, '<0.01');
  assert.ok(tiny.label.startsWith('<0.01'));
  assert.equal(fitsDrawingLabel(tiny, 16), false);
  assert.ok(!drawingMeasurementButtons(scene, 16, viewportBox(INITIAL_VIEWPORT), 720)
    .some(button => button.target.kind === 'section' && button.target.id === tiny.id));
});

test('SVG measurements expose separate frame axes and the exact visible section label as keyboard targets', () => {
  const geometry = input();
  const scene = createDrawingSvgView(geometry, deriveOpeningLayout(sample.design.root, geometry));
  const box = viewportBox(INITIAL_VIEWPORT);
  const buttons = drawingMeasurementButtons(scene, 16, box, 720);
  const width = buttons.find(button => button.key === 'frame-width');
  const height = buttons.find(button => button.key === 'frame-height');
  const left = buttons.find(button => button.key === 'section-left');
  assert.deepEqual([width.fields, height.fields, left.fields], [['width'], ['height'], ['width', 'height']]);
  assert.deepEqual(width.target, { kind: 'frame', id: 'frame' });
  assert.deepEqual(left.target, { kind: 'section', id: 'left' });
  near(width.top * box.height / 100, scene.widthDimension.textY);
  near(height.left * box.width / 100, scene.heightDimension.textX);
  near(left.top * box.height / 100, scene.sections[0].labelY);
  assert.ok(buttons.every(button => button.width >= 44 && button.height >= 44));
  const zoom = viewportBox(reframeViewport(INITIAL_VIEWPORT, 2, { x: 0, y: 0 }));
  const visible = drawingMeasurementButtons(scene, 8, zoom, 720);
  assert.ok(!visible.some(button => button.target.kind === 'frame'));
  assert.ok(visible.every(button => button.left >= 0 && button.top >= 0 && button.left <= 100 && button.top <= 100));
});

test('the dimension from an SVG label goes through the same exact edit and history as the properties field', () => {
  const { design, geometry } = readLayout(JSON.stringify(sample.design));
  const buttons = drawingMeasurementButtons(createDrawingSvgView(geometry), 16, viewportBox(INITIAL_VIEWPORT), 720);
  const section = buttons.find(button => button.key === 'section-right-top');
  const initial = createDrawingEditSession(design);
  const inline = changeDrawingDimension(initial, { target: section.target, field: section.fields[1], text: '٤٥٫٠٠٠٠٠١' });
  const properties = changeDrawingDimension(initial, {
    target: { kind: 'section', id: 'right-top' }, field: 'height', text: '45.000001',
  });
  assert.deepEqual(displayedDrawing(inline), displayedDrawing(properties));
  assert.equal(inline.history.snapshots.length, 2);
  assert.equal(inline.dimensionFeedback.kind, 'applied');
});

test('divider position badges show frame coordinates and leave room for the drag handle', () => {
  const scene = createDrawingSvgView(input());
  const view = viewportBox(INITIAL_VIEWPORT);
  for (const [divider, text, direction] of [
    [scene.dividers[0], '70', /يسار الإطار/],
    [scene.dividers[1], '40', /أعلى الإطار/],
  ]) {
    const grip = { x: (divider.x1 + divider.x2) / 2, y: (divider.y1 + divider.y2) / 2 };
    const badge = drawingDividerPositionButton(divider, grip, view, 720, 16);
    assert.equal(badge.text, text);
    assert.match(badge.label, direction);
    assert.deepEqual(badge.target, { kind: 'divider', id: divider.id });
    assert.deepEqual(badge.fields, ['position']);
    const distanceX = Math.abs(badge.left * view.width / 100 - grip.x);
    const distanceY = Math.abs(badge.top * view.height / 100 - grip.y);
    assert.ok(distanceX >= badge.width / 2 + 22 || distanceY >= badge.height / 2 + 22);
  }

  const divider = scene.dividers[0];
  const grip = { x: divider.x1, y: (divider.y1 + divider.y2) / 2 };
  const neighborLabels = [-60, 60].map(offset => ({
    left: (grip.x + offset) / view.width * 100, top: grip.y / view.height * 100, width: 80, height: 44,
  }));
  const crossing = { ...scene.dividers[1], x1: 0, x2: view.width, y1: grip.y + 52, y2: grip.y + 52 };
  const clearBadge = drawingDividerPositionButton(divider, grip, view, 720, 16, {
    measurements: neighborLabels, dividers: [divider, crossing],
  });
  assert.ok(grip.y - clearBadge.top * view.height / 100 >= 44);

  const zoomed = { ...viewportBox(reframeViewport(INITIAL_VIEWPORT, 2)), x: divider.x1 - 2 };
  const badge = drawingDividerPositionButton(divider, { x: divider.x1, y: zoomed.y + 1 }, zoomed, 330, 8);
  assert.ok(badge.left * 330 / 100 >= badge.width / 2);
  assert.ok(badge.top * (330 * zoomed.height / zoomed.width) / 100 >= badge.height / 2);
});

test('editing a divider badge moves right or down for higher coordinates and left or up for lower ones', () => {
  const unlocked = structuredClone(sample.design);
  delete unlocked.root.children[0].fixedSpan;
  const { design, geometry } = readLayout(JSON.stringify(unlocked));
  const scene = createDrawingSvgView(geometry);
  const initial = createDrawingEditSession(design);
  for (const [divider, higher, lower, axis] of [
    [scene.dividers[0], '80.000001', '60', 'x1'], [scene.dividers[1], '50', '30', 'y1'],
  ]) {
    const badge = drawingDividerPositionButton(divider, { x: divider.x1, y: divider.y1 }, viewportBox(INITIAL_VIEWPORT), 720, 16);
    for (const [text, sign] of [[higher, 1], [lower, -1]]) {
      const result = changeDrawingDimension(initial, { target: badge.target, field: badge.fields[0], text });
      assert.equal(result.dimensionFeedback.kind, 'applied');
      assert.equal(result.history.snapshots.length, 2);
      const edited = readLayout(JSON.stringify(displayedDrawing(result))).geometry;
      const moved = createDrawingSvgView(edited).dividers.find(item => item.id === divider.id);
      assert.equal(Math.sign(moved[axis] - divider[axis]), sign);
      assert.equal(edited.dividers.find(item => item.id === divider.id).coordinateTicks, Math.round(Number(text) * 1_000_000));
    }
  }
  const locked = createDrawingEditSession(readLayout(JSON.stringify(sample.design)).design);
  const rejected = changeDrawingDimension(locked, { target: { kind: 'divider', id: 'v1' }, field: 'position', text: '80' });
  assert.equal(rejected.dimensionFeedback.kind, 'rejected');
  assert.equal(rejected.history, locked.history);
});

test('closed panel bounds come from the engine and preserve structural coordinates and dimensions', () => {
  const geometry = input();
  const root = structuredClone(sample.design.root);
  const original = structuredClone(root);
  const openings = deriveOpeningLayout(root, geometry);
  const fixed = openings.find(item => item.sectionId === 'right-top');
  assert.deepEqual(fixed.panels[0].bounds, geometry.sections.find(item => item.id === 'right-top').bounds);

  const sliding = openings.find(item => item.sectionId === 'right-bottom');
  assert.deepEqual(sliding.panels.map(item => [item.bounds.leftTicks, item.bounds.topTicks, item.bounds.widthTicks, item.trackIndex]), [
    [70_000_000, 40_000_000, 60_000_000, 0], [120_000_000, 40_000_000, 60_000_000, 1],
  ]);

  const plain = createDrawingSvgView(geometry);
  const styled = createDrawingSvgView(geometry, openings);
  assert.deepEqual(styled.frame, plain.frame);
  assert.deepEqual(styled.dividers, plain.dividers);
  assert.deepEqual(styled.widthDimension, plain.widthDimension);
  assert.deepEqual(styled.heightDimension, plain.heightDimension);
  assert.deepEqual(styled.sections.map(item => [item.widthCm, item.heightCm]), plain.sections.map(item => [item.widthCm, item.heightCm]));
  const panes = styled.sections.find(item => item.id === 'right-bottom').opening.panels;
  assert.deepEqual(panes.map(item => item.trackIndex), [1, 0]);
  assert.deepEqual(panes.map(item => item.kind), ['sliding', 'fixed']);
  assert.ok(panes[0].frame.x > panes[0].box.x + panes[0].profile / 2);
  near(panes[1].frame.x, panes[1].box.x + panes[1].profile / 2);
  assert.deepEqual(root, original);
});

test('opening symbols distinguish hinged and tilt directions and follow the physical sliding axis', () => {
  const geometry = input();
  const spec = deriveOpeningLayout(sample.design.root, geometry)[0];
  const pane = spec.panels[0];

  function symbol(panel, axis = 'x') {
    const section = createDrawingSvgView(geometry, [{ ...spec, axis, panels: [{ ...pane, panel }] }]).sections[0];
    return section.opening;
  }
  const left = symbol({ id: 'one', kind: 'hinged', hingeEdge: 'left', swing: 'inward' });
  const right = symbol({ id: 'two', kind: 'hinged', hingeEdge: 'right', swing: 'outward' });
  assert.equal(left.panels[0].hinges.length, 2);
  assert.ok(left.panels[0].hinges.every(pin => pin.x < left.panels[0].handle.x));
  assert.ok(right.panels[0].hinges.every(pin => pin.x > right.panels[0].handle.x));
  assert.deepEqual(left.descriptions, ['مفصلي للداخل']);
  assert.deepEqual(right.descriptions, ['مفصلي للخارج']);
  assert.notEqual(left.panels[0].marks[0].path, right.panels[0].marks[0].path);
  assert.equal(left.panels[0].marks[0].badge.direction, 'inward');
  assert.equal(right.panels[0].marks[0].badge.direction, 'outward');

  const tilt = symbol({ id: 'tilt', kind: 'tilt', pivotEdge: 'top', swing: 'outward' });
  assert.equal(tilt.panels[0].marks[0].mode, 'tilt');
  assert.equal(tilt.panels[0].marks[0].badge.direction, 'outward');
  const combined = symbol({ id: 'combined', kind: 'tiltTurn', hingeEdge: 'left', tiltPivotEdge: 'bottom',
    turnSwing: 'outward', tiltSwing: 'inward' });
  assert.deepEqual(combined.panels[0].marks.map(item => [item.mode, item.badge.direction]), [['hinge', 'outward'], ['tilt', 'inward']]);

  const sliding = direction => ({ id: 'sash', kind: 'sliding', direction, trackId: 'track' });
  const { path: xPath } = symbol(sliding('negative')).panels[0].marks[0];
  const { path: yPath } = symbol(sliding('positive'), 'y').panels[0].marks[0];
  const { path: bothPath } = symbol(sliding('both'), 'y').panels[0].marks[0];
  const axisLine = path => path.match(/^M ([^ ]+) ([^ ]+) L ([^ ]+) ([^ ]+)/).slice(1).map(Number);
  const xLine = axisLine(xPath);
  const yLine = axisLine(yPath);
  assert.equal(xLine[1], xLine[3]);
  assert.equal(yLine[0], yLine[2]);
  assert.ok((bothPath.match(/M /g) ?? []).length === 3);
  assert.deepEqual(symbol(sliding('negative'), 'y').descriptions, ['سحّاب نحو الأعلى']);
});

test('narrow sections retain positive glass and dimensions while decoration and divider thickness shrink', () => {
  const design = structuredClone(sample.design);
  const width = 4_100_000;
  design.root.dividers[0].offsetTicks = width;
  design.root.children[0].fixedSpan.x = width;
  design.root.children[1].children[1].assembly = null;
  const layout = readLayout(JSON.stringify(design));
  const scene = createDrawingSvgView(layout.geometry, deriveOpeningLayout(layout.design.root, layout.geometry));
  const narrow = scene.sections[0];
  const pane = narrow.opening.panels[0];
  assert.equal(narrow.widthCm, '4.1');
  assert.ok(scene.dividers[0].profile < narrow.width / 2);
  assert.ok(pane.glass.width > 0 && pane.glass.height > 0);
  assert.equal(pane.reflection, '');
  assert.deepEqual(pane.marks, []);
  assert.deepEqual(narrow.opening.descriptions, ['مفصلي للداخل']);
  assert.equal(fitsDrawingLabel(narrow, 16), false);
});

const pointer = (x, y, coarse = false, scale = 1) => ({ x, y, coarse, scaleX: scale, scaleY: scale });

test('drawing hit tests distinguish the frame, panes, and the exact end of a partial divider', () => {
  const geometry = input();
  const before = structuredClone(geometry);
  const scene = createDrawingSvgView(geometry);
  const { frame, dividers: [full, partial], sections, targets } = scene;
  assert.deepEqual(resolveDrawingHit(targets, pointer(frame.x - 6, frame.y + frame.height / 2)), { kind: 'frame', id: 'frame' });
  assert.equal(resolveDrawingHit(targets, pointer(frame.x - frame.profile - 3, frame.y)), null);
  assert.deepEqual(resolveDrawingHit(targets, pointer(sections[0].centerX, sections[0].centerY)), { kind: 'section', id: 'left' });
  assert.deepEqual(resolveDrawingHit(targets, pointer((partial.x1 + partial.x2) / 2, partial.y1)), { kind: 'divider', id: partial.id });
  assert.deepEqual(resolveDrawingHit(targets, pointer(partial.x1 - 35, partial.y1, true)), { kind: 'section', id: 'left' });
  assert.deepEqual(resolveDrawingHit(targets, pointer(full.x1, partial.y1)), { kind: 'divider', id: full.id });
  assert.equal(findDrawingTarget(targets, { kind: 'divider', id: partial.id }).x2, partial.x2);
  assert.equal(findDrawingTarget(targets, { kind: 'section', id: 'missing' }), null);
  assert.deepEqual(geometry, before);
});

test('touch has a larger screen-space divider target and leaves a narrow pane directly selectable', () => {
  const targets = createDrawingTargets('root', { x: 0, y: 0, width: 200, height: 140, profile: 12 }, [
    { id: 'one', x: 0, y: 0, width: 80, height: 140 },
    { id: 'narrow', x: 80, y: 0, width: 8, height: 140 },
    { id: 'three', x: 88, y: 0, width: 112, height: 140 },
  ], [
    { id: 'left-cut', x1: 80, y1: 0, x2: 80, y2: 140, profile: 2.5 },
    { id: 'right-cut', x1: 88, y1: 0, x2: 88, y2: 140, profile: 2.5 },
  ]);
  assert.deepEqual(resolveDrawingHit(targets, pointer(105, 70, false)), { kind: 'section', id: 'three' });
  assert.deepEqual(resolveDrawingHit(targets, pointer(105, 70, true)), { kind: 'divider', id: 'right-cut' });
  assert.deepEqual(resolveDrawingHit(targets, pointer(105, 70, false, .35)), { kind: 'divider', id: 'right-cut' });
  assert.deepEqual(resolveDrawingHit(targets, pointer(84, 70, true, .35)), { kind: 'section', id: 'narrow' });
  assert.deepEqual(resolveDrawingHit(targets, pointer(81, 70, true, .35)), { kind: 'divider', id: 'left-cut' });
});

test('a single leaf and its outer frame remain distinct even when they share a root ID', () => {
  const frame = { x: 10, y: 10, width: 50, height: 70, profile: 8 };
  const targets = createDrawingTargets('root', frame, [{ ...frame, id: 'root' }], []);
  assert.deepEqual(resolveDrawingHit(targets, pointer(7, 20)), { kind: 'frame', id: 'root' });
  assert.deepEqual(resolveDrawingHit(targets, pointer(25, 45)), { kind: 'section', id: 'root' });
});

test('Projected dimensions use nominal axis gaps, deduplicate aligned bars and retain exact halves', () => {
  const { dimensionAxes, drawingTags } = require('../dist/drawing-viewer/app/drawing-editor/drawing-svg-view-model.js');
  const geometry = input();
  const scene = createDrawingSvgView(geometry);
  const [x, y] = dimensionAxes({ ...geometry, dividers: [...geometry.dividers, geometry.dividers[0]] }, scene.frame, 14);
  assert.deepEqual(x.intervals.map(part => part.text), ['70', '110']);
  assert.deepEqual(y.intervals.map(part => part.text), ['40', '100']);
  assert.deepEqual([x.half, y.half], ['90', '70']);
  near(x.ticks[0].at, 0);
  assert.ok(x.ticks.every(tick => tick.at <= scene.frame.width));
  const tags = drawingTags(scene, 14, 14);
  assert.deepEqual(tags.map(tag => tag.label), ['1', '2', '3', 'ق1', 'ق2']);
  for (const tag of tags) {
    assert.ok(tags.every(other => other === tag || Math.abs(other.x - tag.x) >= 14 * 2.84 ||
      Math.abs(other.y - tag.y) >= 14 * 1.36));
  }
});

test('Rulers stay bounded and narrow gaps keep their values without drawing overlapping labels', () => {
  const { dimensionAxes } = require('../dist/drawing-viewer/app/drawing-editor/drawing-svg-view-model.js');
  const geometry = input();
  const [x] = dimensionAxes(geometry, { x: 0, y: 0, width: 10, height: 8 }, 16);
  assert.equal(x.intervals[0].fits, false);
  assert.equal(x.intervals[0].text, '70');
  assert.ok(x.ticks.length < 10);
});

test('PS50 study groups stock by code, includes kerf, and rejects impossible cuts', () => {
  const { planPS50 } = require('../dist/drawing-viewer/app/drawing-editor/drawing-svg-view-model.js');
  const plan = planPS50(1800, 1400, 2, 6000, 3, false);
  near(plan.glass.width, 872.65);
  near(plan.glass.height, 1241.4);
  assert.equal(plan.bars.filter(bar => bar.code === '1507').length, 1);
  for (const bar of plan.bars) {
    near(bar.remaining + bar.cuts.reduce((sum, length) => sum + length + 3, 0), 6000);
  }
  assert.equal(planPS50(1800, 1400, 3, 1500, 3, false), null);
  assert.equal(planPS50(1800, 1400, 4, 6000, 3, true).rows[4].code, '1505');
});

test('System changes projected faces without moving dividers and retains manual choices', () => {
  const {resolveProfiles} = require('../dist/drawing-viewer/app/drawing-editor/drawing-systems.js');
  const design = structuredClone(sample.design);
  const geometry = input();
  const draw = () => createDrawingSvgView(geometry,deriveOpeningLayout(design.root,geometry),resolveProfiles(design));
  const legacy = draw();
  design.profileSystem = 'light';
  const light = draw();
  design.profileSystem = 'pvc';
  const pvc = draw();
  assert.ok(light.frame.profile < legacy.frame.profile && pvc.frame.profile > legacy.frame.profile);
  assert.equal(light.dividers[0].x1,pvc.dividers[0].x1);
  assert.notEqual(light.dividers[0].profile,pvc.dividers[0].profile);
  design.root.dividers[0].finish = {profile:3};
  assert.equal(draw().dividers[0].profile,light.dividers[0].profile);
  assert.notEqual(light.sections[0].opening.panels[0].bead,pvc.sections[0].opening.panels[0].bead);
});
