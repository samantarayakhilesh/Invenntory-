import type {
  CurrencyCode,
  MovementType,
  Product,
  ProductCategory,
  ProductFormInput,
  ProductUnit,
  StockHealth,
} from './types';

export const PRODUCT_CATEGORIES: readonly ProductCategory[] = [
  'Produce',
  'Dairy & Eggs',
  'Bakery',
  'Meat & Seafood',
  'Pantry',
  'Beverages',
  'Frozen',
  'Snacks',
  'Household',
] as const;

export const PRODUCT_UNITS: readonly ProductUnit[] = [
  'unit',
  'bottle',
  'box',
  'bag',
  'lb',
  'kg',
  'carton',
  'pack',
  'can',
  'jar',
  'loaf',
] as const;

export const CURRENCIES: readonly CurrencyCode[] = [
  'USD',
  'EUR',
  'GBP',
  'CAD',
  'AUD',
  'INR',
] as const;

export const MOVEMENT_LABELS: Record<MovementType, string> = {
  restock: 'Restock',
  sale: 'Sale',
  scan_in: 'Restock',
  scan_out: 'Sale',
  adjustment: 'Adjustment',
  shrinkage: 'Shrinkage',
  initial: 'Initial Stock',
};

export const PAYMENT_LABELS: Record<'cash' | 'card' | 'upi' | 'credit', string> = {
  cash: 'Cash',
  card: 'Card',
  upi: 'UPI / Transfer',
  credit: 'Store Credit',
};

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const LIMITS = {
  storeNameMin: 1,
  storeNameMax: 80,
  barcodeMin: 3,
  barcodeMax: 64,
  productNameMin: 1,
  productNameMax: 120,
  aisleMax: 40,
  supplierMax: 100,
  notesMax: 400,
  movementNoteMax: 240,
  actorNameMax: 80,
  customerNameMax: 100,
  customerPhoneMax: 24,
  billItemsMax: 50,
  billNoteMax: 240,
  qtyMin: 0,
  qtyMax: 1_000_000,
  priceMin: 0,
  priceMax: 100_000,
} as const;

export const BARCODE_REGEX = /^[A-Za-z0-9\-_]+$/;
export const EXPIRY_DATE_REGEX = /^$|^\d{4}-\d{2}-\d{2}$/;

export function sanitizeBarcode(raw: string): string {
  return raw.trim().replace(/[^A-Za-z0-9\-_]/g, '').slice(0, LIMITS.barcodeMax);
}

export function generateInternalSku(): string {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `SKU-${stamp}-${rand}`.slice(0, LIMITS.barcodeMax);
}

export function generateInvoiceNumber(): string {
  const now = new Date();
  const yy = String(now.getUTCFullYear()).slice(-2);
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `INV-${yy}${mm}${dd}-${rand}`;
}

export function validateProductInput(input: ProductFormInput): string | null {
  const barcode = input.barcode.trim();
  if (barcode.length < LIMITS.barcodeMin || barcode.length > LIMITS.barcodeMax) {
    return `Barcode must be between ${LIMITS.barcodeMin} and ${LIMITS.barcodeMax} characters.`;
  }
  if (!BARCODE_REGEX.test(barcode)) {
    return 'Barcode can only contain letters, numbers, hyphens, and underscores.';
  }

  const name = input.name.trim();
  if (name.length < LIMITS.productNameMin || name.length > LIMITS.productNameMax) {
    return `Product name must be between 1 and ${LIMITS.productNameMax} characters.`;
  }

  if (!PRODUCT_CATEGORIES.includes(input.category)) {
    return 'Select a valid grocery category.';
  }
  if (!PRODUCT_UNITS.includes(input.unit)) {
    return 'Select a valid unit of measure.';
  }
  if (input.aisle.trim().length > LIMITS.aisleMax) {
    return `Aisle location must be ${LIMITS.aisleMax} characters or fewer.`;
  }
  if (input.supplier.trim().length > LIMITS.supplierMax) {
    return `Supplier name must be ${LIMITS.supplierMax} characters or fewer.`;
  }
  if (input.notes.trim().length > LIMITS.notesMax) {
    return `Notes must be ${LIMITS.notesMax} characters or fewer.`;
  }

  if (!Number.isFinite(input.quantity) || input.quantity < LIMITS.qtyMin || input.quantity > LIMITS.qtyMax) {
    return `Quantity must be between 0 and ${LIMITS.qtyMax.toLocaleString()}.`;
  }
  if (
    !Number.isFinite(input.minThreshold) ||
    input.minThreshold < LIMITS.qtyMin ||
    input.minThreshold > LIMITS.qtyMax
  ) {
    return `Minimum alert threshold must be between 0 and ${LIMITS.qtyMax.toLocaleString()}.`;
  }
  if (
    !Number.isFinite(input.targetPar) ||
    input.targetPar < LIMITS.qtyMin ||
    input.targetPar > LIMITS.qtyMax
  ) {
    return `Target par must be between 0 and ${LIMITS.qtyMax.toLocaleString()}.`;
  }
  if (!Number.isFinite(input.unitCost) || input.unitCost < LIMITS.priceMin || input.unitCost > LIMITS.priceMax) {
    return 'Unit cost must be a valid non-negative number.';
  }
  if (!Number.isFinite(input.unitPrice) || input.unitPrice < LIMITS.priceMin || input.unitPrice > LIMITS.priceMax) {
    return 'Retail price must be a valid non-negative number.';
  }

  const expiry = input.expiryDate.trim();
  if (!EXPIRY_DATE_REGEX.test(expiry)) {
    return 'Expiry date must use YYYY-MM-DD format.';
  }

  return null;
}

export function getStockHealth(product: Pick<Product, 'quantity' | 'minThreshold'>): StockHealth {
  if (product.quantity <= 0) return 'out_of_stock';
  if (product.quantity <= product.minThreshold) return 'low_stock';
  return 'in_stock';
}

export function getDaysUntilExpiry(expiryDate: string): number | null {
  if (!expiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) return null;
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const [y, m, d] = expiryDate.split('-').map(Number);
  const targetUtc = Date.UTC(y, m - 1, d);
  return Math.round((targetUtc - todayUtc) / 86_400_000);
}

export function getLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalMonthKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function formatCurrency(amount: number, currency: CurrencyCode): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safe);
  } catch {
    return `${currency} ${safe.toFixed(2)}`;
  }
}

export function formatRelativeTime(date: Date | null): string {
  if (!date) return 'Just now';
  const diffSec = Math.max(0, Math.round((Date.now() - date.getTime()) / 1000));
  if (diffSec < 45) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// 10 realistic grocery products with real EAN-13/UPC-A style barcodes for optional one-time sample loading
export function buildSampleProducts(): ProductFormInput[] {
  return [
    {
      barcode: '0041220576920',
      name: 'Organic Whole Milk (1 Gal)',
      category: 'Dairy & Eggs',
      aisle: 'Cooler A1',
      supplier: 'Clover Valley Dairy',
      unit: 'carton',
      quantity: 0,
      minThreshold: 12,
      targetPar: 36,
      unitCost: 3.45,
      unitPrice: 5.99,
      expiryDate: addDaysIso(4),
      notes: 'High-velocity weekend staple. Deliver on Tue/Fri truck.',
    },
    {
      barcode: '0072250037068',
      name: 'Sourdough Country Loaf',
      category: 'Bakery',
      aisle: 'Aisle 1',
      supplier: 'Hearthside Bakehouse',
      unit: 'loaf',
      quantity: 3,
      minThreshold: 8,
      targetPar: 20,
      unitCost: 2.30,
      unitPrice: 4.99,
      expiryDate: addDaysIso(2),
      notes: 'Check crust integrity before evening markdowns.',
    },
    {
      barcode: '0036800192543',
      name: 'Hass Avocados (4-Pack)',
      category: 'Produce',
      aisle: 'Produce 2',
      supplier: 'Pacific Fresh Co.',
      unit: 'bag',
      quantity: 5,
      minThreshold: 10,
      targetPar: 28,
      unitCost: 3.10,
      unitPrice: 5.49,
      expiryDate: addDaysIso(3),
      notes: 'Rotate green stock behind ripe display bin.',
    },
    {
      barcode: '0021000658831',
      name: 'Pasture-Raised Large Eggs (12ct)',
      category: 'Dairy & Eggs',
      aisle: 'Cooler A2',
      supplier: 'Oakridge Farms',
      unit: 'carton',
      quantity: 22,
      minThreshold: 10,
      targetPar: 30,
      unitCost: 4.10,
      unitPrice: 6.79,
      expiryDate: addDaysIso(14),
      notes: 'Keep refrigerated below 4°C.',
    },
    {
      barcode: '0016000275287',
      name: 'Rolled Oats (42 oz)',
      category: 'Pantry',
      aisle: 'Aisle 4',
      supplier: 'Heartland Grains',
      unit: 'box',
      quantity: 34,
      minThreshold: 10,
      targetPar: 40,
      unitCost: 2.85,
      unitPrice: 5.29,
      expiryDate: addDaysIso(210),
      notes: 'Front-face top shelf near breakfast display.',
    },
    {
      barcode: '0041570054130',
      name: 'Extra Virgin Olive Oil (750ml)',
      category: 'Pantry',
      aisle: 'Aisle 5',
      supplier: 'Verona Imports',
      unit: 'bottle',
      quantity: 6,
      minThreshold: 8,
      targetPar: 18,
      unitCost: 8.40,
      unitPrice: 13.99,
      expiryDate: addDaysIso(320),
      notes: 'Reorder 12-bottle case when below 8.',
    },
    {
      barcode: '0071249382114',
      name: 'Cold Brew Coffee Concentrate',
      category: 'Beverages',
      aisle: 'Cooler B3',
      supplier: 'Northside Roasters',
      unit: 'bottle',
      quantity: 16,
      minThreshold: 6,
      targetPar: 24,
      unitCost: 4.65,
      unitPrice: 7.99,
      expiryDate: addDaysIso(42),
      notes: 'Popular grab-and-go item.',
    },
    {
      barcode: '0038000138416',
      name: 'Atlantic Salmon Fillets (1 lb)',
      category: 'Meat & Seafood',
      aisle: 'Service Case',
      supplier: 'Harbor Line Foods',
      unit: 'pack',
      quantity: 4,
      minThreshold: 6,
      targetPar: 16,
      unitCost: 8.90,
      unitPrice: 14.49,
      expiryDate: addDaysIso(2),
      notes: 'Inspect ice bed temperature twice per shift.',
    },
    {
      barcode: '0028400642033',
      name: 'Frozen Mixed Berries (2 lb)',
      category: 'Frozen',
      aisle: 'Freezer 3',
      supplier: 'Cascade Harvest',
      unit: 'bag',
      quantity: 27,
      minThreshold: 8,
      targetPar: 32,
      unitCost: 3.95,
      unitPrice: 6.99,
      expiryDate: addDaysIso(180),
      notes: 'Maintain freezer at -18°C.',
    },
    {
      barcode: '0037000741954',
      name: 'Dish Soap — Lemon Verbena',
      category: 'Household',
      aisle: 'Aisle 8',
      supplier: 'CleanHome Supply',
      unit: 'bottle',
      quantity: 0,
      minThreshold: 6,
      targetPar: 20,
      unitCost: 2.15,
      unitPrice: 3.99,
      expiryDate: '',
      notes: 'Endcap restock pending supplier shipment.',
    },
  ];
}
