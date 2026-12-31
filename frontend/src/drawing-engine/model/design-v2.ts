import type { Assembly } from './assemblies';

export type Id = string;
export type Axis = 'x' | 'y';
export type Ticks = number;

export const MAX_SECTION_DEPTH = 16;
export const MAX_SECTIONS = 256;
export const MAX_ALIGNMENT_GROUPS = 64;
export const MAX_JSON_BYTES = 256 * 1024;

export interface Extent {
  readonly widthTicks: Ticks;
  readonly heightTicks: Ticks;
}

export interface ProfileSnapshot {
  code: string;
  shape: number;
  face: number | null;
}
export interface SystemSnapshot {
  name: string;
  frame: ProfileSnapshot;
  divider: ProfileSnapshot;
  sash: ProfileSnapshot;
  sliding: ProfileSnapshot;
  bead: ProfileSnapshot;
}

export interface Finish {
  readonly profile?: number;
  readonly bead?: number;
  readonly code?: string;
  readonly finishName?: string;
  readonly extras?: readonly string[];
  readonly glassRef?: string;
  readonly colour?: string;
  readonly glass?: number;
  readonly tint?: string;
  readonly handle?: string;
  readonly mesh?: boolean;
  readonly shutter?: boolean;
}

export interface Divider {
  readonly finish?: Finish;
  readonly id: Id;
  readonly offsetTicks: Ticks;
}

export interface AlignmentGroup {
  readonly id: Id;
  readonly axis: Axis;
  readonly dividerIds: readonly Id[];
  readonly source: 'manual' | 'fullSpan';
}

type SectionBase = {
  readonly id: Id;
  readonly fixedSpan?: { readonly x?: Ticks; readonly y?: Ticks };
};

export type SplitSection = SectionBase & {
  readonly kind: 'split';
  readonly axis: Axis;
  readonly dividers: readonly Divider[];
  readonly children: readonly Section[];
};

export type LeafSection = SectionBase & {
  readonly finish?: Finish;
  readonly kind: 'leaf';
  readonly assembly: Assembly | null;
};

export type Section = SplitSection | LeafSection;

export const GLASS_MM = [6, 8, 12, 20, 24, 40, 10] as const;

export interface DesignV2 {
  readonly finish?: Finish;
  readonly workshopSystem?: SystemSnapshot;
  readonly profileSystem?: 'light' | 'wide' | 'pvc';
  readonly profileSlot?: number;
  readonly glassMm?: typeof GLASS_MM[number];
  readonly schemaVersion: 2;
  readonly unit: 'mm';
  readonly kind: 'window' | 'door';
  readonly extent: Extent;
  readonly root: Section;
  readonly alignmentGroups: readonly AlignmentGroup[];
}
