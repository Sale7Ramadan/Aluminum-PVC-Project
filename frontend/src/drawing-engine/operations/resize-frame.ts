import { validateDesign } from '../constraints/validate-design';
import { spanOn } from '../geometry/derive-layout';
import { isFrameSpan, scaleOffsetTicks } from '../geometry/units';
import { DesignError } from '../model/design-error';
import type { DesignV2, Extent } from '../model/design-v2';

export type ResizeFrameResult =
  | { readonly kind: 'applied'; readonly design: DesignV2 }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'rejected'; readonly error: DesignError };

/** Resizes a blank frame or a single level of independently divided, unconfigured sections. */
export function resizeFrame(design: DesignV2, { widthTicks, heightTicks }: Extent): ResizeFrameResult {
  try {
    validateDesign(design);
    if (!isFrameSpan(widthTicks) || !isFrameSpan(heightTicks)) throw new DesignError('INVALID_FRAME');

    const { extent: previous, root } = design;
    if (widthTicks === previous.widthTicks && heightTicks === previous.heightTicks) return { kind: 'unchanged' };

    const group = design.alignmentGroups[0];
    if (group) throw new DesignError('INVALID_RESIZE_TARGET', group.id);
    const sections = root.kind === 'split' ? root.children : [root];
    const unsupported = sections.find(section => section.kind !== 'leaf' || section.assembly !== null);
    if (unsupported) throw new DesignError('INVALID_RESIZE_TARGET', unsupported.id);

    const extent = { widthTicks, heightTicks };
    let resizedRoot = root;
    if (root.kind === 'split') {
      const oldSpan = spanOn(previous, root.axis);
      const newSpan = spanOn(extent, root.axis);
      if (oldSpan !== newSpan) {
        const dividers = root.dividers.map(divider => ({
          ...divider,
          offsetTicks: scaleOffsetTicks(divider.offsetTicks, oldSpan, newSpan),
        }));
        resizedRoot = { ...root, dividers };
      }
    }

    const result: DesignV2 = { ...design, extent, root: resizedRoot };
    validateDesign(result);
    return { kind: 'applied', design: result };
  } catch (error) {
    if (error instanceof DesignError) return { kind: 'rejected', error };
    throw error;
  }
}
