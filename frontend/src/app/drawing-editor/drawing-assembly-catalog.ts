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
  { id: 'hinged-sash', name: 'درفة مفصلية', configuration: { kind: 'hinged', hingeEdge: 'left', swing: 'inward' } },
  { id: 'two-sash-slider', name: 'تجميعة سحّابة بدرفتين', configuration: { kind: 'sliding' } },
];
