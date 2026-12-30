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
];
