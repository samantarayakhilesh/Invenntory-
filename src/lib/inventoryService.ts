import {
  collection,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type WriteBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  Bill,
  CreateBillInput,
  CurrencyCode,
  MovementType,
  Product,
  ProductFormInput,
  StockAlert,
  StoreConfig,
} from './types';
import {
  buildSampleProducts,
  generateInvoiceNumber,
  LIMITS,
  sanitizeBarcode,
  validateProductInput,
} from './validation';

function clampQty(n: number): number {
  const safe = Number.isFinite(n) ? n : 0;
  return Math.max(LIMITS.qtyMin, Math.min(LIMITS.qtyMax, Math.round(safe * 100) / 100));
}

function clampSignedDelta(n: number): number {
  const safe = Number.isFinite(n) ? n : 0;
  return Math.max(-LIMITS.qtyMax, Math.min(LIMITS.qtyMax, Math.round(safe * 100) / 100));
}

function clampPrice(n: number): number {
  const safe = Number.isFinite(n) ? n : 0;
  return Math.max(LIMITS.priceMin, Math.min(LIMITS.priceMax, Math.round(safe * 100) / 100));
}

function normalizeInternalCode(raw: string): string {
  const clean = sanitizeBarcode(raw);
  return clean.length >= LIMITS.barcodeMin ? clean : 'SKU-INTERNAL';
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_\-]+$/;

function buildAlertPayload(
  storeId: string,
  productId: string,
  productName: string,
  barcode: string,
  category: Product['category'],
  newQty: number,
  threshold: number,
  isNewAlertDoc: boolean,
) {
  const isOut = newQty <= 0;
  const isLow = newQty <= threshold;
  const status = isLow ? 'open' : 'resolved';
  const severity = isOut ? 'critical' : 'warning';
  const reason = isOut ? 'out_of_stock' : 'low_stock';

  const base = {
    productId,
    productName: productName.slice(0, LIMITS.productNameMax),
    barcode: normalizeInternalCode(barcode),
    category,
    severity,
    reason,
    currentQty: clampQty(newQty),
    threshold: clampQty(threshold),
    status,
    ownerId: storeId,
    updatedAt: serverTimestamp(),
    resolvedAt: status === 'resolved' ? serverTimestamp() : null,
  };

  if (isNewAlertDoc) {
    return { ...base, createdAt: serverTimestamp() };
  }
  return base;
}

function applyAlertSync(
  batch: WriteBatch,
  storeId: string,
  existingAlert: StockAlert | undefined,
  productId: string,
  productName: string,
  barcode: string,
  category: Product['category'],
  newQty: number,
  threshold: number,
) {
  const alertRef = doc(db, 'stores', storeId, 'alerts', productId);
  const needsOpen = newQty <= threshold;

  if (!existingAlert && needsOpen) {
    batch.set(
      alertRef,
      buildAlertPayload(storeId, productId, productName, barcode, category, newQty, threshold, true),
    );
  } else if (existingAlert) {
    if (needsOpen || existingAlert.status === 'open') {
      batch.update(
        alertRef,
        buildAlertPayload(storeId, productId, productName, barcode, category, newQty, threshold, false),
      );
    }
  }
}

export async function ensureStoreExists(
  storeId: string,
  displayName: string | null,
): Promise<StoreConfig> {
  const storeRef = doc(db, 'stores', storeId);
  try {
    const snap = await getDoc(storeRef);
    if (snap.exists()) {
      return { id: snap.id, ...(snap.data() as Omit<StoreConfig, 'id'>) };
    }

    const firstWord = (displayName || 'Market').trim().split(/\s+/)[0] || 'Market';
    const defaultName = `${firstWord}'s Grocery`.slice(0, LIMITS.storeNameMax);
    const payload = {
      name: defaultName,
      ownerId: storeId,
      currency: 'INR' as CurrencyCode,
      soundAlerts: true,
      seeded: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(storeRef, payload);
    const createdSnap = await getDoc(storeRef);
    return { id: createdSnap.id, ...(createdSnap.data() as Omit<StoreConfig, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stores/${storeId}`);
  }
}

export async function updateStoreSettings(
  storeId: string,
  updates: Partial<Pick<StoreConfig, 'name' | 'currency' | 'soundAlerts'>>,
): Promise<void> {
  const storeRef = doc(db, 'stores', storeId);
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  let hasField = false;
  if (typeof updates.name === 'string') {
    const trimmed = updates.name.trim().slice(0, LIMITS.storeNameMax);
    if (trimmed.length < LIMITS.storeNameMin) {
      throw new Error('Store name cannot be empty.');
    }
    payload.name = trimmed;
    hasField = true;
  }
  if (updates.currency) {
    payload.currency = updates.currency;
    hasField = true;
  }
  if (typeof updates.soundAlerts === 'boolean') {
    payload.soundAlerts = updates.soundAlerts;
    hasField = true;
  }
  if (!hasField) return;

  try {
    await updateDoc(storeRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `stores/${storeId}`);
  }
}

export async function createProduct(
  storeId: string,
  actorUid: string,
  actorName: string,
  input: ProductFormInput,
): Promise<string> {
  const validationError = validateProductInput(input);
  if (validationError) {
    throw new Error(validationError);
  }

  const barcode = normalizeInternalCode(input.barcode);
  const productRef = doc(collection(db, 'stores', storeId, 'products'));
  const movementRef = doc(collection(db, 'stores', storeId, 'movements'));
  const quantity = clampQty(input.quantity);
  const minThreshold = clampQty(input.minThreshold);
  const targetPar = clampQty(Math.max(input.targetPar, minThreshold));
  const cleanName = input.name.trim().slice(0, LIMITS.productNameMax);

  const batch = writeBatch(db);
  batch.set(productRef, {
    barcode,
    name: cleanName,
    category: input.category,
    aisle: input.aisle.trim().slice(0, LIMITS.aisleMax),
    supplier: input.supplier.trim().slice(0, LIMITS.supplierMax),
    unit: input.unit,
    quantity,
    minThreshold,
    targetPar,
    unitCost: clampPrice(input.unitCost),
    unitPrice: clampPrice(input.unitPrice),
    expiryDate: input.expiryDate.trim(),
    notes: input.notes.trim().slice(0, LIMITS.notesMax),
    ownerId: storeId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(movementRef, {
    productId: productRef.id,
    productName: cleanName,
    barcode,
    type: 'initial' as MovementType,
    delta: quantity,
    previousQty: 0,
    newQty: quantity,
    note: 'Product registered in inventory',
    actorUid,
    actorName: actorName.trim().slice(0, LIMITS.actorNameMax),
    ownerId: storeId,
    createdAt: serverTimestamp(),
  });

  if (quantity <= minThreshold) {
    const alertRef = doc(db, 'stores', storeId, 'alerts', productRef.id);
    batch.set(
      alertRef,
      buildAlertPayload(
        storeId,
        productRef.id,
        cleanName,
        barcode,
        input.category,
        quantity,
        minThreshold,
        true,
      ),
    );
  }

  try {
    await batch.commit();
    return productRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stores/${storeId}/products/${productRef.id}`);
  }
}

export async function updateProductDetails(
  storeId: string,
  product: Product,
  input: ProductFormInput,
  existingAlert: StockAlert | undefined,
  actorUid: string,
  actorName: string,
): Promise<void> {
  const validationError = validateProductInput(input);
  if (validationError) {
    throw new Error(validationError);
  }

  const barcode = normalizeInternalCode(input.barcode);
  const newQty = clampQty(input.quantity);
  const minThreshold = clampQty(input.minThreshold);
  const targetPar = clampQty(Math.max(input.targetPar, minThreshold));
  const cleanName = input.name.trim().slice(0, LIMITS.productNameMax);
  const productRef = doc(db, 'stores', storeId, 'products', product.id);
  const batch = writeBatch(db);

  batch.update(productRef, {
    barcode,
    name: cleanName,
    category: input.category,
    aisle: input.aisle.trim().slice(0, LIMITS.aisleMax),
    supplier: input.supplier.trim().slice(0, LIMITS.supplierMax),
    unit: input.unit,
    quantity: newQty,
    minThreshold,
    targetPar,
    unitCost: clampPrice(input.unitCost),
    unitPrice: clampPrice(input.unitPrice),
    expiryDate: input.expiryDate.trim(),
    notes: input.notes.trim().slice(0, LIMITS.notesMax),
    updatedAt: serverTimestamp(),
  });

  if (newQty !== product.quantity) {
    const movementRef = doc(collection(db, 'stores', storeId, 'movements'));
    batch.set(movementRef, {
      productId: product.id,
      productName: cleanName,
      barcode,
      type: 'adjustment' as MovementType,
      delta: clampSignedDelta(newQty - product.quantity),
      previousQty: product.quantity,
      newQty,
      note: 'Updated from product editor',
      actorUid,
      actorName: actorName.trim().slice(0, LIMITS.actorNameMax),
      ownerId: storeId,
      createdAt: serverTimestamp(),
    });
  }

  applyAlertSync(
    batch,
    storeId,
    existingAlert,
    product.id,
    cleanName,
    barcode,
    input.category,
    newQty,
    minThreshold,
  );

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stores/${storeId}/products/${product.id}`);
  }
}

export async function adjustProductStock(
  storeId: string,
  product: Product,
  delta: number,
  type: MovementType,
  note: string,
  existingAlert: StockAlert | undefined,
  actorUid: string,
  actorName: string,
): Promise<{ previousQty: number; newQty: number; alertState: 'none' | 'low_stock' | 'out_of_stock' | 'resolved' }> {
  if (!Number.isFinite(delta)) {
    throw new Error('Adjustment quantity must be a valid number.');
  }
  const previousQty = product.quantity;
  const newQty = clampQty(Math.max(0, previousQty + delta));
  const actualDelta = clampSignedDelta(newQty - previousQty);

  if (actualDelta === 0 && delta !== 0 && previousQty === 0) {
    return { previousQty, newQty, alertState: 'out_of_stock' };
  }
  if (actualDelta === 0) {
    return { previousQty, newQty, alertState: 'none' };
  }

  const productRef = doc(db, 'stores', storeId, 'products', product.id);
  const movementRef = doc(collection(db, 'stores', storeId, 'movements'));
  const batch = writeBatch(db);

  batch.update(productRef, {
    quantity: newQty,
    updatedAt: serverTimestamp(),
  });

  batch.set(movementRef, {
    productId: product.id,
    productName: product.name.slice(0, LIMITS.productNameMax),
    barcode: normalizeInternalCode(product.barcode),
    type,
    delta: actualDelta,
    previousQty,
    newQty,
    note: note.trim().slice(0, LIMITS.movementNoteMax),
    actorUid,
    actorName: actorName.trim().slice(0, LIMITS.actorNameMax),
    ownerId: storeId,
    createdAt: serverTimestamp(),
  });

  applyAlertSync(
    batch,
    storeId,
    existingAlert,
    product.id,
    product.name,
    product.barcode,
    product.category,
    newQty,
    product.minThreshold,
  );

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stores/${storeId}/products/${product.id}`);
  }

  if (newQty <= 0) return { previousQty, newQty, alertState: 'out_of_stock' };
  if (newQty <= product.minThreshold) return { previousQty, newQty, alertState: 'low_stock' };
  if (previousQty <= product.minThreshold && newQty > product.minThreshold) {
    return { previousQty, newQty, alertState: 'resolved' };
  }
  return { previousQty, newQty, alertState: 'none' };
}

export async function deleteProductWithAlert(
  storeId: string,
  productId: string,
  _hasAlert: boolean,
): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'stores', storeId, 'products', productId));
  // Deleting a non-existent alert doc is a safe no-op and prevents orphan alerts
  batch.delete(doc(db, 'stores', storeId, 'alerts', productId));
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `stores/${storeId}/products/${productId}`);
  }
}

export async function seedSampleGroceryInventory(
  storeId: string,
  actorUid: string,
  actorName: string,
  existingProducts: Pick<Product, 'barcode' | 'name'>[] = [],
): Promise<number> {
  const storeRef = doc(db, 'stores', storeId);
  const storeSnap = await getDoc(storeRef);
  const alreadySeeded = storeSnap.exists() && storeSnap.data().seeded === true;

  const existingBarcodes = new Set(existingProducts.map((p) => normalizeInternalCode(p.barcode)));
  const existingNames = new Set(existingProducts.map((p) => p.name.trim().toLowerCase()));
  const slotsRemaining = Math.max(0, 100 - existingProducts.length);
  if (slotsRemaining === 0) {
    return 0;
  }

  const samples = buildSampleProducts()
    .filter(
      (item) =>
        !existingBarcodes.has(normalizeInternalCode(item.barcode)) &&
        !existingNames.has(item.name.trim().toLowerCase()),
    )
    .slice(0, slotsRemaining);

  if (samples.length === 0) {
    return 0;
  }

  const CHUNK_SIZE = 25; // max ~76 ops per batch (well below Firestore's 500-op limit)
  try {
    for (let i = 0; i < samples.length; i += CHUNK_SIZE) {
      const chunk = samples.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);

      if (i === 0 && !alreadySeeded) {
        batch.update(storeRef, {
          seeded: true,
          updatedAt: serverTimestamp(),
        });
      }

      for (const item of chunk) {
        const productRef = doc(collection(db, 'stores', storeId, 'products'));
        batch.set(productRef, {
          ...item,
          unitCost: clampPrice(item.unitCost),
          unitPrice: clampPrice(item.unitPrice),
          ownerId: storeId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (item.quantity <= item.minThreshold) {
          const alertRef = doc(db, 'stores', storeId, 'alerts', productRef.id);
          batch.set(
            alertRef,
            buildAlertPayload(
              storeId,
              productRef.id,
              item.name,
              item.barcode,
              item.category,
              item.quantity,
              item.minThreshold,
              true,
            ),
          );
        }

        const movementRef = doc(collection(db, 'stores', storeId, 'movements'));
        batch.set(movementRef, {
          productId: productRef.id,
          productName: item.name,
          barcode: item.barcode,
          type: 'initial' as MovementType,
          delta: item.quantity,
          previousQty: 0,
          newQty: item.quantity,
          note: `Stock catalog loaded by ${actorName.slice(0, 40)}`,
          actorUid,
          actorName: actorName.trim().slice(0, LIMITS.actorNameMax),
          ownerId: storeId,
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();
    }
    return samples.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stores/${storeId}`);
  }
}

export async function completeBill(
  storeId: string,
  input: CreateBillInput,
  productsById: Map<string, Product>,
  alertsByProductId: Map<string, StockAlert>,
  actorUid: string,
  actorName: string,
): Promise<Bill> {
  if (input.items.length === 0) {
    throw new Error('Add at least one item to complete the bill.');
  }
  if (input.items.length > LIMITS.billItemsMax) {
    throw new Error(`A bill can contain up to ${LIMITS.billItemsMax} items.`);
  }

  const round2 = (n: number) => Math.round(n * 100) / 100;
  const seenIds = new Set<string>();
  const cleanItems = input.items.map((item) => {
    if (!VALID_ID_REGEX.test(item.productId)) {
      throw new Error(`Invalid product reference for ${item.productName}.`);
    }
    if (seenIds.has(item.productId)) {
      throw new Error(`Duplicate line item detected for ${item.productName}.`);
    }
    seenIds.add(item.productId);
    if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
      throw new Error(`Quantity for ${item.productName} must be greater than 0.`);
    }
    if (!Number.isFinite(item.unitPrice) || item.unitPrice < 0) {
      throw new Error(`Unit price for ${item.productName} must be a valid non-negative number.`);
    }
    const qty = clampQty(item.quantity);
    if (qty <= 0) {
      throw new Error(`Quantity for ${item.productName} must be greater than 0.`);
    }
    const price = clampPrice(item.unitPrice);
    return {
      productId: item.productId,
      productName: item.productName.trim().slice(0, LIMITS.productNameMax),
      unit: item.unit,
      quantity: qty,
      unitPrice: price,
      lineTotal: round2(qty * price),
    };
  });

  const subtotal = round2(cleanItems.reduce((sum, item) => sum + item.lineTotal, 0));
  const rawDiscountValue = Math.max(0, Number.isFinite(input.discountValue) ? input.discountValue : 0);
  const discountValue =
    input.discountType === 'percent' ? Math.min(100, rawDiscountValue) : Math.min(10_000_000, rawDiscountValue);
  const discountAmount = round2(
    input.discountType === 'percent'
      ? Math.min(subtotal, (subtotal * discountValue) / 100)
      : Math.min(subtotal, discountValue),
  );
  const taxableBase = Math.max(0, subtotal - discountAmount);
  const taxRate = Math.max(0, Math.min(100, Number.isFinite(input.taxRate) ? input.taxRate : 0));
  const taxAmount = round2((taxableBase * taxRate) / 100);
  const total = round2(taxableBase + taxAmount);
  if (subtotal > 10_000_000 || total > 10_000_000) {
    throw new Error('Bill total exceeds the maximum supported invoice limit (10,000,000).');
  }
  const safePaidInput = Number.isFinite(input.amountPaid) ? input.amountPaid : total;
  const amountPaid =
    input.paymentMethod === 'cash'
      ? Math.min(10_000_000, Math.max(total, round2(safePaidInput)))
      : total;
  const changeDue = input.paymentMethod === 'cash' ? round2(Math.max(0, amountPaid - total)) : 0;

  const invoiceNumber = generateInvoiceNumber();
  const billRef = doc(collection(db, 'stores', storeId, 'bills'));
  const cleanCustomer = (input.customerName.trim() || 'Walk-in Customer').slice(0, LIMITS.customerNameMax);
  const cleanPhone = input.customerPhone.trim().slice(0, LIMITS.customerPhoneMax);
  const cleanNote = input.note.trim().slice(0, LIMITS.billNoteMax);
  const cleanCashier = actorName.trim().slice(0, LIMITS.actorNameMax);

  const batch = writeBatch(db);

  batch.set(billRef, {
    invoiceNumber,
    customerName: cleanCustomer,
    customerPhone: cleanPhone,
    paymentMethod: input.paymentMethod,
    items: cleanItems,
    subtotal,
    discountType: input.discountType,
    discountValue: round2(discountValue),
    discountAmount,
    taxRate: round2(taxRate),
    taxAmount,
    total,
    amountPaid,
    changeDue,
    note: cleanNote,
    cashierUid: actorUid,
    cashierName: cleanCashier,
    ownerId: storeId,
    createdAt: serverTimestamp(),
  });

  for (const item of cleanItems) {
    const product = productsById.get(item.productId);
    if (!product) {
      throw new Error(`${item.productName} is no longer in inventory.`);
    }
    if (item.quantity > product.quantity) {
      throw new Error(`Only ${product.quantity} ${product.unit} available for ${product.name}.`);
    }

    const previousQty = product.quantity;
    const newQty = clampQty(Math.max(0, previousQty - item.quantity));
    const productRef = doc(db, 'stores', storeId, 'products', product.id);
    batch.update(productRef, {
      quantity: newQty,
      updatedAt: serverTimestamp(),
    });

    const movementRef = doc(collection(db, 'stores', storeId, 'movements'));
    batch.set(movementRef, {
      productId: product.id,
      productName: product.name.slice(0, LIMITS.productNameMax),
      barcode: normalizeInternalCode(product.barcode),
      type: 'sale' as MovementType,
      delta: -item.quantity,
      previousQty,
      newQty,
      note: `Invoice ${invoiceNumber} · ${cleanCustomer}`.slice(0, LIMITS.movementNoteMax),
      actorUid,
      actorName: cleanCashier,
      ownerId: storeId,
      createdAt: serverTimestamp(),
    });

    applyAlertSync(
      batch,
      storeId,
      alertsByProductId.get(product.id),
      product.id,
      product.name,
      product.barcode,
      product.category,
      newQty,
      product.minThreshold,
    );
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stores/${storeId}/bills/${billRef.id}`);
  }

  return {
    id: billRef.id,
    invoiceNumber,
    customerName: cleanCustomer,
    customerPhone: cleanPhone,
    paymentMethod: input.paymentMethod,
    items: cleanItems,
    subtotal,
    discountType: input.discountType,
    discountValue: round2(discountValue),
    discountAmount,
    taxRate: round2(taxRate),
    taxAmount,
    total,
    amountPaid,
    changeDue,
    note: cleanNote,
    cashierUid: actorUid,
    cashierName: cleanCashier,
    ownerId: storeId,
    createdAt: null,
  };
}

export function exportReorderCsv(products: Product[], storeName: string) {
  const needsReorder = products.filter((p) => p.quantity <= p.minThreshold);
  const rows = [
    ['Product Name', 'Category', 'Aisle', 'Supplier', 'On Hand', 'Min Threshold', 'Target Par', 'Suggested Order Qty', 'Unit', 'Unit Cost', 'Est. Order Cost'],
    ...needsReorder.map((p) => {
      const suggested = Math.max(0, p.targetPar - p.quantity);
      return [
        p.name,
        p.category,
        p.aisle,
        p.supplier,
        String(p.quantity),
        String(p.minThreshold),
        String(p.targetPar),
        String(suggested),
        p.unit,
        p.unitCost.toFixed(2),
        (suggested * p.unitCost).toFixed(2),
      ];
    }),
  ];

  const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;
  const csv = rows.map((row) => row.map(escapeCsv).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeName = storeName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'store';
  link.href = url;
  link.download = `${safeName}-reorder-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
