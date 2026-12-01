// الهدف: فحص إسقاط القواطع والقياسات، والتأكد من بقاء التصميم الهندسي كما اشتقّه المحرّك.
// Purpose: Verify divider projection and dimension labels while preserving the original engine geometry.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const sample = require('../../tests/fixtures/drawing-engine/v2-partial-divider.json');
const { readLayout } = require('../dist/drawing-viewer/drawing-engine/serialization/layout-codec.js');
const { createDrawingSvgView, fitsDrawingLabel } = require('../dist/drawing-viewer/app/drawing-editor/drawing-svg-view-model.js');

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

test('Arabic measurement labels come from tick values and remain available for narrow sections', () => {
  const geometry = input();
  const { widthDimension, heightDimension, sections } = createDrawingSvgView(geometry);
  assert.equal(widthDimension.text, '١٨٠');
  assert.equal(heightDimension.text, '١٤٠');
  assert.deepEqual(sections.map(({ widthCm, heightCm }) => [widthCm, heightCm]), [
    ['٧٠', '١٤٠'], ['١١٠', '٤٠'], ['١١٠', '١٠٠'],
  ]);
  assert.equal(fitsDrawingLabel(sections[0], 16), true);
  assert.equal(fitsDrawingLabel(sections[0], 42), false);

  const design = structuredClone(sample.design);
  design.root.children[0].fixedSpan.x = 1;
  design.root.children[0].assembly = null;
  design.root.dividers[0].offsetTicks = 1;
  design.root.children[1].children[1].assembly = null;
  const tiny = createDrawingSvgView(readLayout(JSON.stringify(design)).geometry).sections[0];
  const oneTick = '٠٫٠٠٠٠٠١';
  assert.equal(tiny.widthCm, oneTick);
  assert.ok(tiny.label.startsWith(oneTick));
  assert.equal(fitsDrawingLabel(tiny, 16), false);
});
