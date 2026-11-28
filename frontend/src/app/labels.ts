import { Markup, MaterialCategory, MaterialUnit, Status, Usage } from './models';

export const statusLabels: Record<Status, string> = {
  draft: 'مسودة', in_progress: 'قيد التنفيذ', completed: 'مكتمل',
};
export const categoryLabels: Record<MaterialCategory, string> = {
  profile: 'مقطع', glass: 'زجاج', accessory: 'إكسسوار',
};
export const unitLabels: Record<MaterialUnit, string> = { meter: 'متر', sqm: 'م²', piece: 'قطعة' };
export const markupLabels: Record<Markup, string> = {
  none: 'بلا إضافة', percent: 'نسبة مئوية', fixed: 'مبلغ ثابت',
};
export const usageLabels: Record<Usage, string> = {
  perimeter: 'محيط الإطار',
  vertical_dividers: 'التقسيمات العمودية',
  horizontal_dividers: 'التقسيمات الأفقية',
  all_dividers: 'جميع التقسيمات',
  area: 'مساحة الزجاج',
  piece: 'لكل وحدة',
  panels: 'لكل خانة',
};
export const usagesByUnit: Record<MaterialUnit, Usage[]> = {
  meter: ['perimeter', 'vertical_dividers', 'horizontal_dividers', 'all_dividers'],
  sqm: ['area'],
  piece: ['piece', 'panels'],
};

export function today(): string {
  const date = new Date();
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 10);
}
