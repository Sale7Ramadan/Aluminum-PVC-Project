// الهدف: دراسة قص شبابيك PS50 المتساوية وتوزيع الأطوال حسب رمز القطاع.
// Purpose: Estimate equal PS50 window cuts and pack lengths by extrusion code.
// ALTEST PS50, pp. 71–73: https://altestgroup.com/pdf/system/14/en.pdf#page=71
export interface CutRow {
  name: string;
  code: string;
  length: number;
  count: number;
}

export interface StockBar {
  code: string;
  cuts: number[];
  remaining: number;
}

export function planPS50(width: number, height: number, count: number, stock: number, kerf: number, tenMm: boolean) {
  if (![width, height, stock, kerf].every(Number.isFinite) || ![2,3,4].includes(count) ||
      stock <= 0 || kerf <= 0 || width <= 0 || height <= 0) return null;
  const deduction = count === 2 ? 102.7 : count === 3 ? 118.6 : 134.5;
  const rail = (width - deduction) / count;
  const side = height - 67.1;
  const glass = { width: rail + 24, height: side - 91.5, count };
  const rows: CutRow[] = [
    { name:'قاعدة أ', code:'1502', length:width - 40, count:1 },
    { name:'قاعدة ب', code:'1507', length:width - 40, count:1 },
    { name:'رأس الإطار', code:'1500', length:width - 40, count:1 },
    { name:'جانبا الإطار', code:'1507', length:height, count:2 },
    { name:'قائم الدرفة', code:tenMm ? '1505' : '1509', length:side, count:2 * count },
    { name:'رأس الدرفة', code:tenMm ? '1512' : '1508', length:rail, count },
    { name:'عتبة', code:tenMm ? '1511' : '1504', length:rail, count },
    { name:'قطاع إضافي', code:'1506', length:height - 86.6, count:2 },
  ];
  if (glass.height <= 0 || rows.some(row => row.length <= 0 || row.length + kerf > stock)) return null;
  const bars: StockBar[] = [];
  for (const row of [...rows].sort((a,b) => b.length - a.length)) {
    for (let i = 0; i < row.count; i++) {
      const required = row.length + kerf;
      let bar = bars.find(b => b.code === row.code && b.remaining >= required);
      if (!bar) {
        bar = { code:row.code, cuts:[], remaining:stock };
        bars.push(bar);
      }
      bar.cuts.push(row.length);
      bar.remaining -= required;
    }
  }
  return { rows, bars, glass };
}
