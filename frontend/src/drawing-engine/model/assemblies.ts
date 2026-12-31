import type { Axis, Id, Ticks, Finish } from './design-v2';

type Edge = 'left' | 'right' | 'top' | 'bottom';
type Swing = 'inward' | 'outward';

export type FixedPanel = { readonly finish?: Finish; readonly id: Id; readonly kind: 'fixed'; readonly trackId?: Id };
export type HingedSash = { readonly finish?: Finish; readonly id: Id; readonly kind: 'hinged'; readonly hingeEdge: Edge; readonly swing: Swing };
export type TiltSash = { readonly finish?: Finish; readonly id: Id; readonly kind: 'tilt'; readonly pivotEdge: Edge; readonly swing: Swing };
export type TiltTurnSash = {
  readonly finish?: Finish;
  readonly id: Id;
  readonly kind: 'tiltTurn';
  readonly hingeEdge: Edge;
  readonly tiltPivotEdge: Edge;
  readonly turnSwing: Swing;
  readonly tiltSwing: Swing;
};
export type SlidingSash = {
  readonly finish?: Finish;
  readonly id: Id;
  readonly kind: 'sliding';
  readonly trackId: Id;
  readonly direction: 'negative' | 'positive' | 'both';
};

export type SwingPanel = FixedPanel | HingedSash | TiltSash | TiltTurnSash;
export type SlidingPanel = FixedPanel | SlidingSash;
export type Panel = SwingPanel | SlidingSash;

export interface PanelPlacement<P extends Panel> {
  readonly panel: P;
  readonly startTicks: Ticks;
  readonly endTicks: Ticks;
}

export type Assembly = { readonly id: Id } & (
  | { readonly kind: 'fixed'; readonly panel: FixedPanel }
  | { readonly kind: 'swing'; readonly foldSide?: 'left' | 'right'; readonly axis: Axis; readonly panels: readonly PanelPlacement<SwingPanel>[] }
  | {
    readonly kind: 'sliding';
    readonly axis: Axis;
    readonly tracks: readonly { readonly id: Id }[];
    readonly panels: readonly PanelPlacement<SlidingPanel>[];
  }
);
