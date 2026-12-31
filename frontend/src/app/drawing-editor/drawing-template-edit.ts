// الهدف: تجهيز نسخة مستقلة من القالب والتحقق منها قبل استبدال المخطّط.
// Purpose: Prepare and validate an independent template copy before replacing the drawing.

import { validateDesign } from '../../drawing-engine/constraints/validate-design';
import type { LayoutGeometry } from '../../drawing-engine/geometry/derive-layout';
import { DesignError, registerId } from '../../drawing-engine/model/design-error';
import type { DesignV2, Id } from '../../drawing-engine/model/design-v2';
import { sectionElementIds } from '../../drawing-engine/model/section-tree';
import { copyDesignWithNewIds } from '../../drawing-engine/operations/copy-section';
import type { DrawingTemplateDefinition } from './drawing-template-catalog';

export interface DrawingTemplateCommit {
  readonly base: DesignV2;
  readonly design: DesignV2;
}

type DrawingTemplateReview =
  | { readonly kind: 'ready'; readonly commit: DrawingTemplateCommit; readonly geometry: LayoutGeometry;
    readonly needsConfirmation: boolean }
  | { readonly kind: 'rejected'; readonly message: string };

export function reviewDrawingTemplate(
  current: DesignV2, template: DrawingTemplateDefinition, createId: () => Id = createTemplateId,
): DrawingTemplateReview {
  try {
    const source = template.design;
    validateDesign(source);
    const originalIds = drawingIds(source);
    const used = new Set([...drawingIds(current), ...originalIds]);
    const ids = new Map<Id, Id>();
    for (const original of originalIds) {
      const next = createId();
      registerId(used, next);
      ids.set(original, next);
    }
    const design = {
      ...copyDesignWithNewIds(source, ids),
      finish: template.kind === 'custom' ? source.finish : current.finish,
      workshopSystem: template.kind === 'custom' ? source.workshopSystem : current.workshopSystem,
      profileSystem: template.kind === 'custom' ? source.profileSystem : current.profileSystem,
      profileSlot: template.kind === 'custom' ? source.profileSlot : current.profileSlot,
      glassMm: template.kind === 'custom' ? source.glassMm : current.glassMm,
    };
    const geometry = validateDesign(design);
    const needsConfirmation = template.kind === 'custom' || current.root.kind === 'split' || current.root.assembly !== null ||
      current.root.fixedSpan?.x !== undefined || current.root.fixedSpan?.y !== undefined ||
      current.kind !== design.kind || current.extent.widthTicks !== design.extent.widthTicks ||
      current.extent.heightTicks !== design.extent.heightTicks;
    return { kind: 'ready', commit: { base: current, design }, geometry, needsConfirmation };
  } catch (error) {
    if (error instanceof DesignError) {
      return { kind: 'rejected', message: 'تعذّر تجهيز نسخة صالحة من هالقالب. اختار قالباً تاني.' };
    }
    throw error;
  }
}

function drawingIds(design: DesignV2): Id[] {
  return [...sectionElementIds(design.root), ...design.alignmentGroups.map(group => group.id)];
}

function createTemplateId(): Id {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return 'template-' + Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}
