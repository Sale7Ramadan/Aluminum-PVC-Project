// الهدف: تجهيز أمر التقسيم ومعاينته من نتائج المحرّك قبل اعتماده في المحرّر.
// Purpose: Prepare a section split and its preview from the engine's validated result.

import { deriveLayout } from '../../drawing-engine/geometry/derive-layout';
import type { Bounds, SectionGeometry } from '../../drawing-engine/geometry/derive-layout';
import type { DesignErrorCode } from '../../drawing-engine/model/design-error';
import { MAX_SECTIONS } from '../../drawing-engine/model/design-v2';
import type { Axis, DesignV2, Id, Ticks } from '../../drawing-engine/model/design-v2';
import { findSection, sectionElementIds } from '../../drawing-engine/model/section-tree';
import { splitSection } from '../../drawing-engine/operations/split-section';
import type { SplitSectionCommand } from '../../drawing-engine/operations/split-section';

export type DrawingSplitAssemblyChoice = 'remove' | number;

export interface DrawingPartialDividerPlacement {
  readonly axis: Axis;
  readonly offsetTicks: Ticks;
}

export interface DrawingSplitPreview {
  readonly kind: 'ready';
  readonly base: DesignV2;
  readonly design: DesignV2;
  readonly bounds: Bounds;
  readonly panes: readonly SectionGeometry[];
  readonly dividerIds: readonly Id[];
  readonly keepAssemblyIn?: Id | null;
}

type DrawingSplitResult =
  | DrawingSplitPreview
  | { readonly kind: 'chooseAssembly' }
  | { readonly kind: 'rejected'; readonly message: string };

export function parseDrawingSplitCount(text: string): number {
  const digits = text.trim().replace(/[٠-٩۰-۹]/g, digit =>
    String(digit.charCodeAt(0) - (digit >= '۰' ? 0x6f0 : 0x660)),
  );
  return /^\d+$/.test(digits) ? Number(digits) : NaN;
}

export function planDrawingSplit(
  design: DesignV2, sectionId: Id, axis: Axis,
  division: number | Pick<DrawingPartialDividerPlacement, 'offsetTicks'>, choice?: DrawingSplitAssemblyChoice,
): DrawingSplitResult {
  const leaf = findSection(design.root, sectionId)?.section;
  if (leaf?.kind !== 'leaf') return rejected('INVALID_SPLIT_TARGET');
  const count = typeof division === 'number' ? division : 2;
  if (!Number.isSafeInteger(count) || count < 2) return rejected('INVALID_SPLIT_COUNT');
  if (count > MAX_SECTIONS) return rejected('LIMIT_EXCEEDED');

  const ids = new Set([...sectionElementIds(design.root), ...design.alignmentGroups.map(group => group.id)]);
  let nextNumber = 0;
  function nextId(): Id {
    let id: Id;
    do {
      id = 'split-' + ++nextNumber;
    } while (ids.has(id));
    ids.add(id);
    return id;
  }

  const childIds = Array.from({ length: count }, nextId);
  const dividerIds = Array.from({ length: count - 1 }, nextId);
  const keepAssemblyIn = leaf.assembly ? (choice === 'remove' ? null : childIds[choice ?? -1]) : undefined;
  const command: SplitSectionCommand = {
    sectionId, axis, count, childIds, dividerIds,
    ...(typeof division === 'number' ? {} : { offsetTicks: division.offsetTicks }),
    ...(keepAssemblyIn !== undefined ? { keepAssemblyIn } : {}),
  };
  let result = splitSection(design, command);
  if (result.kind === 'confirmationRequired') {
    if (keepAssemblyIn === undefined) return { kind: 'chooseAssembly' };
    // Validate the engine's proposed change for display. The editor records it only after user confirmation.
    result = splitSection(design, { ...command, planId: result.planId });
  }
  if (result.kind === 'rejected') return rejected(result.error.code);
  if (result.kind !== 'applied') return rejected();

  const { sections } = deriveLayout(result.design);
  const bounds = sections.find(section => section.id === sectionId)!.bounds;
  const children = new Set(childIds);
  return {
    kind: 'ready', base: design, design: result.design, bounds, dividerIds, keepAssemblyIn,
    panes: sections.filter(section => children.has(section.id)),
  };
}

function rejected(code?: DesignErrorCode): Extract<DrawingSplitResult, { kind: 'rejected' }> {
  switch (code) {
    case 'INVALID_SPLIT_TARGET':
      return { kind: 'rejected', message: 'اختار خانة من الرسم لتقسّمها.' };
    case 'INVALID_SPLIT_COUNT':
      return { kind: 'rejected', message: 'اكتب عدداً صحيحاً من 2 وفوق يناسب قياس الخانة.' };
    case 'INVALID_DIVIDER':
      return { kind: 'rejected', message: 'حطّ القاطع بين حافتَي الخانة.' };
    case 'LIMIT_EXCEEDED':
      return { kind: 'rejected', message: 'هالتقسيم بيتجاوز الحد المسموح للمخطط. جرّب عدداً أصغر أو خانة بتقسيمات أقل.' };
    case 'INVALID_ASSEMBLY':
      return { kind: 'rejected', message: 'التجميعة ما بتناسب قياس الخانة الجديدة. جرّب خياراً آخر للاحتفاظ فيها أو اختار إزالتها.' };
    default:
      return { kind: 'rejected', message: 'تعذّر تقسيم الخانة بهالخيارات. جرّب تغيير الاتجاه أو العدد.' };
  }
}
