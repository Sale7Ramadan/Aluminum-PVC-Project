// الهدف: تحديد العنصر تحت المؤشر وحساب حدود إبراز التحديد من إحداثيات العرض.
// Purpose: Resolve pointer hits and selection outlines using projected drawing coordinates.

import type { Id } from '../../drawing-engine/model/design-v2';
import type { DrawingBox } from './drawing-opening-view-model';

type SelectionKind = 'frame' | 'section' | 'divider';
export interface DrawingSelection {
  readonly kind: SelectionKind;
  readonly id: Id;
}

type Frame = DrawingBox & { readonly profile: number };
type Section = DrawingBox & { readonly id: Id };
type Divider = { readonly id: Id; readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number; readonly profile: number };
type FrameTarget = Frame & { readonly kind: 'frame'; readonly id: Id };
type SectionTarget = Section & { readonly kind: 'section' };
type DividerTarget = Divider & { readonly kind: 'divider' };
export type DrawingTarget = FrameTarget | SectionTarget | DividerTarget;

interface DrawingTargets {
  readonly frame: FrameTarget;
  readonly sections: readonly SectionTarget[];
  readonly dividers: readonly DividerTarget[];
}

export interface DrawingPointer {
  readonly x: number;
  readonly y: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly coarse: boolean;
}

export function createDrawingTargets(rootId: Id, frame: Frame, sections: readonly Section[], dividers: readonly Divider[]): DrawingTargets {
  return {
    frame: { ...frame, kind: 'frame', id: rootId },
    sections: sections.map(({ id, x, y, width, height }) => ({ kind: 'section', id, x, y, width, height })),
    dividers: dividers.map(divider => ({ ...divider, kind: 'divider' })),
  };
}

export function sameDrawingSelection(left: DrawingSelection | null, right: DrawingSelection | null): boolean {
  return left?.kind === right?.kind && left?.id === right?.id;
}

export function findDrawingTarget(targets: DrawingTargets, selection: DrawingSelection | null): DrawingTarget | null {
  if (!selection) return null;
  if (selection.kind === 'frame') return selection.id === targets.frame.id ? targets.frame : null;
  const items = selection.kind === 'section' ? targets.sections : targets.dividers;
  return items.find(item => item.id === selection.id) ?? null;
}

function contains(box: DrawingBox, { x, y }: DrawingPointer, margin = 0): boolean {
  return x >= box.x - margin && x <= box.x + box.width + margin &&
    y >= box.y - margin && y <= box.y + box.height + margin;
}

interface DividerHit {
  readonly divider: DividerTarget;
  readonly distance: number;
  readonly length: number;
  readonly painted: boolean;
}

function isCloser(candidate: DividerHit, previous: DividerHit | null): boolean {
  if (!previous || candidate.painted !== previous.painted) return !previous || candidate.painted;
  if (Math.abs(candidate.distance - previous.distance) > 1e-8) return candidate.distance < previous.distance;
  if (Math.abs(candidate.length - previous.length) > 1e-8) return candidate.length > previous.length;
  return candidate.divider.id < previous.divider.id;
}

export function resolveDrawingHit(targets: DrawingTargets, pointer: DrawingPointer): DrawingSelection | null {
  const { frame, sections, dividers } = targets;
  if (!contains(frame, pointer)) {
    return contains(frame, pointer, frame.profile) ? { kind: 'frame', id: frame.id } : null;
  }

  const section = sections.find(section => contains(section, pointer));
  const radiusPx = pointer.coarse ? 22 : 7;
  let best: DividerHit | null = null;
  for (const divider of dividers) {
    const vertical = divider.x1 === divider.x2;
    const along = vertical ? pointer.y : pointer.x;
    const start = vertical ? divider.y1 : divider.x1;
    const end = vertical ? divider.y2 : divider.x2;
    if (along < start || along > end) continue;

    const scale = vertical ? pointer.scaleX : pointer.scaleY;
    const offset = Math.abs(vertical ? pointer.x - divider.x1 : pointer.y - divider.y1);
    const painted = offset <= divider.profile / 2;
    // Reserve the center of a narrow section for direct selection on either pointer type.
    const span = section ? (vertical ? section.width : section.height) : 0;
    const distance = offset * scale;
    if (!painted && distance > Math.min(radiusPx, span * scale / 3)) continue;
    const candidate = {
      divider, distance, painted, length: (end - start) * (vertical ? pointer.scaleY : pointer.scaleX),
    };
    if (isCloser(candidate, best)) best = candidate;
  }

  if (best) return { kind: 'divider', id: best.divider.id };
  return section ? { kind: 'section', id: section.id } : null;
}
