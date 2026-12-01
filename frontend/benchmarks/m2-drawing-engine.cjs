const assert = require('node:assert/strict');
const { cpus, platform, arch } = require('node:os');
const { performance } = require('node:perf_hooks');
const { validateDesign } = require('../dist/drawing-engine/constraints/validate-design.js');
const { beginDividerDrag, previewDividerDrag, finishDividerDrag } = require('../dist/drawing-engine/history/divider-drag.js');
const { createHistory } = require('../dist/drawing-engine/history/design-history.js');

const STEP = 10_000_000;
const leaf = id => ({ id, kind: 'leaf', assembly: null });

function grid(rowCount, columnCount, nested) {
  const groups = new Map();
  const rows = Array.from({ length: rowCount }, (_, row) => {
    const id = 'row-' + row;
    const children = Array.from({ length: columnCount }, (_, index) => leaf(id + '-section-' + index));
    const dividers = children.slice(1).map((_, index) => ({
      id: id + '-divider-' + index, offsetTicks: (index + 1) * STEP,
    }));
    if (nested && row === rowCount - 1) {
      dividers.pop();
      children.pop();
    }
    for (const [column, divider] of dividers.entries()) {
      const groupId = 'column-' + column + (nested && column < 3 && row >= 4 ? '-lower' : '');
      if (!groups.has(groupId)) groups.set(groupId, []);
      groups.get(groupId).push(divider.id);
    }
    if (nested && row === 0) {
      children.splice(0, 2, {
        id: 'nested', kind: 'split', axis: 'x',
        children: children.slice(0, 2), dividers: dividers.splice(0, 1),
      });
      children[1].assembly = { id: 'glass-pack', kind: 'fixed', panel: { id: 'glass', kind: 'fixed' } };
    }
    return { id, kind: 'split', axis: 'x', children, dividers };
  });
  return {
    schemaVersion: 2, kind: 'window', unit: 'mm', extent: { widthTicks: columnCount * STEP, heightTicks: rowCount * STEP },
    alignmentGroups: [...groups].map(([id, dividerIds]) => ({ id, source: 'manual', axis: 'x', dividerIds })),
    root: { id: 'frame', kind: 'split', axis: 'y', children: rows,
      dividers: rows.slice(1).map((_, index) => ({ id: 'row-cut-' + index, offsetTicks: (index + 1) * STEP })) },
  };
}

function previewMeasurements(design) {
  const initial = beginDividerDrag(createHistory(design), 'row-0-divider-1');
  const zoom = 2;
  function run(index) {
    const pixels = (index % 100 + 1) * zoom;
    const ticks = 2 * STEP + pixels * 10_000 / zoom;
    const preview = previewDividerDrag(initial, ticks);
    assert.equal(preview.last.kind, 'applied');
    assert.equal(preview.preview.root.children[0].dividers[0].offsetTicks, ticks);
  }
  for (let index = 0; index < 40; index++) run(index);
  const times = [];
  for (let index = 0; index < 300; index++) {
    const start = performance.now();
    run(index);
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  const percentile = fraction => Number(times[Math.ceil(times.length * fraction) - 1].toFixed(3));
  return { samples: times.length, zoom, medianMs: percentile(0.50), p95Ms: percentile(0.95), maxMs: percentile(1) };
}

function measureHistory(design) {
  function makeHistory() {
    let history = createHistory(design);
    for (let index = 0; index < 100; index++) {
      const start = beginDividerDrag(history, 'row-0-divider-1');
      const preview = previewDividerDrag(start, 2 * STEP + (index + 1) * 10_000);
      history = finishDividerDrag(history, preview, true);
    }
    return history;
  }
  assert.equal(typeof global.gc, 'function', 'Run with node --expose-gc');
  globalThis.benchmarkHistory = makeHistory();
  assert.equal(globalThis.benchmarkHistory.snapshots.length, 101);
  delete globalThis.benchmarkHistory;
  const retainedBytes = [];
  for (let index = 0; index < 5; index++) {
    global.gc();
    const base = process.memoryUsage().heapUsed;
    // Keep the complete graph reachable across GC, even after JIT liveness optimization.
    globalThis.benchmarkHistory = makeHistory();
    global.gc();
    retainedBytes.push(process.memoryUsage().heapUsed - base);
    assert.equal(globalThis.benchmarkHistory.snapshots.length, 101);
    delete globalThis.benchmarkHistory;
  }
  retainedBytes.sort((a, b) => a - b);
  return { transitions: 100, snapshots: 101, runs: retainedBytes.length, medianRetainedBytes: retainedBytes[2] };
}

const representative = grid(9, 6, true);
const maximum = grid(15, 16, false);
const sectionCounts = [representative, maximum].map(design => validateDesign(design).sections.length);
assert.deepEqual(sectionCounts, [64, 256]);
assert.equal(representative.alignmentGroups.length, 8);
console.log(JSON.stringify({
  environment: { node: process.version, platform: platform(), arch: arch(), cpu: cpus()[0]?.model },
  preview: { sections: sectionCounts[0], groups: representative.alignmentGroups.length, ...previewMeasurements(representative) },
  history: { sections: sectionCounts[1], groups: maximum.alignmentGroups.length, ...measureHistory(maximum) },
}, null, 2));
