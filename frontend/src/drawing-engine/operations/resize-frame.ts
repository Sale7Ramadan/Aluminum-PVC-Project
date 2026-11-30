import { validateDesign } from '../constraints/validate-design';
import { findUnscalableSection, scaleSection } from '../geometry/scale-section';
import { isFrameSpan } from '../geometry/units';
import { DesignError } from '../model/design-error';
import type { DesignV2, Extent } from '../model/design-v2';

export type ResizeFrameResult =
  | { readonly kind: 'applied'; readonly design: DesignV2 }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'rejected'; readonly error: DesignError };

/** Resizes a frame and its independently divided, unconfigured sections. */
export function resizeFrame(design: DesignV2, { widthTicks, heightTicks }: Extent): ResizeFrameResult {
  try {
    validateDesign(design);
    if (!isFrameSpan(widthTicks) || !isFrameSpan(heightTicks)) throw new DesignError('INVALID_FRAME');

    const { extent: previous, root } = design;
    if (widthTicks === previous.widthTicks && heightTicks === previous.heightTicks) return { kind: 'unchanged' };

    const group = design.alignmentGroups[0];
    if (group) throw new DesignError('INVALID_RESIZE_TARGET', group.id);
    const unsupported = findUnscalableSection(root);
    if (unsupported !== undefined) throw new DesignError('INVALID_RESIZE_TARGET', unsupported);

    const extent = { widthTicks, heightTicks };
    const result: DesignV2 = { ...design, extent, root: scaleSection(root, previous, extent) };
    validateDesign(result);
    return { kind: 'applied', design: result };
  } catch (error) {
    if (error instanceof DesignError) return { kind: 'rejected', error };
    throw error;
  }
}
