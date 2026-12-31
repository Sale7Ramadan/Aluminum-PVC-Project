// الهدف: حفظ مواصفات الإطار والقاطع والخانة والدرفة مع العنصر نفسه.
// Purpose: Attach workshop selections to their owning frame, divider, leaf or panel.
import type { Assembly, Panel } from '../../drawing-engine/model/assemblies';
import type { Finish } from '../../drawing-engine/model/design-v2';
export function panelsOf(assembly: Assembly | null): Panel[] {
  if (!assembly) return [];
  if (assembly.kind === 'fixed') return [assembly.panel];
  return assembly.panels.map(item => item.panel);
}

export function updatePanels(assembly: Assembly, finishes: Map<string, Finish>): Assembly {
  function apply<T extends Panel>(panel: T): T {
    const finish = finishes.get(panel.id);
    return finish ? { ...panel, finish } : panel;
  }
  if (assembly.kind === 'fixed') return { ...assembly, panel: apply(assembly.panel) };
  if (assembly.kind === 'sliding') return { ...assembly, panels: assembly.panels.map(p => ({ ...p, panel: apply(p.panel) })) };
  return { ...assembly, panels: assembly.panels.map(p => ({ ...p, panel: apply(p.panel) })) };
}
