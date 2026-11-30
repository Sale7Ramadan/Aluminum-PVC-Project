import type { Id, Section, SplitSection } from './design-v2';

interface SectionParent {
  readonly split: SplitSection;
  readonly childIndex: number;
}

interface SectionLocation {
  readonly section: Section;
  readonly parent?: SectionParent;
}

/** Finds a section and its position among the children of its immediate parent. */
export function findSection(root: Section, sectionId: Id): SectionLocation | undefined {
  function visit(section: Section, parent?: SectionParent): SectionLocation | undefined {
    if (section.id === sectionId) return { section, parent };
    if (section.kind === 'leaf') return undefined;

    for (const [childIndex, child] of section.children.entries()) {
      const found = visit(child, { split: section, childIndex });
      if (found) return found;
    }
    return undefined;
  }

  return visit(root);
}

/** Rebuilds only the branches that lead to the replacement section. */
export function replaceSection(root: Section, replacement: Section): Section {
  if (root.id === replacement.id) return replacement;
  if (root.kind === 'leaf') return root;

  const children = root.children.map(child => replaceSection(child, replacement));
  return children.some((child, index) => child !== root.children[index]) ? { ...root, children } : root;
}
