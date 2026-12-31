// الهدف: توزيع قطاعات العرض التجريبية مع احترام الاختيار اليدوي.
// Purpose: Resolve illustrative profile defaults and per-part overrides.
import type { DesignV2 } from '../../drawing-engine/model/design-v2';

export const profiles = [
    'M7 3h7v17h37v16H7z M14 20v16m22-16v16M7 9h7M51 25h5v-5',
    'M6 5h48v29H6z M13 5v29M47 5v29M13 13h34M6 25h7m34 0h7',
    'M5 4h50v8H37v24H23V12H5z M23 12h14M23 27h14M11 4v8M49 4v8',
    'M6 5h6v19h15V5h6v19h15V5h6v30H6z M12 24v11M48 24v11M27 24h6v11',
    'M5 4h25v12h23v20H20V24H5z M20 24h10v-8M30 24v12M42 16v20M12 4v20',
    'M6 32V12h12V5h24v7h12v20H42v4H18v-4z M18 12v20M42 12v20M18 15h24M18 27h24',
    'M5 4H55V36H5Z M12 4V36M48 4V36M12 20H48M30 4V36',
    'M5 5H13V27H47V5H55V35H5Z M13 27V35M47 27V35M5 12H13M47 12H55',
    'M5 4H55V12H34V28H55V36H5V28H26V12H5Z M26 12H34M26 28H34',
    'M4 5H10V25H19V5H25V25H35V5H41V25H50V5H56V35H4Z M19 25V35M41 25V35',
    'M5 5H37V14H55V35H23V26H5Z M23 5V26M37 14V35M5 15H23M37 25H55',
    'M5 5H55V35H5Z M5 14H55M5 26H55M15 14V26M45 14V26M25 5V14M35 26V35',
  ];
export const systems = [
  {id:'light', name:'ألمنيوم خفيف', frame:1, divider:3, sash:5, sliding:4, bead:8},
  {id:'wide', name:'ألمنيوم عريض', frame:7, divider:9, sash:11, sliding:10, bead:6},
  {id:'pvc', name:'PVC متعدد الحجرات', frame:12, divider:7, sash:2, sliding:11, bead:5},
] as const;

export function systemOf(design?: DesignV2) {
  const saved = design?.workshopSystem;
  if (saved) {
    return {name:saved.name,frame:saved.frame.shape,divider:saved.divider.shape,sash:saved.sash.shape,
      sliding:saved.sliding.shape,bead:saved.bead.shape};
  }
  return systems.find(item => item.id === design?.profileSystem);
}

// SVG units only. These are not fabrication dimensions.
export function faceWidth(slot: number | undefined, fallback: number, face?:number|null) {
  if (face) return fallback * Math.max(.6, Math.min(1.48,face / (fallback < 6 ? 15 : 55)));
  const ratios = [0.78,1.32,0.82,0.92,0.86,1.25,1.35,0.68,1.18,1.26,1.12,1.48];
  return slot ? fallback * (ratios[slot-1] ?? 1) : fallback;
}

import type { Finish } from '../../drawing-engine/model/design-v2';
import { sectionsIn } from '../../drawing-engine/model/section-tree';

export type DisplayFinish = Finish & { faceMm?: number|null; beadMm?:number|null };
export function resolveProfiles(design?: DesignV2) {
  const parts = new Map<string, DisplayFinish>();
  if (!design) return parts;
  const saved = design.workshopSystem;
  const system = systemOf(design);
  parts.set(design.root.id, { ...design.finish, faceMm:design.finish?.profile ? null : saved?.frame.face, profile:design.finish?.profile ?? system?.frame });
  for (const section of sectionsIn(design.root)) {
    if (section.kind === 'split') {
      for (const bar of section.dividers) {
        parts.set(bar.id, {...bar.finish, faceMm:bar.finish?.profile ? null : saved?.divider.face, profile:bar.finish?.profile ?? system?.divider});
      }
      continue;
    }
    const assembly = section.assembly;
    if (!assembly) continue;
    const panels = assembly.kind === 'fixed' ? [assembly.panel] : assembly.panels.map(item => item.panel);
    for (const panel of panels) {
      const fallback = assembly.kind === 'sliding' ? system?.sliding : system?.sash;
      parts.set(panel.id, {
        ...section.finish, ...panel.finish,
        faceMm: panel.finish?.profile || section.finish?.profile ? null : (assembly.kind === 'sliding' ? saved?.sliding : saved?.sash)?.face,
        beadMm: panel.finish?.bead || section.finish?.bead ? null : saved?.bead.face,
        profile: panel.finish?.profile ?? section.finish?.profile ?? fallback,
        bead: panel.finish?.bead ?? section.finish?.bead ?? system?.bead,
      });
    }
  }
  return parts;
}
