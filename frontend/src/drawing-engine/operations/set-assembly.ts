import { validateDesign } from '../constraints/validate-design';
import type { Assembly } from '../model/assemblies';
import { DesignError } from '../model/design-error';
import type { DesignV2, Id } from '../model/design-v2';
import { findSection, replaceSection } from '../model/section-tree';

export interface SetAssemblyCommand {
  readonly sectionId: Id;
  readonly assembly: Assembly | null;
}

/** Changes an opening configuration only after the entire candidate has passed validation. */
export function setAssembly(design: DesignV2, { sectionId, assembly }: SetAssemblyCommand) {
  try {
    validateDesign(design);
    const section = findSection(design.root, sectionId)?.section;
    if (section?.kind !== 'leaf') throw new DesignError('INVALID_ASSEMBLY', sectionId);
    if (section.assembly === assembly) return { kind: 'unchanged' } as const;
    const result = { ...design, root: replaceSection(design.root, { ...section, assembly }) };
    validateDesign(result);
    return { kind: 'applied', design: result } as const;
  } catch (error) {
    if (error instanceof DesignError) return { kind: 'rejected', error } as const;
    throw error;
  }
}
