import type { Timestamp } from 'firebase/firestore';

export type ProductCategory =
  | 'Produce'
  | 'Dairy & Eggs'
  | 'Bakery'
  | 'Meat & Seafood'
  | 'Pantry'
  | 'Beverages'
  | 'Frozen'
  | 'Snacks'
  | 'Household';

export type ProductUnit =
  | 'g'
  | 'kg'
  | 'unit'
  | 'bottle'
  | 'box'
  | 'bag'
  | 'lb'
  | 'carton'
  | 'pack'
  | 'can'
  | 'jar'
  | 'loaf';

export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'CAD' | 'AUD' | 'INR';

export type MovementType =
  | 'restock'
  | 'sale'
  | 'scan_in'
  | 'scan_out'
  | 'adjustment'
  | 'shrinkage'
  | 'initial';

export type AlertSeverity = 'critical' | 'warning';
export type AlertReason = 'out_of_stock' | 'low_stock';
export type AlertStatus = 'open' | 'resolved';

export type StockHealth = 'in_stock' | 'low_stock' | 'out_of_stock';

export interface StoreConfig {
  id: string;
  name: string;
  ownerId: string;
  currency: CurrencyCode;
  soundAlerts: boolean;
  seeded: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Product {
  id: string;
  barcode: string;
  name: string;
  category: ProductCategory;
  aisle: string;
  supplier: string;
  unit: ProductUnit;
  quantity: number;
  minThreshold: number;
  targetPar: number;
  unitCost: number;
  unitPrice: number;
  expiryDate: string;
  notes: string;
  ownerId: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ProductFormInput {
  barcode: string;
  name: string;
  category: ProductCategory;
  aisle: string;
  supplier: string;
  unit: ProductUnit;
  quantity: number;
  minThreshold: number;
  targetPar: number;
  unitCost: number;
  unitPrice: number;
  expiryDate: string;
  notes: string;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  barcode: string;
  type: MovementType;
  delta: number;
  previousQty: number;
  newQty: number;
  note: string;
  actorUid: string;
  actorName: string;
  ownerId: string;
  createdAt: Timestamp | null;
}

export interface StockAlert {
  id: string;
  productId: string;
  productName: string;
  barcode: string;
  category: ProductCategory;
  severity: AlertSeverity;
  reason: AlertReason;
  currentQty: number;
  threshold: number;
  status: AlertStatus;
  ownerId: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
  resolvedAt: Timestamp | null;
}

export type PaymentMethod = 'cash' | 'card' | 'upi' | 'credit';
export type DiscountType = 'percent' | 'flat';

export interface BillLineItem {
  productId: string;
  productName: string;
  unit: ProductUnit;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface Bill {
  id: string;
  invoiceNumber: string;
  customerName: string;
  customerPhone: string;
  paymentMethod: PaymentMethod;
  items: BillLineItem[];
  subtotal: number;
  discountType: DiscountType;
  discountValue: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  amountPaid: number;
  changeDue: number;
  note: string;
  cashierUid: string;
  cashierName: string;
  ownerId: string;
  createdAt: Timestamp | null;
}

export interface CreateBillInput {
  customerName: string;
  customerPhone: string;
  paymentMethod: PaymentMethod;
  items: BillLineItem[];
  discountType: DiscountType;
  discountValue: number;
  taxRate: number;
  amountPaid: number;
  note: string;
}

export type AppView = 'overview' | 'billing' | 'income' | 'inventory' | 'alerts' | 'history';

export interface ToastNotice {
  id: string;
  title: string;
  detail: string;
  tone: 'critical' | 'warning' | 'nominal' | 'info';
  productId?: string;
}
