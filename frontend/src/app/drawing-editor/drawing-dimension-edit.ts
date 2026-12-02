// الهدف: ربط حقول القياس الرقمية بأوامر الهندسة في M2 وتفسير حالات الرفض بالعربية.
// Purpose: Route numeric dimension fields to M2 commands and explain rejections in Arabic.

import { isFrameSpan } from '../../drawing-engine/geometry/units';
import type { Axis, DesignV2 } from '../../drawing-engine/model/design-v2';
import { moveDivider } from '../../drawing-engine/operations/move-divider';
import { resizeFrame } from '../../drawing-engine/operations/resize-frame';
import { resizeSection } from '../../drawing-engine/operations/resize-section';
import { sectionsIn } from '../../drawing-engine/model/section-tree';
import { drawingConstraintFeedback, framePrecisionMessage } from './drawing-constraint-feedback';
import { measureInputMessages, parseDrawingMeasurement } from './drawing-measure-input';
import type { DrawingSelection } from './drawing-selection';

export type DrawingDimensionField = 'width' | 'height' | 'position';

export interface DrawingDimensionEdit {
  readonly target: DrawingSelection;
  readonly field: DrawingDimensionField;
  readonly text: string;
}

type DimensionEditResult =
  | { readonly kind: 'applied'; readonly design: DesignV2 }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'rejected'; readonly message: string };

export function applyDrawingDimension(design: DesignV2, { target, field, text }: DrawingDimensionEdit): DimensionEditResult {
  if ((target.kind === 'divider') !== (field === 'position') ||
      (target.kind === 'frame' && target.id !== design.root.id)) {
    return { kind: 'rejected', message: 'حقل القياس غير متاح لهذا العنصر.' };
  }

  const measurement = parseDrawingMeasurement(text);
  if (measurement.kind === 'invalid') return { kind: 'rejected', message: measureInputMessages[measurement.reason] };
  const { ticks } = measurement;

  if (target.kind === 'frame' && !isFrameSpan(ticks)) {
    return { kind: 'rejected', message: framePrecisionMessage };
  }

  const axis: Axis = field === 'width' ? 'x' : 'y';
  const result = target.kind === 'divider'
    ? moveDivider(design, { dividerId: target.id, atTicks: ticks })
    : target.kind === 'section'
      ? resizeSection(design, { sectionId: target.id, axis, spanTicks: ticks })
      : resizeFrame(design, { ...design.extent, [field === 'width' ? 'widthTicks' : 'heightTicks']: ticks });
  if (result.kind !== 'rejected') return result;
  if (target.kind === 'divider') {
    const split = [...sectionsIn(design.root)].find(section =>
      section.kind === 'split' && section.dividers.some(divider => divider.id === target.id));
    return { kind: 'rejected', message: drawingConstraintFeedback(
      result.error, design, split?.kind === 'split' ? split.axis : undefined, 'position',
    ) };
  }
  return { kind: 'rejected', message: drawingConstraintFeedback(result.error, design, axis, 'dimension') };
}
