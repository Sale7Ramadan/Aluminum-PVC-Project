import type { Assembly } from './assemblies';
import type { Divider, Id, Section, SplitSection } from './design-v2';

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
export function replaceSection(root: Section, replacement: Section, targetId = replacement.id): Section {
  if (root.id === targetId) return replacement;
  if (root.kind === 'leaf') return root;

  const children = root.children.map(child => replaceSection(child, replacement, targetId));
  return children.some((child, index) => child !== root.children[index]) ? { ...root, children } : root;
}

export function* sectionsIn(root: Section): Generator<Section> {
  yield root;
  if (root.kind === 'split') {
    for (const child of root.children) yield* sectionsIn(child);
  }
}

export function* dividersIn(root: Section): Generator<Divider> {
  for (const section of sectionsIn(root)) {
    if (section.kind === 'split') yield* section.dividers;
  }
}

export function assemblyIds(assembly: Assembly): Id[] {
  if (assembly.kind === 'fixed') return [assembly.id, assembly.panel.id];
  const tracks = assembly.kind === 'sliding' ? assembly.tracks.map(track => track.id) : [];
  return [assembly.id, ...tracks, ...assembly.panels.map(({ panel }) => panel.id)];
}

export function sectionElementIds(root: Section): Id[] {
  return [...sectionsIn(root)].flatMap(section => section.kind === 'split'
    ? [section.id, ...section.dividers.map(divider => divider.id)]
    : [section.id, ...(section.assembly ? assemblyIds(section.assembly) : [])]);
}
