// الهدف: إدارة إيماءات إزاحة العرض والتكبير بإصبعين بعيداً عن سحب القواطع.
// Purpose: Track viewport pan and pinch gestures independently of divider dragging.

import { reframeViewport } from './drawing-viewport';
import type { DrawingViewport, ViewportPoint, ViewportSize } from './drawing-viewport';

export class DrawingViewportGestures {
  private readonly points = new Map<number, ViewportPoint>();
  private device = '';
  private mode: 'pan' | 'pinch' | null = null;

  get active(): boolean {
    return this.mode !== null;
  }

  get capturedIds(): readonly number[] {
    return this.active ? [...this.points.keys()] : [];
  }

  owns(id: number): boolean {
    return this.active && this.points.has(id);
  }

  begin(id: number, point: ViewportPoint, device: string, pan: boolean): boolean {
    if (this.points.size >= 2 || (this.points.size && this.device !== device)) return false;
    this.device = device;
    this.points.set(id, point);
    if (device === 'touch' && this.points.size === 2) this.mode = 'pinch';
    else if (pan && !this.mode) this.mode = 'pan';
    return this.owns(id);
  }

  move(id: number, point: ViewportPoint, size: ViewportSize, view: DrawingViewport): DrawingViewport {
    if (!this.points.has(id)) return view;
    const before = this.sample();
    this.points.set(id, point);
    const after = this.sample();
    if (!this.mode || (this.mode === 'pinch' && this.points.size < 2)) return view;

    const ratio = before.distance > 0 && after.distance > 0 ? after.distance / before.distance : 1;
    const fraction = ({ x, y }: ViewportPoint) => ({ x: x / size.width, y: y / size.height });
    return reframeViewport(view, view.zoom * ratio, fraction(before.center), fraction(after.center));
  }

  end(id: number): void {
    this.points.delete(id);
    if (this.points.size === 0) this.mode = null;
  }

  reset(): readonly number[] {
    const ids = this.capturedIds;
    this.points.clear();
    this.mode = null;
    return ids;
  }

  private sample() {
    const [first, second] = this.points.values();
    if (!second) return { center: first, distance: 0 };
    return {
      center: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
      distance: Math.hypot(first.x - second.x, first.y - second.y),
    };
  }
}
