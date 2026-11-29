import { DesignError, registerId } from '../model/design-error';
import { MAX_SECTION_DEPTH, MAX_SECTIONS } from '../model/design-v2';
import type { Axis, DesignV2, Extent, Id, Section, Ticks } from '../model/design-v2';
import { isFrameSpan } from './units';

export interface Bounds extends Extent {
  readonly leftTicks: Ticks;
  readonly topTicks: Ticks;
}

export interface SectionGeometry {
  readonly id: Id;
  readonly bounds: Bounds;
  readonly kind: Section['kind'];
}

export interface DividerGeometry {
  readonly id: Id;
  readonly sectionId: Id;
  readonly axis: Axis;
  readonly coordinateTicks: Ticks;
  readonly startTicks: Ticks;
  readonly endTicks: Ticks;
}

export interface NominalMeasurements {
  readonly perimeterTicks: Ticks;
  readonly dividerLengthTicks: Ticks;
  readonly areaSquareTicks: bigint;
  readonly sectionCount: number;
}

export interface LayoutGeometry extends NominalMeasurements {
  readonly sections: readonly SectionGeometry[];
  readonly dividers: readonly DividerGeometry[];
}

export function spanOn(extent: Extent, axis: Axis): Ticks {
  return axis === 'x' ? extent.widthTicks : extent.heightTicks;
}

/** Derives nominal geometry and checks the integrity of the structural partitions. */
export function deriveLayout({ extent, root }: DesignV2): LayoutGeometry {
  const { widthTicks, heightTicks } = extent;
  if (!isFrameSpan(widthTicks) || !isFrameSpan(heightTicks)) throw new DesignError('INVALID_FRAME');

  const sections: SectionGeometry[] = [];
  const dividers: DividerGeometry[] = [];
  const ids = new Set<Id>();
  let sectionCount = 0;

  function visit(section: Section, bounds: Bounds, depth: number): void {
    if (depth > MAX_SECTION_DEPTH || sections.length >= MAX_SECTIONS) {
      throw new DesignError('LIMIT_EXCEEDED', section.id);
    }
    registerId(ids, section.id);
    sections.push({ id: section.id, bounds, kind: section.kind });

    const fixed = section.fixedSpan;
    if ((fixed?.x !== undefined && fixed.x !== bounds.widthTicks) ||
        (fixed?.y !== undefined && fixed.y !== bounds.heightTicks)) {
      throw new DesignError('INVALID_FIXED_SPAN', section.id);
    }
    if (section.kind === 'leaf') {
      sectionCount++;
      return;
    }
    if (section.axis !== 'x' && section.axis !== 'y') throw new DesignError('INVALID_CONTRACT');
    if (section.dividers.length === 0 || section.children.length !== section.dividers.length + 1) {
      throw new DesignError('INVALID_SPLIT', section.id);
    }
    if (section.children.length > MAX_SECTIONS - sections.length) {
      throw new DesignError('LIMIT_EXCEEDED', section.id);
    }

    const { axis } = section;
    const vertical = axis === 'x';
    const span = spanOn(bounds, axis);
    const origin = vertical ? bounds.leftTicks : bounds.topTicks;
    const startTicks = vertical ? bounds.topTicks : bounds.leftTicks;
    const endTicks = startTicks + (vertical ? bounds.heightTicks : bounds.widthTicks);
    let previous = 0;

    for (const divider of section.dividers) {
      registerId(ids, divider.id);
      if (!Number.isSafeInteger(divider.offsetTicks) || divider.offsetTicks <= previous || divider.offsetTicks >= span) {
        throw new DesignError('INVALID_DIVIDER', divider.id);
      }
      dividers.push({
        id: divider.id, sectionId: section.id, axis, coordinateTicks: origin + divider.offsetTicks, startTicks, endTicks,
      });
      previous = divider.offsetTicks;
    }

    previous = 0;
    section.children.forEach((child, index) => {
      const next = section.dividers[index]?.offsetTicks ?? span;
      const childBounds = vertical
        ? { ...bounds, leftTicks: origin + previous, widthTicks: next - previous }
        : { ...bounds, topTicks: origin + previous, heightTicks: next - previous };
      visit(child, childBounds, depth + 1);
      previous = next;
    });
  }

  visit(root, { leftTicks: 0, topTicks: 0, widthTicks, heightTicks }, 1);

  return {
    sections,
    dividers,
    sectionCount,
    perimeterTicks: 2 * (widthTicks + heightTicks),
    dividerLengthTicks: dividers.reduce((total, divider) => total + divider.endTicks - divider.startTicks, 0),
    areaSquareTicks: BigInt(widthTicks) * BigInt(heightTicks),
  };
}
