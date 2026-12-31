// الهدف: تعريف تكوينات مكتبة القطع وأسمائها ومعرّفاتها من دون ربطها بقياس خانة معيّنة.
// Purpose: Define assembly library entries, names, and identifiers independently of section dimensions.

import type { DrawingAssemblyPresetConfiguration } from './drawing-assembly-edit';

export interface DrawingAssemblyPreset {
  readonly id: string;
  readonly name: string;
  readonly configuration: DrawingAssemblyPresetConfiguration;
}

export const BUILT_IN_ASSEMBLY_PRESETS: readonly DrawingAssemblyPreset[] = [
  { id: 'fixed-glass', name: 'لوح زجاج ثابت', configuration: { kind: 'fixed' } },
  { id: 'hinged-sash', name: 'مفصل يسار', configuration: { kind: 'hinged', hingeEdge: 'left', swing: 'inward' } },
  { id: 'two-sash-slider', name: 'سحّاب مزدوج', configuration: { kind: 'sliding' } },
  { id: 'hinged-right', name: 'مفصل يمين', configuration: { kind: 'hinged', hingeEdge: 'right', swing: 'inward' } },
  { id: 'tilt-bottom', name: 'قلّاب', configuration: { kind: 'tilt', pivotEdge: 'bottom', swing: 'inward' } },
  { id: 'tilt-turn', name: 'فتح وميل', configuration: { kind: 'tiltTurn', hingeEdge: 'left', tiltPivotEdge: 'bottom', turnSwing: 'inward', tiltSwing: 'inward' } },
  { id: 'slider-3', name: 'سحّاب ثلاثي', configuration: { kind: 'sliding', count: 3 } },
  { id: 'slider-4', name: 'سحّاب رباعي', configuration: { kind: 'sliding', count: 4 } },
  { id: 'paired', name: 'درفتان مفصليتان', configuration: { kind: 'pair', fixedLeft: false } },
  { id: 'mixed', name: 'ثابت ومفصلي', configuration: { kind: 'pair', fixedLeft: true } },
  { id: 'out-left', name: 'يسار للخارج', configuration: { kind: 'hinged', hingeEdge: 'left', swing: 'outward' } },
  { id: 'out-right', name: 'يمين للخارج', configuration: { kind: 'hinged', hingeEdge: 'right', swing: 'outward' } },
  { id: 'folding', name: 'أكورديون', configuration: { kind: 'folding' } },
];
