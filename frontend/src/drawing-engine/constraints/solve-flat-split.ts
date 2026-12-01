import { DesignError } from '../model/design-error';
import type { Id, LeafSection, Section, SplitSection, Ticks } from '../model/design-v2';

type FlatSplit = SplitSection & { readonly children: readonly LeafSection[] };

interface OffsetBlock {
  readonly targets: bigint[];
  pin?: Ticks;
}

interface Fit {
  readonly index: number;
  readonly cost: bigint;
}

export function isFlatSplit(section: Section): section is FlatSplit {
  return section.kind === 'split' && section.dividers.length >= 2 &&
    section.children.every(child => child.kind === 'leaf' && child.assembly === null);
}

/** Minimizes the exact total offset error, breaking ties toward earlier divider positions. */
export function solveFlatSplit(
  split: FlatSplit, oldSpan: Ticks, newSpan: Ticks, pinnedOffsets?: ReadonlyMap<Id, Ticks>,
): SplitSection {
  const axis = split.axis;
  const denominator = BigInt(oldSpan);
  const newSpanInteger = BigInt(newSpan);
  const conflict = () => new DesignError('CONSTRAINT_CONFLICT', split.id, [
    ...split.dividers.map(divider => divider.id),
    ...split.children.filter(child => child.fixedSpan?.[axis] !== undefined).map(child => child.id),
  ]);

  const blocks: OffsetBlock[] = [{ targets: [], pin: 0 }];
  const edges: { block: number; minimum: Ticks }[] = [];
  let minimum = 0;
  for (const [index, child] of split.children.entries()) {
    const fixed = child.fixedSpan?.[axis];
    minimum += fixed ?? 1;
    // A fixed width shares the previous edge's slack. A free width can add slack.
    if (fixed === undefined) blocks.push({ targets: [] });
    const block = blocks[blocks.length - 1];
    const divider = split.dividers[index];
    if (!divider) continue;

    edges.push({ block: blocks.length - 1, minimum });
    block.targets.push(BigInt(divider.offsetTicks) * newSpanInteger - BigInt(minimum) * denominator);
    const pin = pinnedOffsets?.get(divider.id);
    if (pin !== undefined) {
      if (!Number.isSafeInteger(pin) || !pinBlock(block, pin - minimum)) throw conflict();
    }
  }

  const slack = newSpan - minimum;
  if (slack < 0 || !pinBlock(blocks[blocks.length - 1], slack) ||
      blocks.some(block => block.pin !== undefined && (block.pin < 0 || block.pin > slack))) {
    throw conflict();
  }

  const candidates = candidateOffsets(blocks, denominator, slack);
  const offsets = fitBlocks(blocks, candidates, denominator);
  if (!offsets) throw conflict();

  const dividers = split.dividers.map((divider, index) => {
    const { block, minimum } = edges[index];
    const offsetTicks = minimum + offsets[block];
    return offsetTicks === divider.offsetTicks ? divider : { ...divider, offsetTicks };
  });
  return dividers.every((divider, index) => divider === split.dividers[index]) ? split : { ...split, dividers };
}

function pinBlock(block: OffsetBlock, offset: Ticks): boolean {
  if (block.pin !== undefined && block.pin !== offset) return false;
  block.pin = offset;
  return true;
}

function candidateOffsets(blocks: readonly OffsetBlock[], denominator: bigint, slack: Ticks): Ticks[] {
  const candidates = new Set<Ticks>([0, slack]);
  const upper = BigInt(slack) * denominator;
  for (const block of blocks) {
    if (block.pin !== undefined) candidates.add(block.pin);
    for (const target of block.targets) {
      // Between these breakpoints the cost is linear, so the first optimum is at an endpoint.
      if (target <= 0n || target >= upper) continue;
      const floor = Number(target / denominator);
      candidates.add(floor);
      if (target % denominator !== 0n) candidates.add(floor + 1);
    }
  }
  return [...candidates].sort((a, b) => a - b);
}

function fitBlocks(blocks: readonly OffsetBlock[], candidates: readonly Ticks[], denominator: bigint): Ticks[] | undefined {
  const scaled = candidates.map(offset => BigInt(offset) * denominator);
  const fits: Array<Array<Fit | undefined>> = [];
  for (let blockIndex = blocks.length - 1; blockIndex >= 0; blockIndex--) {
    const block = blocks[blockIndex];
    const tail = fits[blockIndex + 1];
    const row: Array<Fit | undefined> = [];
    let best: Fit | undefined;
    // Each row stores the best fit at or after a given candidate, enforcing nondecreasing slack.
    for (let index = candidates.length - 1; index >= 0; index--) {
      const tailCost = tail === undefined ? 0n : tail[index]?.cost;
      if (tailCost !== undefined && (block.pin === undefined || block.pin === candidates[index])) {
        let cost = tailCost;
        for (const target of block.targets) {
          const error = scaled[index] - target;
          cost += error < 0n ? -error : error;
        }
        if (best === undefined || cost <= best.cost) best = { index, cost };
      }
      row[index] = best;
    }
    fits[blockIndex] = row;
  }

  if (!fits[0][0]) return undefined;
  let index = 0;
  return fits.map(row => {
    index = row[index]!.index;
    return candidates[index];
  });
}
