import type { DesignV2 } from '../drawing-engine/model/design-v2';

export type Status = 'draft' | 'in_progress' | 'completed';
export type Markup = 'none' | 'percent' | 'fixed';
export type MaterialUnit = 'meter' | 'sqm' | 'piece';
export type MaterialCategory = 'profile' | 'glass' | 'accessory';
export type Usage = 'perimeter' | 'vertical_dividers' | 'horizontal_dividers' | 'all_dividers' | 'area' | 'piece' | 'panels';

export interface CustomerInput {
  name: string;
  phone: string | null;
  address: string | null;
  notes: string | null;
}
export interface Customer extends CustomerInput {
  id: number;
  createdAt: string;
}

export interface MaterialInput {
  name: string;
  category: MaterialCategory;
  unit: MaterialUnit;
  costPrice: number;
  sellPrice: number;
  calculationDivisor: number;
  isActive: boolean;
}
export interface Material extends MaterialInput {
  id: number;
  createdAt: string;
}

export interface ProjectInput {
  customerId: number | null;
  title: string;
  status: Status;
  currency: 'USD';
  exchangeRate: number;
  secondaryCurrency: string | null;
  projectProfitType: Markup;
  projectProfitValue: number;
  discountAmount: number;
  notes: string | null;
}
export interface ProjectTotals {
  costTotal: number;
  baseSellTotal: number;
  itemTotal: number;
  projectMarkup: number;
  discountApplied: number;
  finalPrice: number;
  netProfit: number;
  paidTotal: number;
  remaining: number;
}
export interface Project extends ProjectInput {
  id: number;
  customerId: number;
  customerName: string;
  createdAt: string;
  itemCount: number;
  totals: ProjectTotals;
}
export interface ProjectDetails {
  project: Project;
  items: Item[];
  payments: Payment[];
}

export interface SavedDrawingDraftSummary {
  projectId: number;
  draftId: string;
  itemId: number | null;
  revision: number;
  updatedAt: string;
}

export interface SavedDrawingDraft extends SavedDrawingDraftSummary {
  design: DesignV2;
}

export interface Layout {
  verticalDividers: number[];
  horizontalDividers: number[];
}
export interface MaterialSelection {
  materialId: number;
  usage: Usage;
  multiplier: number;
}
export interface MaterialLine extends MaterialSelection {
  materialName: string;
  unit: MaterialUnit;
  calculationDivisor: number;
  calculatedQuantity: number;
  costPriceSnapshot: number;
  sellPriceSnapshot: number;
  subtotalCost: number;
  subtotalSell: number;
}
export interface ItemInput {
  itemName: string;
  quantity: number;
  widthCm: number;
  heightCm: number;
  layoutJson: Layout;
  itemProfitType: Markup;
  itemProfitValue: number;
  materials: MaterialSelection[];
}
export interface Item extends ItemInput {
  id: number;
  unitCostTotal: number;
  unitBaseSellTotal: number;
  unitFinalPrice: number;
  unitProfit: number;
  lineFinalPrice: number;
  materials: MaterialLine[];
}

export interface PaymentInput {
  amount: number | null;
  paymentDate: string;
  note: string | null;
}
export interface Payment extends PaymentInput {
  id: number;
  amount: number;
}
