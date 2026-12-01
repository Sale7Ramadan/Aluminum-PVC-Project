export interface CoordinateDifference {
  readonly from: number;
  readonly to: number;
  readonly distance: number;
}

export interface CoordinatePreference {
  readonly denominator: number;
  readonly terms: readonly { readonly index: number; readonly coefficient: number }[];
}

export interface CoordinateProblem {
  readonly span: number;
  readonly guess: readonly number[];
  readonly equalities: readonly CoordinateDifference[];
  readonly minimums: readonly CoordinateDifference[];
  readonly preferences: readonly CoordinatePreference[];
}

interface Box {
  readonly low: number[];
  readonly high: number[];
}

interface Term {
  readonly constant: bigint;
  readonly coefficients: readonly { readonly index: number; readonly value: bigint }[];
}

function gcd(left: bigint, right: bigint): bigint {
  while (right !== 0n) [left, right] = [right, left % right];
  return left;
}

function floorRatio(value: bigint, positive: bigint): bigint {
  const quotient = value / positive;
  return value % positive < 0n ? quotient - 1n : quotient;
}

/** Collapses exact differences, then minimizes absolute rational error on the integer grid. */
export function solveCoordinates(problem: CoordinateProblem): number[] | undefined {
  const size = problem.guess.length;
  const parent = Array.from({ length: size }, (_, index) => index);
  const delta = Array<number>(size).fill(0);

  function find(index: number): number {
    if (parent[index] === index) return index;
    const previous = parent[index];
    parent[index] = find(previous);
    delta[index] += delta[previous];
    return parent[index];
  }

  for (const equality of problem.equalities) {
    const from = find(equality.from);
    const to = find(equality.to);
    const offset = equality.distance + delta[equality.from] - delta[equality.to];
    if (from === to) {
      if (offset !== 0) return undefined;
    } else {
      parent[to] = from;
      delta[to] = offset;
    }
  }

  const indexes = new Map<number, number>();
  const low: number[] = [];
  const high: number[] = [];
  const guess: number[] = [];
  const components = parent.map((_, index) => {
    const root = find(index);
    let component = indexes.get(root);
    if (component === undefined) {
      component = low.length;
      indexes.set(root, component);
      low.push(-delta[index]);
      high.push(problem.span - delta[index]);
      guess.push(problem.guess[index] - delta[index]);
    } else {
      low[component] = Math.max(low[component], -delta[index]);
      high[component] = Math.min(high[component], problem.span - delta[index]);
    }
    return component;
  });

  // Physical coordinate zero anchors the equality component that includes the frame.
  low[components[0]] = Math.max(low[components[0]], -delta[0]);
  high[components[0]] = Math.min(high[components[0]], -delta[0]);
  const edgesByPair = new Map<string, CoordinateDifference>();
  for (const minimum of problem.minimums) {
    const from = components[minimum.from];
    const to = components[minimum.to];
    const distance = minimum.distance + delta[minimum.from] - delta[minimum.to];
    if (from === to) {
      if (distance > 0) return undefined;
      continue;
    }
    const key = from + ',' + to;
    const prior = edgesByPair.get(key);
    if (!prior || prior.distance < distance) edgesByPair.set(key, { from, to, distance });
  }
  const edges = [...edgesByPair.values()];
  const initial = { low, high };
  if (!propagate(initial, edges)) return undefined;

  let denominator = 1n;
  for (const preference of problem.preferences) {
    const factor = BigInt(preference.denominator);
    denominator = denominator / gcd(denominator, factor) * factor;
  }
  const terms = problem.preferences.map(preference => {
    const scale = denominator / BigInt(preference.denominator);
    const combined = new Map<number, bigint>();
    let constant = 0n;
    for (const item of preference.terms) {
      const index = components[item.index];
      const value = BigInt(item.coefficient) * scale;
      combined.set(index, (combined.get(index) ?? 0n) + value);
      constant += BigInt(delta[item.index]) * value;
    }
    const coefficients: Array<{ index: number; value: bigint }> = [];
    for (const [index, value] of combined) {
      if (value === 0n) continue;
      if (low[index] === high[index]) constant += BigInt(low[index]) * value;
      else coefficients.push({ index, value });
    }
    return { constant, coefficients };
  });

  const fitted = minimize(initial, guess, edges, terms);
  return components.map((component, index) => fitted[component] + delta[index]);
}

function propagate(box: Box, edges: readonly CoordinateDifference[]): boolean {
  const { low, high } = box;
  if (low.some((value, index) => value > high[index])) return false;
  for (let pass = 0; pass <= low.length; pass++) {
    let changed = false;
    for (const { from, to, distance } of edges) {
      const lower = low[from] + distance;
      const upper = high[to] - distance;
      if (lower > high[to] || upper < low[from]) return false;
      if (lower > low[to]) {
        low[to] = lower;
        changed = true;
      }
      if (upper < high[from]) {
        high[from] = upper;
        changed = true;
      }
    }
    if (!changed) return true;
  }
  return false;
}

function score(terms: readonly Term[], values: readonly number[]): bigint {
  let result = 0n;
  for (const { constant, coefficients } of terms) {
    let value = constant;
    for (const term of coefficients) value += BigInt(values[term.index]) * term.value;
    result += value < 0n ? -value : value;
  }
  return result;
}

function precedes(left: readonly number[], right: readonly number[]): boolean {
  for (let index = 0; index < left.length; index++) {
    if (left[index] !== right[index]) return left[index] < right[index];
  }
  return false;
}

function minimize(box: Box, guess: readonly number[], edges: readonly CoordinateDifference[], terms: readonly Term[]): number[] {
  // An independently optimal integer point is globally optimal if all spacing constraints allow it.
  const direct = independentMinimum(box, terms);
  if (direct && edges.every(({ from, to, distance }) => direct[to] - direct[from] >= distance)) return direct;

  let best = [...box.low];
  let bestScore = score(terms, best);
  const projected = { low: guess.map((value, index) => Math.min(box.high[index], Math.max(box.low[index], value))), high: [...box.high] };
  if (propagate(projected, edges)) consider(projected.low);
  consider(box.high);
  const pending = [box];

  while (pending.length > 0) {
    const current = pending.pop()!;
    if (!propagate(current, edges)) continue;
    consider(current.low);

    const ranges = terms.map(term => termRange(term, current));
    const minimum = ranges.reduce((sum, range) => sum + range.minimum, 0n);
    if (minimum > bestScore || (minimum === bestScore && !precedes(current.low, best))) continue;
    if (!tighten(current, terms, ranges, bestScore - minimum) || !propagate(current, edges)) continue;
    consider(current.low);
    if (minimum === bestScore && !precedes(current.low, best)) continue;

    let selected = -1;
    let widest = 0;
    for (let index = 0; index < current.low.length; index++) {
      const width = current.high[index] - current.low[index];
      if (width > widest) {
        selected = index;
        widest = width;
      }
    }
    if (selected < 0) continue;
    const pivot = current.low[selected] + Math.floor(widest / 2);
    const earlier = { low: [...current.low], high: [...current.high] };
    const later = { low: [...current.low], high: [...current.high] };
    earlier.high[selected] = pivot;
    later.low[selected] = pivot + 1;
    if (best[selected] <= pivot) pending.push(later, earlier);
    else pending.push(earlier, later);
  }
  return best;

  function consider(values: number[]): void {
    const value = score(terms, values);
    if (value < bestScore || (value === bestScore && precedes(values, best))) {
      best = [...values];
      bestScore = value;
    }
  }
}

function independentMinimum(box: Box, terms: readonly Term[]): number[] | undefined {
  const byIndex = new Map<number, Term[]>();
  for (const term of terms) {
    if (term.coefficients.length > 1) return undefined;
    const index = term.coefficients[0]?.index;
    if (index === undefined) continue;
    const entries = byIndex.get(index);
    if (entries) entries.push(term);
    else byIndex.set(index, [term]);
  }
  const point = [...box.low];
  for (const [index, entries] of byIndex) {
    let lower = box.low[index];
    let upper = box.high[index];
    if (entries.length === 1) {
      const { constant, coefficients } = entries[0];
      const value = coefficients[0].value;
      const magnitude = value < 0n ? -value : value;
      const target = value < 0n ? constant : -constant;
      const nearest = floorRatio(2n * target + magnitude - 1n, 2n * magnitude);
      point[index] = Math.min(upper, Math.max(lower, Number(nearest)));
      continue;
    }
    while (lower < upper) {
      const middle = lower + Math.floor((upper - lower) / 2);
      const start = score(entries, pointAt(middle));
      const next = score(entries, pointAt(middle + 1));
      if (next < start) lower = middle + 1;
      else upper = middle;
    }
    point[index] = lower;

    function pointAt(value: number): number[] {
      point[index] = value;
      return point;
    }
  }
  return point;
}

interface TermRange {
  readonly low: bigint;
  readonly high: bigint;
  readonly minimum: bigint;
}

function termRange(term: Term, box: Box): TermRange {
  let low = term.constant;
  let high = term.constant;
  for (const { index, value } of term.coefficients) {
    low += BigInt(value < 0n ? box.high[index] : box.low[index]) * value;
    high += BigInt(value < 0n ? box.low[index] : box.high[index]) * value;
  }
  return { low, high, minimum: low > 0n ? low : high < 0n ? -high : 0n };
}

/** A candidate cannot spend more on a term than the incumbent's remaining cost. */
function tighten(box: Box, terms: readonly Term[], ranges: readonly TermRange[], budget: bigint): boolean {
  // Work from the same bounds used when the ranges were measured.
  const oldLow = [...box.low];
  const oldHigh = [...box.high];
  for (const [termIndex, term] of terms.entries()) {
    const { low, high, minimum } = ranges[termIndex];
    const limit = budget + minimum;
    for (const { index, value } of term.coefficients) {
      if (oldLow[index] === oldHigh[index]) continue;
      const negative = value < 0n;
      const magnitude = negative ? -value : value;
      const othersLow = (negative ? -high : low) - BigInt(oldLow[index]) * magnitude;
      const othersHigh = (negative ? -low : high) - BigInt(oldHigh[index]) * magnitude;
      const lower = -floorRatio(limit + othersHigh, magnitude);
      const upper = floorRatio(limit - othersLow, magnitude);
      if (lower > BigInt(box.high[index]) || upper < BigInt(box.low[index]) || lower > upper) return false;
      if (lower > BigInt(box.low[index])) box.low[index] = Number(lower);
      if (upper < BigInt(box.high[index])) box.high[index] = Number(upper);
    }
  }
  return true;
}
