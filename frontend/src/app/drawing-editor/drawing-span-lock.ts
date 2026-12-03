// الهدف: تثبيت القياس الهندسي الحالي أو تحريره من دون تحويله إلى قيمة عرض مقرّبة.
// Purpose: Lock or release the current engine measurement without using rounded display values.

import { deriveLayout, spanOn } from '../../drawing-engine/geometry/derive-layout';
import type { Axis, DesignV2 } from '../../drawing-engine/model/design-v2';
import { setFixedSpan } from '../../drawing-engine/operations/set-fixed-span';
import { drawingConstraintFeedback } from './drawing-constraint-feedback';
import type { DrawingDimensionField } from './drawing-dimension-edit';
import type { DrawingSelection } from './drawing-selection';

export type DrawingSpanField = Exclude<DrawingDimensionField, 'position'>;

export interface DrawingSpanLockEdit {
  readonly target: DrawingSelection;
  readonly field: DrawingSpanField;
  readonly locked: boolean;
}

export function applyDrawingSpanLock(design: DesignV2, { target, field, locked }: DrawingSpanLockEdit) {
  const rejected = { kind: 'rejected', message: 'هالقياس غير متاح للتثبيت.' } as const;
  if ((field !== 'width' && field !== 'height') || target.kind === 'divider' ||
      (target.kind === 'frame' && target.id !== design.root.id)) return rejected;

  const section = deriveLayout(design).sections.find(item => item.id === target.id);
  if (!section) return rejected;
  const axis: Axis = field === 'width' ? 'x' : 'y';
  const spanTicks = locked ? spanOn(section.bounds, axis) : null;
  const result = setFixedSpan(design, { sectionId: section.id, axis, spanTicks });
  if (result.kind !== 'rejected') return result;
  return { kind: 'rejected', message: drawingConstraintFeedback(result.error, design, axis, 'dimension') } as const;
}
