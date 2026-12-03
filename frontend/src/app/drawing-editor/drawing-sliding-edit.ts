// الهدف: تجهيز مواضع ألواح السحّاب ومساراته من المسودة وقراءة التجميعات الموجودة بدقّتها.
// Purpose: Convert sliding tracks and closed panel positions between the editor draft and the exact model.

import type { Assembly, PanelPlacement, SlidingPanel, SlidingSash } from '../../drawing-engine/model/assemblies';
import type { Axis, Id, Ticks } from '../../drawing-engine/model/design-v2';
import { centimetres, measureInputMessages, parseDrawingMeasurement } from './drawing-measure-input';

export type SlidingAssembly = Extract<Assembly, { kind: 'sliding' }>;
type SlidingDirection = SlidingSash['direction'];

interface SlidingTrackDraft {
  readonly key: Id;
  readonly id?: Id;
}

export interface SlidingPanelDraft {
  readonly key: Id;
  readonly id?: Id;
  readonly kind: 'sliding' | 'fixed';
  readonly trackKey: Id | null;
  readonly direction: SlidingDirection;
  readonly start: string;
  readonly end: string;
}

export interface SlidingDraft {
  readonly axis: Axis;
  readonly tracks: readonly SlidingTrackDraft[];
  readonly panels: readonly SlidingPanelDraft[];
}

type SlidingBuild =
  | { readonly kind: 'prepared'; readonly assembly: SlidingAssembly; readonly panelNumbers: ReadonlyMap<Id, number> }
  | { readonly kind: 'rejected'; readonly message: string };

export function readSlidingDraft(assembly: SlidingAssembly): SlidingDraft {
  return {
    axis: assembly.axis,
    tracks: assembly.tracks.map(({ id }) => ({ key: id, id })),
    panels: assembly.panels.map(({ panel, startTicks, endTicks }) => ({
      key: panel.id, id: panel.id, kind: panel.kind, trackKey: panel.trackId ?? null,
      direction: panel.kind === 'sliding' ? panel.direction : 'both',
      start: centimetres(startTicks, true), end: centimetres(endTicks, true),
    })),
  };
}

export function startSlidingDraft(span: Ticks): SlidingDraft {
  const first: SlidingTrackDraft = { key: 'track-1' };
  const second: SlidingTrackDraft = { key: 'track-2' };
  const end = centimetres(span, true);
  const middle = centimetres(Math.ceil(span / 2), true);
  const panel: SlidingPanelDraft = {
    key: 'panel-1', kind: 'sliding', trackKey: first.key, direction: 'positive', start: '0', end: middle,
  };
  if (span < 2) return { axis: 'x', tracks: [first], panels: [{ ...panel, end }] };
  return {
    axis: 'x', tracks: [first, second],
    panels: [panel, { key: 'panel-2', kind: 'sliding', trackKey: second.key, direction: 'negative', start: middle, end }],
  };
}

export function prepareSlidingAssembly(draft: SlidingDraft, id: Id, allocate: () => Id): SlidingBuild {
  if (!draft.tracks.length) return rejected('أضف مساراً واحداً على الأقل للسحّاب.');
  if (!draft.panels.some(panel => panel.kind === 'sliding')) return rejected('أضف ضلفة متحرّكة واحدة على الأقل.');
  const ids = new Map(draft.tracks.map(track => [track.key, track.id ?? allocate()]));
  const tracks = draft.tracks.map(track => ({ id: ids.get(track.key)! }));
  const panels: PanelPlacement<SlidingPanel>[] = [];
  const panelNumbers = new Map<Id, number>();
  for (const [index, item] of draft.panels.entries()) {
    const number = index + 1;
    const start = parseDrawingMeasurement(item.start, { allowZero: true });
    if (start.kind === 'invalid') return rejected(positionMessage(number, 'بداية', start.reason));
    const end = parseDrawingMeasurement(item.end);
    if (end.kind === 'invalid') return rejected(positionMessage(number, 'نهاية', end.reason));
    const trackId = item.trackKey === null ? undefined : ids.get(item.trackKey);
    if ((item.trackKey !== null || item.kind === 'sliding') && trackId === undefined) {
      return rejected(`اختار مساراً موجوداً للوح ${number}.`);
    }

    const panelId = item.id ?? allocate();
    const panel: SlidingPanel = item.kind === 'fixed'
      ? { kind: 'fixed', id: panelId, ...(trackId !== undefined ? { trackId } : {}) }
      : { kind: 'sliding', id: panelId, trackId: trackId!, direction: item.direction };
    panels.push({ startTicks: start.ticks, endTicks: end.ticks, panel });
    panelNumbers.set(panelId, number);
  }
  // V2 lists panels in physical order. Positions and track depth remain independent.
  panels.sort((first, second) => first.startTicks - second.startTicks);
  return { kind: 'prepared', assembly: { kind: 'sliding', id, axis: draft.axis, tracks, panels }, panelNumbers };
}

export function slidingAssemblyRejection(id: Id | undefined, panelNumbers: ReadonlyMap<Id, number>): string {
  const number = id === undefined ? undefined : panelNumbers.get(id);
  const subject = number === undefined ? 'راجع مواضع الألواح.' : `راجع بداية ونهاية اللوح ${number} ومساره.`;
  return `${subject} لازم الألواح تغطّي الخانة بالكامل، ويكون كل لوح ضمن حدودها، وما يتداخل لوحان على نفس المسار.`;
}

function positionMessage(number: number, edge: 'بداية' | 'نهاية', reason: keyof typeof measureInputMessages): string {
  const note = reason === 'range' ? 'حطّ الموضع ضمن حدود الخانة.' : measureInputMessages[reason];
  return `${edge} اللوح ${number}. ${note}`;
}

function rejected(message: string): SlidingBuild {
  return { kind: 'rejected', message };
}
