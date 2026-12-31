import { GLASS_MM } from '../model/design-v2';
import { validateDesign } from '../constraints/validate-design';
import type { LayoutGeometry, NominalMeasurements } from '../geometry/derive-layout';
import {
  exactHundredths, FRAME_STEP_TICKS, isFrameSpan, legacyPosition,
} from '../geometry/units';
import { DesignError } from '../model/design-error';
import { MAX_JSON_BYTES, MAX_SECTION_DEPTH } from '../model/design-v2';
import type { DesignV2, Extent, Ticks } from '../model/design-v2';

export interface LegacyExtent {
  readonly widthCm: number;
  readonly heightCm: number;
}

interface LegacyLayout {
  readonly schemaVersion: 1;
  readonly extent: Extent;
  readonly verticalDividers: readonly number[];
  readonly horizontalDividers: readonly number[];
  readonly verticalDividersTicks: readonly Ticks[];
  readonly horizontalDividersTicks: readonly Ticks[];
  readonly measurements: NominalMeasurements;
}

interface V2Layout {
  readonly schemaVersion: 2;
  readonly design: DesignV2;
  readonly geometry: LayoutGeometry;
}

type JsonObject = Record<string, unknown>;

/** Reads the historical percentage layout or validates and derives geometry for a V2 document. */
export function readLayout(json: string, legacyExtent?: LegacyExtent): LegacyLayout | V2Layout {
  let value: unknown;
  checkJsonSize(json);
  try {
    value = JSON.parse(json);
  } catch {
    invalid();
  }
  const root = object(value);
  if (!Object.hasOwn(root, 'schemaVersion')) return readLegacy(root, legacyExtent);

  checkV2Tokens(json);
  if (!Number.isSafeInteger(root.schemaVersion)) invalid();
  if (root.schemaVersion !== 2) throw new DesignError('UNSUPPORTED_VERSION');
  checkV2(root);
  const design = root as unknown as DesignV2;
  return { schemaVersion: 2, design, geometry: validateDesign(design) };
}

/** Writes a validated V2 document. Legacy percentages are read through their own contract. */
export function writeDesignV2(design: DesignV2): string {
  const json = JSON.stringify(design);
  readLayout(json);
  return json;
}

function readLegacy(value: JsonObject, extent: LegacyExtent | undefined): LegacyLayout {
  if (!extent) throw new DesignError('INVALID_LEGACY');
  const width = (exactHundredths(extent.widthCm) ?? 0) * FRAME_STEP_TICKS;
  const height = (exactHundredths(extent.heightCm) ?? 0) * FRAME_STEP_TICKS;
  if (!isFrameSpan(width) || !isFrameSpan(height)) throw new DesignError('INVALID_LEGACY');

  const vertical = legacyPercentages(value.verticalDividers);
  const horizontal = legacyPercentages(value.horizontalDividers);
  return {
    schemaVersion: 1,
    extent: { widthTicks: width, heightTicks: height },
    verticalDividers: vertical.map(position => position / 100),
    horizontalDividers: horizontal.map(position => position / 100),
    verticalDividersTicks: vertical.map(position => legacyPosition(width, position)).sort((a, b) => a - b),
    horizontalDividersTicks: horizontal.map(position => legacyPosition(height, position)).sort((a, b) => a - b),
    measurements: {
      perimeterTicks: 2 * (width + height),
      dividerLengthTicks: vertical.length * height + horizontal.length * width,
      areaSquareTicks: BigInt(width) * BigInt(height),
      sectionCount: (vertical.length + 1) * (horizontal.length + 1),
    },
  };
}

function legacyPercentages(input: unknown): number[] {
  if (!Array.isArray(input) || input.length > 20) throw new DesignError('INVALID_LEGACY');
  const result = input.map(value => {
    const position = typeof value === 'number' ? exactHundredths(value) : undefined;
    if (position === undefined || position <= 0 || position >= 10_000) throw new DesignError('INVALID_LEGACY');
    return position;
  });
  if (new Set(result).size !== result.length) throw new DesignError('INVALID_LEGACY');
  return result;
}

function checkV2(value: JsonObject): void {
  keys(value, ['schemaVersion', 'unit', 'kind', 'extent', 'root', 'alignmentGroups'], ['profileSlot', 'glassMm', 'finish','profileSystem','workshopSystem']);
  if (value.workshopSystem !== undefined) {
    const roles = ['frame','divider','sash','sliding','bead'];
    const system = object(value.workshopSystem, ['name', ...roles], []);
    if (typeof system.name !== 'string' || !system.name.trim() || system.name.length > 48) invalid();
    for (const role of roles) {
      const p = object(system[role], ['code','shape'], ['face']);
      if (typeof p.code !== 'string' || !p.code.trim() || p.code.length > 48 ||
          !Number.isInteger(p.shape) || Number(p.shape)<1 || Number(p.shape)>12) invalid();
      if (p.face != null && (typeof p.face !== 'number' || !(p.face > 0 && p.face <= 1000))) invalid();
    }
  }
  if (value.profileSystem !== undefined && !['light','wide','pvc'].includes(value.profileSystem as string)) invalid();
  checkFinish(value.finish);
  if (value.profileSlot != null) {
    integer(value.profileSlot);
    if (Number(value.profileSlot) < 1 || Number(value.profileSlot) > 12) invalid();
  }
  if (value.glassMm != null && !GLASS_MM.some(mm => mm === value.glassMm)) invalid();
  if (value.unit !== 'mm' || !oneOf(value.kind, 'window', 'door')) invalid();
  const extent = object(value.extent, ['widthTicks', 'heightTicks']);
  integer(extent.widthTicks);
  integer(extent.heightTicks);
  checkSection(value.root, 1);
  for (const group of array(value.alignmentGroups)) {
    const groupValue = object(group, ['id', 'axis', 'source', 'dividerIds']);
    string(groupValue.id);
    axis(groupValue.axis);
    if (!oneOf(groupValue.source, 'manual', 'fullSpan')) invalid();
    array(groupValue.dividerIds).forEach(string);
  }
}

function checkSection(input: unknown, depth: number): void {
  const value = object(input);
  if (depth > MAX_SECTION_DEPTH) {
    throw new DesignError('LIMIT_EXCEEDED', typeof value.id === 'string' ? value.id : undefined);
  }
  string(value.id);
  if (Object.hasOwn(value, 'fixedSpan')) {
    const fixed = object(value.fixedSpan, [], ['x', 'y']);
    Object.values(fixed).forEach(integer);
  }

  if (value.kind === 'leaf') {
    keys(value, ['id', 'kind', 'assembly'], ['fixedSpan','finish']);
    checkFinish(value.finish);
    if (value.assembly !== null) checkAssembly(value.assembly);
  } else if (value.kind === 'split') {
    keys(value, ['id', 'kind', 'axis', 'dividers', 'children'], ['fixedSpan']);
    axis(value.axis);
    for (const divider of array(value.dividers)) {
      const dividerValue = object(divider, ['id', 'offsetTicks'], ['finish']);
      checkFinish(dividerValue.finish);
      string(dividerValue.id);
      integer(dividerValue.offsetTicks);
    }
    array(value.children).forEach(child => checkSection(child, depth + 1));
  } else {
    invalid();
  }
}

function checkAssembly(input: unknown): void {
  const value = object(input);
  string(value.id);
  switch (value.kind) {
    case 'fixed':
      keys(value, ['id', 'kind', 'panel']);
      checkPanel(value.panel, 'fixed');
      return;
    case 'swing':
      keys(value, ['id', 'kind', 'axis', 'panels'], ['foldSide']);
      if (value.foldSide !== undefined && !oneOf(value.foldSide, 'left', 'right')) invalid();
      break;
    case 'sliding':
      keys(value, ['id', 'kind', 'axis', 'panels', 'tracks']);
      for (const track of array(value.tracks)) string(object(track, ['id']).id);
      break;
    default:
      return invalid();
  }
  axis(value.axis);
  for (const placement of array(value.panels)) {
    const placementValue = object(placement, ['panel', 'startTicks', 'endTicks']);
    checkPanel(placementValue.panel, value.kind);
    integer(placementValue.startTicks);
    integer(placementValue.endTicks);
  }
}

function checkFinish(input: unknown): void {
  if (input == null) return;
  const finish = object(input, [], ['code', 'glassRef', 'colour', 'glass', 'tint', 'handle', 'mesh', 'shutter','profile','bead','finishName','extras']);
  for (const slot of [finish.profile,finish.bead]) {
    if (slot != null && (!Number.isInteger(slot) || Number(slot)<1 || Number(slot)>12)) invalid();
  }
  for (const key of ['code', 'glassRef', 'colour', 'tint', 'handle','finishName']) {
    const value = finish[key];
    if (value != null && (typeof value !== 'string' || value.length > 48)) invalid();
  }
  if (finish.extras != null && (!Array.isArray(finish.extras) || finish.extras.length > 64 ||
      finish.extras.some(v => typeof v !== 'string' || !v.trim() || v.length > 80))) invalid();
  for (const flag of [finish.mesh, finish.shutter]) {
    if (flag != null && typeof flag !== 'boolean') invalid();
  }
  if (finish.glass != null && (typeof finish.glass !== "number" || !Number.isFinite(finish.glass) || finish.glass <= 0 || finish.glass > 200)) invalid();
}

function checkPanel(input: unknown, assembly: 'fixed' | 'swing' | 'sliding'): void {
  const value = object(input);
  string(value.id);
  checkFinish(value.finish);
  switch (value.kind) {
    case 'fixed':
      keys(value, ['id', 'kind'], ['trackId', 'finish']);
      if (Object.hasOwn(value, 'trackId')) string(value.trackId);
      return;
    case 'hinged':
      keys(value, ['id', 'kind', 'hingeEdge', 'swing'], ['finish']);
      edge(value.hingeEdge);
      swing(value.swing);
      break;
    case 'tilt':
      keys(value, ['id', 'kind', 'pivotEdge', 'swing'], ['finish']);
      edge(value.pivotEdge);
      swing(value.swing);
      break;
    case 'tiltTurn':
      keys(value, ['id', 'kind', 'hingeEdge', 'tiltPivotEdge', 'turnSwing', 'tiltSwing'], ['finish']);
      edge(value.hingeEdge);
      edge(value.tiltPivotEdge);
      swing(value.turnSwing);
      swing(value.tiltSwing);
      break;
    case 'sliding':
      keys(value, ['id', 'kind', 'trackId', 'direction'], ['finish']);
      string(value.trackId);
      if (!oneOf(value.direction, 'positive', 'negative', 'both')) invalid();
      break;
    default:
      return invalid();
  }
  if (assembly === 'fixed' || (assembly === 'sliding') !== (value.kind === 'sliding')) {
    throw new DesignError('INVALID_ASSEMBLY', value.id as string);
  }
}

function object(input: unknown, required?: readonly string[], optional?: readonly string[]): JsonObject {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return invalid();
  const value = input as JsonObject;
  if (required) keys(value, required, optional);
  return value;
}

function keys(value: JsonObject, required: readonly string[], optional: readonly string[] = []): void {
  if (required.some(key => !Object.hasOwn(value, key)) ||
      Object.keys(value).some(key => !required.includes(key) && !optional.includes(key))) invalid();
}

function array(input: unknown): unknown[] {
  return Array.isArray(input) ? input : invalid();
}

function integer(input: unknown): void {
  if (!Number.isSafeInteger(input)) invalid();
}

function string(input: unknown): asserts input is string {
  if (typeof input !== 'string') invalid();
}

function axis(input: unknown): void {
  if (!oneOf(input, 'x', 'y')) invalid();
}

function edge(input: unknown): void {
  if (!oneOf(input, 'left', 'right', 'top', 'bottom')) invalid();
}

function swing(input: unknown): void {
  if (!oneOf(input, 'inward', 'outward')) invalid();
}

function oneOf(input: unknown, ...values: string[]): boolean {
  return typeof input === 'string' && values.includes(input);
}

function invalid(): never {
  throw new DesignError('INVALID_CONTRACT');
}

function checkV2Tokens(json: string): void {
  // JSON.parse can discard duplicate keys and round a fractional token before validation.
  const objects: Set<string>[] = [];
  let property = "";
  const tokens = json.matchAll(/("(?:[^"\\]|\\.)*")(\s*:)?|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}]/g);
  for (const [token, quoted, colon] of tokens) {
    if (token === '{') {
      objects.push(new Set());
    } else if (token === '}') {
      objects.pop();
    } else if (quoted) {
      if (colon) {
        const name: string = JSON.parse(quoted);
        const names = objects.at(-1)!;
        if (names.has(name)) invalid();
        names.add(name);
        property = name;
      }
    } else if (property !== "glass" && property !== "face" && /[.eE]/.test(token)) {
      invalid();
    }
  }
}

function checkJsonSize(json: string): void {
  if (json.length > MAX_JSON_BYTES) throw new DesignError('LIMIT_EXCEEDED');
  let bytes = 0;
  for (const character of json) {
    const point = character.codePointAt(0)!;
    bytes += point < 0x80 ? 1 : point < 0x800 ? 2 : point < 0x10000 ? 3 : 4;
    if (bytes > MAX_JSON_BYTES) throw new DesignError('LIMIT_EXCEEDED');
  }
}
