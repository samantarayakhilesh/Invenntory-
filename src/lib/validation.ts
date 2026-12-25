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
  'g',
  'kg',
  'unit',
  'bottle',
  'box',
  'bag',
  'lb',
  'carton',
  'pack',
  'can',
  'jar',
  'loaf',
] as const;

export const UNIT_LABELS: Record<ProductUnit, string> = {
  g: 'g (grams)',
  kg: 'kg (kilograms)',
  unit: 'unit',
  bottle: 'bottle',
  box: 'box',
  bag: 'bag',
  lb: 'lb',
  carton: 'carton',
  pack: 'pack',
  can: 'can',
  jar: 'jar',
  loaf: 'loaf',
};

export function formatWeightEquivalent(qty: number, unit: ProductUnit): string | null {
  if (!Number.isFinite(qty) || qty <= 0) return null;
  if (unit === 'g' && qty >= 1000) {
    const kg = Math.round((qty / 1000) * 1000) / 1000;
    return `${kg} kg`;
  }
  if (unit === 'kg' && qty < 1) {
    const grams = Math.round(qty * 1000);
    return `${grams} g`;
  }
  return null;
}

export const CURRENCIES: readonly CurrencyCode[] = [
  'INR',
  'USD',
  'EUR',
  'GBP',
  'CAD',
  'AUD',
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
  const locale = currency === 'INR' ? 'en-IN' : undefined;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safe);
  } catch {
    const symbol = currency === 'INR' ? '₹' : `${currency} `;
    return `${symbol}${safe.toFixed(2)}`;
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

// Tuple: [name, category, aisle, supplier, unit, qty, min, par, costINR, priceINR, expiryDays, notes]
type SampleItemSpec = [
  string,
  ProductCategory,
  string,
  string,
  'g' | 'kg',
  number,
  number,
  number,
  number,
  number,
  number | null,
  string,
];

const SAMPLE_GROCERY_SPECS: readonly SampleItemSpec[] = [
  // Produce (18)
  ['Fresh Tomatoes (Desi)', 'Produce', 'Produce 1', 'Nashik Fresh Farms', 'kg', 18, 10, 40, 28, 42, 4, 'Sort ripe stock to front bin.'],
  ['Red Onions', 'Produce', 'Produce 1', 'Lasalgaon Traders', 'kg', 45, 20, 80, 24, 38, 18, 'Keep dry and ventilated.'],
  ['Potatoes (Jyoti)', 'Produce', 'Produce 1', 'Agra Agro Supply', 'kg', 52, 25, 100, 18, 30, 21, 'Store away from direct sunlight.'],
  ['Green Chillies', 'Produce', 'Produce 2', 'Kisan Direct', 'g', 400, 600, 2000, 0.08, 0.14, 3, 'Per-gram rate; keep misted.'],
  ['Fresh Coriander Leaves', 'Produce', 'Produce 2', 'Kisan Direct', 'g', 250, 500, 1500, 0.06, 0.12, 2, 'Wrap stems lightly in damp cloth.'],
  ['Fresh Ginger', 'Produce', 'Produce 2', 'Wayanad Harvest', 'g', 1800, 1000, 4000, 0.14, 0.22, 10, 'Keep dry inside produce tray.'],
  ['Garlic Bulbs', 'Produce', 'Produce 2', 'Mandsaur Mandi', 'g', 2400, 1000, 5000, 0.16, 0.26, 25, 'Airy mesh crate only.'],
  ['Carrots (Ooty)', 'Produce', 'Produce 3', 'Nilgiri Fresh', 'kg', 14, 8, 28, 42, 65, 6, 'Keep chilled in crisper drawer.'],
  ['Cabbage', 'Produce', 'Produce 3', 'Pune Farms', 'kg', 16, 8, 30, 22, 36, 7, 'Trim outer leaves daily.'],
  ['Cauliflower', 'Produce', 'Produce 3', 'Pune Farms', 'kg', 9, 8, 24, 34, 52, 5, 'Handle florets carefully.'],
  ['Green Capsicum', 'Produce', 'Produce 3', 'Bengaluru Agro', 'kg', 3, 6, 18, 58, 88, 5, 'Low stock — order morning crate.'],
  ['Brinjal (Purple)', 'Produce', 'Produce 3', 'Local Mandi', 'kg', 11, 6, 20, 32, 48, 4, 'Check for blemishes on arrival.'],
  ['Lady Finger (Bhindi)', 'Produce', 'Produce 3', 'Local Mandi', 'kg', 7, 6, 18, 44, 68, 3, 'Tenderness check before display.'],
  ['Cucumbers', 'Produce', 'Produce 4', 'Kisan Direct', 'kg', 15, 8, 26, 26, 42, 5, 'Keep on cool display shelf.'],
  ['Bananas (Robusta)', 'Produce', 'Produce 4', 'Jalgaon Growers', 'kg', 22, 10, 40, 36, 55, 4, 'Hang ripe bunches separately.'],
  ['Shimla Apples', 'Produce', 'Produce 4', 'Himachal Orchards', 'kg', 19, 8, 30, 125, 185, 12, 'Keep padded trays intact.'],
  ['Pomegranates (Bhagwa)', 'Produce', 'Produce 4', 'Solapur Farms', 'kg', 8, 6, 20, 130, 195, 10, 'Premium fruit section.'],
  ['Lemons (Fresh)', 'Produce', 'Produce 4', 'Local Mandi', 'g', 1200, 1000, 3500, 0.11, 0.18, 7, 'Check firmness before bagging.'],

  // Pantry (24)
  ['Basmati Rice (Aged)', 'Pantry', 'Aisle 1', 'India Gate Mills', 'kg', 65, 25, 120, 92, 135, 365, 'Fast-moving staple grain.'],
  ['Sona Masoori Rice', 'Pantry', 'Aisle 1', 'Deccan Grain Co.', 'kg', 80, 30, 150, 52, 74, 365, 'Stack on bottom dry pallet.'],
  ['Whole Wheat Chakki Atta', 'Pantry', 'Aisle 1', 'Shakti Bhog Mills', 'kg', 54, 25, 100, 36, 49, 120, 'Check seal before shelving.'],
  ['All-Purpose Maida', 'Pantry', 'Aisle 1', 'Shakti Bhog Mills', 'kg', 28, 12, 50, 34, 48, 150, 'Baking aisle staple.'],
  ['Gram Flour (Besan)', 'Pantry', 'Aisle 1', 'Rajdhani Foods', 'kg', 19, 10, 40, 74, 108, 180, 'Airtight storage bin.'],
  ['Semolina (Sooji / Rava)', 'Pantry', 'Aisle 1', 'Rajdhani Foods', 'g', 4500, 2000, 10000, 0.045, 0.07, 180, 'Refill small packs from drum.'],
  ['Flattened Rice (Poha)', 'Pantry', 'Aisle 1', 'Indore Grains', 'kg', 17, 10, 35, 48, 72, 180, 'Thick poha variety.'],
  ['Toor Dal (Arhar)', 'Pantry', 'Aisle 2', 'Tata Sampann', 'kg', 0, 15, 50, 138, 175, 240, 'Out of stock — urgent supplier PO.'],
  ['Moong Dal (Yellow Split)', 'Pantry', 'Aisle 2', 'Tata Sampann', 'kg', 24, 12, 40, 105, 142, 240, 'Clean unpolished stock.'],
  ['Masoor Dal (Red Lentil)', 'Pantry', 'Aisle 2', 'Deccan Grain Co.', 'kg', 21, 10, 35, 86, 118, 240, 'Top shelf dry pulses.'],
  ['Chana Dal', 'Pantry', 'Aisle 2', 'Rajdhani Foods', 'kg', 26, 12, 45, 76, 106, 240, 'Keep away from moisture.'],
  ['Urad Dal (Whole Black)', 'Pantry', 'Aisle 2', 'Deccan Grain Co.', 'kg', 14, 10, 30, 112, 152, 240, 'Popular for dal & dosa batter.'],
  ['Kabuli Chana (Chickpeas)', 'Pantry', 'Aisle 2', 'Rajdhani Foods', 'kg', 18, 8, 30, 108, 148, 300, 'Dry legume shelf.'],
  ['Rajma (Chitra)', 'Pantry', 'Aisle 2', 'Himachal Pulses', 'kg', 6, 8, 25, 122, 165, 300, 'Low stock — reorder next truck.'],
  ['Crystal Sugar', 'Pantry', 'Aisle 3', 'Madhur Sugar Co.', 'kg', 70, 25, 120, 38, 48, 365, 'High velocity everyday item.'],
  ['Jaggery (Organic Gur)', 'Pantry', 'Aisle 3', 'Organic India', 'kg', 15, 8, 25, 62, 92, 180, 'Store in cool dry corner.'],
  ['Iodised Sea Salt', 'Pantry', 'Aisle 3', 'Tata Consumer', 'kg', 48, 20, 80, 18, 28, 730, 'Check moisture barrier.'],
  ['Mustard Oil (Kachi Ghani)', 'Pantry', 'Aisle 3', 'Fortune Foods', 'kg', 22, 10, 40, 142, 188, 270, 'Measured by weight for bulk refill.'],
  ['Refined Sunflower Oil', 'Pantry', 'Aisle 3', 'Fortune Foods', 'kg', 35, 15, 60, 118, 156, 270, 'Bulk cooking oil section.'],
  ['Turmeric Powder (Haldi)', 'Pantry', 'Aisle 4', 'Everest Spices', 'g', 3200, 1500, 6000, 0.24, 0.36, 300, 'Keep airtight to preserve aroma.'],
  ['Red Chilli Powder', 'Pantry', 'Aisle 4', 'MDH Spices', 'g', 900, 1500, 5000, 0.34, 0.48, 300, 'Low stock — spicy Kashmiri blend.'],
  ['Coriander Powder (Dhania)', 'Pantry', 'Aisle 4', 'Everest Spices', 'g', 2800, 1200, 5000, 0.20, 0.30, 300, 'Spice rack row 2.'],
  ['Cumin Seeds (Jeera)', 'Pantry', 'Aisle 4', 'MDH Spices', 'g', 1400, 800, 3000, 0.42, 0.62, 365, 'Whole spice dispenser.'],
  ['Garam Masala Blend', 'Pantry', 'Aisle 4', 'MDH Spices', 'g', 600, 750, 2500, 0.68, 0.96, 270, 'Small spice pack / loose weight.'],

  // Dairy & Eggs (10)
  ['Fresh Paneer (Malai)', 'Dairy & Eggs', 'Cooler A1', 'Amul Dairy', 'g', 2500, 2000, 6000, 0.36, 0.46, 5, 'Maintain cooler at 2–4°C.'],
  ['Salted Butter', 'Dairy & Eggs', 'Cooler A1', 'Amul Dairy', 'g', 3000, 1500, 6000, 0.48, 0.58, 90, 'Fast-selling breakfast item.'],
  ['Pure Desi Cow Ghee', 'Dairy & Eggs', 'Cooler A1', 'Nandini Dairy', 'kg', 12, 6, 20, 560, 695, 240, 'Store tightly capped.'],
  ['Fresh Thick Curd (Dahi)', 'Dairy & Eggs', 'Cooler A2', 'Mother Dairy', 'kg', 8, 10, 30, 58, 76, 4, 'Low stock — daily morning restock.'],
  ['Mozzarella Cheese (Grated)', 'Dairy & Eggs', 'Cooler A2', 'Amul Dairy', 'g', 1800, 1000, 4000, 0.46, 0.62, 60, 'Popular weekend baking stock.'],
  ['Cheddar Cheese Block', 'Dairy & Eggs', 'Cooler A2', 'Britannia Dairy', 'g', 1400, 800, 3000, 0.52, 0.68, 75, 'Check vacuum seal.'],
  ['Full Cream Milk Powder', 'Dairy & Eggs', 'Cooler A2', 'Nestle Everyday', 'g', 2200, 1000, 4500, 0.44, 0.58, 180, 'Tea whitener display shelf.'],
  ['Fresh Cream (Low Fat)', 'Dairy & Eggs', 'Cooler A2', 'Amul Dairy', 'g', 1500, 1000, 3500, 0.24, 0.32, 45, 'Chilled dessert section.'],
  ['Greek Yogurt (Plain)', 'Dairy & Eggs', 'Cooler A2', 'Epigamia', 'g', 950, 1000, 3000, 0.38, 0.52, 7, 'Rotate earliest expiry forward.'],
  ['Khoya (Mawa)', 'Dairy & Eggs', 'Cooler A1', 'Local Dairy Co.', 'g', 0, 1000, 3000, 0.32, 0.44, 4, 'Out of stock — festival demand.'],

  // Bakery (8)
  ['Whole Wheat Bread', 'Bakery', 'Aisle 5', 'Harvest Gold', 'g', 4200, 2000, 8000, 0.08, 0.12, 4, '400g standard weight equivalent.'],
  ['White Sandwich Bread', 'Bakery', 'Aisle 5', 'Britannia Bakery', 'g', 3600, 2000, 7500, 0.07, 0.10, 4, 'Daily morning rack delivery.'],
  ['Pav Buns (Soft)', 'Bakery', 'Aisle 5', 'Local Bakehouse', 'g', 1500, 1200, 4000, 0.09, 0.14, 3, 'Evening peak demand.'],
  ['Suji Toast Rusk', 'Bakery', 'Aisle 5', 'Britannia Bakery', 'g', 3800, 1500, 6000, 0.14, 0.20, 90, 'Tea-time rack.'],
  ['Multigrain Burger Buns', 'Bakery', 'Aisle 5', 'Harvest Gold', 'g', 900, 1000, 3000, 0.12, 0.18, 5, 'Low stock — weekend prep.'],
  ['Butter Croissants', 'Bakery', 'Aisle 5', 'OvenFresh Bakery', 'g', 750, 600, 2000, 0.34, 0.48, 3, 'Display inside glass dome.'],
  ['Jeera Khari Biscuits', 'Bakery', 'Aisle 5', 'Local Bakehouse', 'g', 2200, 1000, 4000, 0.22, 0.32, 60, 'Stack flat to prevent breakage.'],
  ['Plum Fruit Cake', 'Bakery', 'Aisle 5', 'Britannia Bakery', 'g', 1400, 800, 3000, 0.28, 0.40, 45, 'Individually wrapped slices.'],

  // Meat & Seafood (8)
  ['Chicken Curry Cut (Skinless)', 'Meat & Seafood', 'Service Case', 'Licious Fresh', 'kg', 12, 6, 25, 195, 255, 2, 'Keep chilled on ice bed.'],
  ['Chicken Breast (Boneless)', 'Meat & Seafood', 'Service Case', 'Licious Fresh', 'kg', 9, 5, 20, 265, 345, 2, 'High-protein bestseller.'],
  ['Chicken Wings', 'Meat & Seafood', 'Service Case', 'Venkys Fresh', 'g', 2800, 1500, 5000, 0.18, 0.26, 2, 'Check temp log twice daily.'],
  ['Mutton Curry Cut (Fresh)', 'Meat & Seafood', 'Service Case', 'Local Meat House', 'kg', 4, 5, 15, 680, 820, 2, 'Low stock — weekend preorder.'],
  ['Rohu Fish Steaks', 'Meat & Seafood', 'Service Case', 'Coastal Catch', 'kg', 6, 4, 14, 240, 320, 2, 'Fresh river catch.'],
  ['King Fish (Surmai)', 'Meat & Seafood', 'Service Case', 'Coastal Catch', 'g', 1600, 1000, 4000, 0.65, 0.85, 2, 'Keep wrapped over crushed ice.'],
  ['Medium Prawns (Cleaned)', 'Meat & Seafood', 'Service Case', 'Coastal Catch', 'g', 0, 1000, 3500, 0.48, 0.66, 2, 'Out of stock — awaiting boat delivery.'],
  ['Chicken Keema (Minced)', 'Meat & Seafood', 'Service Case', 'Licious Fresh', 'g', 2200, 1000, 4000, 0.24, 0.34, 2, 'Sealed chilled trays.'],

  // Snacks (12)
  ['Raw Almonds (California)', 'Snacks', 'Aisle 6', 'Nutraj Dry Fruits', 'g', 3500, 1500, 6000, 0.72, 0.98, 240, 'Bulk dry fruit counter.'],
  ['Whole Cashews (W320)', 'Snacks', 'Aisle 6', 'Nutraj Dry Fruits', 'g', 2600, 1200, 5000, 0.78, 1.05, 240, 'Vacuum pack backup stock.'],
  ['Green Raisins (Kishmish)', 'Snacks', 'Aisle 6', 'Nutraj Dry Fruits', 'g', 2900, 1200, 5000, 0.34, 0.48, 210, 'Sweet baking & snacking.'],
  ['Roasted Pistachios', 'Snacks', 'Aisle 6', 'Happilo', 'g', 850, 1000, 3000, 0.98, 1.32, 210, 'Low stock — salted shell-on.'],
  ['Aloo Bhujia Namkeen', 'Snacks', 'Aisle 6', 'Haldirams', 'g', 6000, 2500, 12000, 0.20, 0.28, 150, 'Snack wall display.'],
  ['Moong Dal Namkeen', 'Snacks', 'Aisle 6', 'Haldirams', 'g', 4200, 2000, 9000, 0.22, 0.30, 150, 'Popular travel snack.'],
  ['Salted Peanuts', 'Snacks', 'Aisle 6', 'Bikaji Foods', 'g', 3800, 1500, 7000, 0.14, 0.22, 150, 'Dry roasted batch.'],
  ['Fox Nuts (Makhana)', 'Snacks', 'Aisle 6', 'Farmley', 'g', 1600, 800, 3500, 0.68, 0.95, 180, 'Healthy fasting snack.'],
  ['Dates (Kimia)', 'Snacks', 'Aisle 6', 'Lion Dates', 'g', 2400, 1000, 4500, 0.36, 0.52, 180, 'Keep sealed away from heat.'],
  ['Marie Tea Biscuits', 'Snacks', 'Aisle 6', 'Britannia', 'g', 5200, 2000, 10000, 0.12, 0.17, 180, 'Bulk family packs.'],
  ['Salted Potato Chips', 'Snacks', 'Aisle 6', 'Lays India', 'g', 2800, 1500, 6000, 0.28, 0.38, 120, 'Avoid crushing top cartons.'],
  ['Dark Chocolate Bar', 'Snacks', 'Aisle 6', 'Amul Chocolates', 'g', 1200, 800, 3000, 0.65, 0.92, 240, 'Keep below 22°C.'],

  // Beverages (8)
  ['Assam Leaf Tea', 'Beverages', 'Aisle 7', 'Tata Tea', 'g', 4500, 2000, 8000, 0.42, 0.56, 300, 'Strong CTC breakfast blend.'],
  ['Darjeeling Green Tea', 'Beverages', 'Aisle 7', 'Organic India', 'g', 1200, 600, 2500, 0.95, 1.35, 300, 'Loose leaf tin refill.'],
  ['Instant Coffee Powder', 'Beverages', 'Aisle 7', 'Nescafe India', 'g', 1800, 800, 3500, 1.15, 1.55, 365, 'Store away from moisture.'],
  ['South Indian Filter Coffee', 'Beverages', 'Aisle 7', 'Bru / Cothas', 'g', 950, 1000, 3000, 0.58, 0.78, 240, '80:20 coffee-chicory roast.'],
  ['Cocoa Drinking Chocolate', 'Beverages', 'Aisle 7', 'Cadbury India', 'g', 2100, 1000, 4000, 0.44, 0.60, 300, 'Kids beverage aisle.'],
  ['Malted Health Drink', 'Beverages', 'Aisle 7', 'Horlicks', 'g', 3400, 1500, 6000, 0.46, 0.62, 300, 'Classic malt refill pouches.'],
  ['Glucose Energy Powder', 'Beverages', 'Aisle 7', 'Glucon-D', 'g', 2600, 1000, 5000, 0.24, 0.34, 300, 'Summer demand spike item.'],
  ['Instant Lemonade Mix', 'Beverages', 'Aisle 7', 'Rasna', 'g', 1900, 800, 3500, 0.22, 0.32, 240, 'Quick drink counter.'],

  // Frozen (6)
  ['Frozen Green Peas', 'Frozen', 'Freezer 1', 'Safal Frozen', 'kg', 18, 8, 35, 110, 148, 270, 'Keep freezer at -18°C.'],
  ['Frozen Sweet Corn', 'Frozen', 'Freezer 1', 'Safal Frozen', 'kg', 14, 6, 28, 125, 168, 270, 'Top-loading freezer rack.'],
  ['Frozen French Fries', 'Frozen', 'Freezer 1', 'McCain India', 'kg', 11, 6, 24, 155, 215, 270, 'Popular party snack.'],
  ['Frozen Mixed Berries', 'Frozen', 'Freezer 2', 'Cascade Harvest', 'g', 1800, 1000, 4000, 0.56, 0.80, 210, 'Smoothie freezer shelf.'],
  ['Frozen Paneer Tikka', 'Frozen', 'Freezer 2', 'McCain India', 'g', 1200, 1000, 3500, 0.48, 0.68, 180, 'Ready-to-cook frozen range.'],
  ['Frozen Spinach (Palak)', 'Frozen', 'Freezer 2', 'Safal Frozen', 'g', 900, 1000, 3000, 0.16, 0.24, 240, 'Low stock — blanched cubes.'],

  // Household (6)
  ['Washing Detergent Powder', 'Household', 'Aisle 8', 'Surf Excel', 'kg', 26, 12, 50, 128, 165, null, 'Heavy bag bottom rack.'],
  ['Dishwash Bar / Paste', 'Household', 'Aisle 8', 'Vim Care', 'g', 4500, 2000, 9000, 0.11, 0.16, null, 'Kitchen cleaning section.'],
  ['Bathing Soap Bars', 'Household', 'Aisle 8', 'Dove / Lux', 'g', 3200, 1500, 6000, 0.34, 0.46, null, 'Stocked by pack weight.'],
  ['Naphthalene / Odour Balls', 'Household', 'Aisle 8', 'CleanHome Supply', 'g', 1400, 600, 2500, 0.28, 0.42, null, 'Store sealed away from food.'],
  ['Baking Soda (Cleaning)', 'Household', 'Aisle 8', 'CleanHome Supply', 'g', 2800, 1000, 5000, 0.09, 0.15, null, 'Multipurpose household pouch.'],
  ['Bleaching Powder', 'Household', 'Aisle 8', 'CleanHome Supply', 'kg', 0, 5, 20, 48, 72, null, 'Out of stock — hygiene aisle.'],
];

// 100 realistic Indian grocery items measured strictly in grams (g) and kilograms (kg) with INR prices
export function buildSampleProducts(): ProductFormInput[] {
  return SAMPLE_GROCERY_SPECS.map(
    ([name, category, aisle, supplier, unit, quantity, minThreshold, targetPar, unitCost, unitPrice, expiryDays, notes], idx) => ({
      barcode: `89010000${String(idx + 1).padStart(4, '0')}`,
      name,
      category,
      aisle,
      supplier,
      unit,
      quantity,
      minThreshold,
      targetPar,
      unitCost,
      unitPrice,
      expiryDate: expiryDays !== null ? addDaysIso(expiryDays) : '',
      notes,
    }),
  );
}
