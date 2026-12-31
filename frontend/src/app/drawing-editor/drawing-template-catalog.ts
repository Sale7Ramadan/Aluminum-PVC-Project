// الهدف: تعريف قوالب البداية الهندسية وأسمائها العربية وإصداراتها.
// Purpose: Define the built-in starter designs, Arabic display names, and revisions.

import { TICKS_PER_CM } from '../../drawing-engine/geometry/units';
import type { DesignV2, Ticks } from '../../drawing-engine/model/design-v2';

export interface DrawingTemplateDefinition {
  readonly templateId: string;
  readonly templateRevision: number;
  readonly kind: 'builtIn' | 'custom';
  readonly category?: string;
  readonly name: string;
  readonly design: DesignV2;
}

const cm = (value: number): Ticks => value * TICKS_PER_CM;

export const BUILT_IN_DRAWING_TEMPLATES: readonly DrawingTemplateDefinition[] = [
  {
    templateId: 'sliding-window', templateRevision: 1, kind: 'builtIn', name: 'شباك سحّاب بدرفتين',
    design: {
      schemaVersion: 2, unit: 'mm', kind: 'window',
      extent: { widthTicks: cm(140), heightTicks: cm(120) },
      root: {
        id: 'sliding-frame', kind: 'leaf',
        assembly: {
          id: 'sliding-assembly', kind: 'sliding', axis: 'x',
          tracks: [{ id: 'sliding-front' }, { id: 'sliding-back' }],
          panels: [
            {
              startTicks: 0, endTicks: cm(75),
              panel: { id: 'sliding-left', kind: 'sliding', trackId: 'sliding-front', direction: 'positive' },
            },
            {
              startTicks: cm(65), endTicks: cm(140),
              panel: { id: 'sliding-right', kind: 'sliding', trackId: 'sliding-back', direction: 'negative' },
            },
          ],
        },
      },
      alignmentGroups: [],
    },
  },
  {
    templateId: 'hinged-fixed-window', templateRevision: 1, kind: 'builtIn', name: 'شباك مفصلي مع لوح ثابت',
    design: {
      schemaVersion: 2, unit: 'mm', kind: 'window',
      extent: { widthTicks: cm(120), heightTicks: cm(110) },
      root: {
        id: 'mixed-frame', kind: 'leaf',
        assembly: {
          id: 'mixed-assembly', kind: 'swing', axis: 'x',
          panels: [
            { startTicks: 0, endTicks: cm(40), panel: { id: 'mixed-fixed', kind: 'fixed' } },
            {
              startTicks: cm(40), endTicks: cm(120),
              panel: { id: 'mixed-hinged', kind: 'hinged', hingeEdge: 'right', swing: 'inward' },
            },
          ],
        },
      },
      alignmentGroups: [],
    },
  },
  {
    templateId: 'hinged-door', templateRevision: 1, kind: 'builtIn', name: 'باب مفصلي',
    design: {
      schemaVersion: 2, unit: 'mm', kind: 'door',
      extent: { widthTicks: cm(90), heightTicks: cm(210) },
      root: {
        id: 'door-frame', kind: 'leaf',
        assembly: {
          id: 'door-assembly', kind: 'swing', axis: 'x',
          panels: [{
            startTicks: 0, endTicks: cm(90),
            panel: { id: 'door-sash', kind: 'hinged', hingeEdge: 'left', swing: 'inward' },
          }],
        },
      },
      alignmentGroups: [],
    },
  },
  {
    templateId: 'double-door', templateRevision: 1, kind: 'builtIn', name: 'باب بدرفتين',
    design: {
      schemaVersion: 2, unit: 'mm', kind: 'door',
      extent: { widthTicks: cm(180), heightTicks: cm(210) },
      root: {
        id: 'entry', kind: 'leaf', assembly: {
          id: 'pair', kind: 'swing', axis: 'x', panels: [
            { startTicks: 0, endTicks: cm(90), panel: { id: 'left', kind: 'hinged', hingeEdge: 'left', swing: 'inward' } },
            { startTicks: cm(90), endTicks: cm(180), panel: { id: 'right', kind: 'hinged', hingeEdge: 'right', swing: 'inward' } },
          ],
        },
      },
      alignmentGroups: [],
    },
  },
];
