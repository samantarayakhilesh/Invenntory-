import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { CurrencyCode, Product, ProductCategory, ProductFormInput, ProductUnit } from '../lib/types';
import {
  generateInternalSku,
  LIMITS,
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
  UNIT_LABELS,
  validateProductInput,
} from '../lib/validation';

interface ProductFormModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (input: ProductFormInput) => Promise<void>;
  editingProduct?: Product | null;
  currency: CurrencyCode;
}

export function ProductFormModal({
  open,
  onClose,
  onSave,
  editingProduct,
  currency,
}: ProductFormModalProps) {
  const [form, setForm] = useState<ProductFormInput>({
    barcode: '',
    name: '',
    category: 'Pantry',
    aisle: '',
    supplier: '',
    unit: 'kg',
    quantity: 0,
    minThreshold: 5,
    targetPar: 20,
    unitCost: 0,
    unitPrice: 0,
    expiryDate: '',
    notes: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingProduct) {
      setForm({
        barcode: editingProduct.barcode,
        name: editingProduct.name,
        category: editingProduct.category,
        aisle: editingProduct.aisle,
        supplier: editingProduct.supplier,
        unit: editingProduct.unit,
        quantity: editingProduct.quantity,
        minThreshold: editingProduct.minThreshold,
        targetPar: editingProduct.targetPar,
        unitCost: editingProduct.unitCost,
        unitPrice: editingProduct.unitPrice,
        expiryDate: editingProduct.expiryDate,
        notes: editingProduct.notes,
      });
    } else {
      setForm({
        barcode: generateInternalSku(),
        name: '',
        category: 'Produce',
        aisle: '',
        supplier: '',
        unit: 'kg',
        quantity: 0,
        minThreshold: 6,
        targetPar: 24,
        unitCost: 0,
        unitPrice: 0,
        expiryDate: '',
        notes: '',
      });
    }
  }, [open, editingProduct]);

  if (!open) return null;

  const marginPct =
    Number.isFinite(form.unitPrice) && form.unitPrice > 0 && Number.isFinite(form.unitCost)
      ? Math.round(((form.unitPrice - form.unitCost) / form.unitPrice) * 100)
      : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanInput: ProductFormInput = {
      ...form,
      barcode: form.barcode.trim() || generateInternalSku(),
    };
    const validationErr = validateProductInput(cleanInput);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onSave(cleanInput);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#111827]/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-form-title"
    >
      <div className="bg-white border border-[#E5E7EB] rounded-lg w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E5E7EB] flex items-center justify-between gap-4">
          <h2 id="product-form-title" className="text-base font-semibold text-[#111827]">
            {editingProduct ? 'Edit Product' : 'Add Product'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] rounded-md transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-5">
          {error && (
            <div role="alert" className="text-sm text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3.5 py-2.5">
              {error}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="pf-name" className="block text-xs font-medium text-[#374151] mb-1.5">
                Product name
              </label>
              <input
                id="pf-name"
                type="text"
                required
                maxLength={LIMITS.productNameMax}
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Organic Whole Milk (1 Gal)"
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:border-[#14532D] bg-white"
              />
            </div>

            <div>
              <label htmlFor="pf-category" className="block text-xs font-medium text-[#374151] mb-1.5">
                Department
              </label>
              <select
                id="pf-category"
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value as ProductCategory }))}
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:border-[#14532D] bg-white"
              >
                {PRODUCT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="pf-unit" className="block text-xs font-medium text-[#374151] mb-1.5">
                Unit of measure
              </label>
              <select
                id="pf-unit"
                value={form.unit}
                onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value as ProductUnit }))}
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:border-[#14532D] bg-white"
              >
                {PRODUCT_UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {UNIT_LABELS[unit]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="pf-aisle" className="block text-xs font-medium text-[#374151] mb-1.5">
                Aisle or cooler
              </label>
              <input
                id="pf-aisle"
                type="text"
                maxLength={LIMITS.aisleMax}
                value={form.aisle}
                onChange={(e) => setForm((f) => ({ ...f, aisle: e.target.value }))}
                placeholder="e.g. Cooler A1"
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:border-[#14532D] bg-white"
              />
            </div>

            <div>
              <label htmlFor="pf-supplier" className="block text-xs font-medium text-[#374151] mb-1.5">
                Supplier
              </label>
              <input
                id="pf-supplier"
                type="text"
                maxLength={LIMITS.supplierMax}
                value={form.supplier}
                onChange={(e) => setForm((f) => ({ ...f, supplier: e.target.value }))}
                placeholder="e.g. Clover Valley Dairy"
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:border-[#14532D] bg-white"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-[#E5E7EB] grid grid-cols-3 gap-4">
            <div>
              <label htmlFor="pf-qty" className="block text-xs font-medium text-[#374151] mb-1.5">
                On hand
              </label>
              <input
                id="pf-qty"
                type="number"
                min={0}
                max={LIMITS.qtyMax}
                step="any"
                required
                value={form.quantity}
                onChange={(e) => setForm((f) => ({ ...f, quantity: Number(e.target.value) }))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D1D5DB] rounded-md focus:border-[#14532D] bg-white"
              />
            </div>

            <div>
              <label htmlFor="pf-min" className="block text-xs font-medium text-[#374151] mb-1.5">
                Alert threshold
              </label>
              <input
                id="pf-min"
                type="number"
                min={0}
                max={LIMITS.qtyMax}
                step="any"
                required
                value={form.minThreshold}
                onChange={(e) => setForm((f) => ({ ...f, minThreshold: Number(e.target.value) }))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D1D5DB] rounded-md focus:border-[#14532D] bg-white"
              />
            </div>

            <div>
              <label htmlFor="pf-par" className="block text-xs font-medium text-[#374151] mb-1.5">
                Target par
              </label>
              <input
                id="pf-par"
                type="number"
                min={0}
                max={LIMITS.qtyMax}
                step="any"
                required
                value={form.targetPar}
                onChange={(e) => setForm((f) => ({ ...f, targetPar: Number(e.target.value) }))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D1D5DB] rounded-md focus:border-[#14532D] bg-white"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-[#E5E7EB] grid sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="pf-cost" className="block text-xs font-medium text-[#374151] mb-1.5">
                Cost / {form.unit} ({currency})
              </label>
              <input
                id="pf-cost"
                type="number"
                min={0}
                max={LIMITS.priceMax}
                step="any"
                value={form.unitCost}
                onChange={(e) => setForm((f) => ({ ...f, unitCost: Number(e.target.value) }))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D1D5DB] rounded-md focus:border-[#14532D] bg-white"
              />
            </div>

            <div>
              <label htmlFor="pf-price" className="block text-xs font-medium text-[#374151] mb-1.5">
                Price / {form.unit} ({currency}){marginPct !== null ? ` · ${marginPct}% margin` : ''}
              </label>
              <input
                id="pf-price"
                type="number"
                min={0}
                max={LIMITS.priceMax}
                step="any"
                value={form.unitPrice}
                onChange={(e) => setForm((f) => ({ ...f, unitPrice: Number(e.target.value) }))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D1D5DB] rounded-md focus:border-[#14532D] bg-white"
              />
            </div>

            <div>
              <label htmlFor="pf-expiry" className="block text-xs font-medium text-[#374151] mb-1.5">
                Expiry date (optional)
              </label>
              <input
                id="pf-expiry"
                type="date"
                value={form.expiryDate}
                onChange={(e) => setForm((f) => ({ ...f, expiryDate: e.target.value }))}
                className="w-full px-3 py-2 text-sm font-mono border border-[#D1D5DB] rounded-md focus:border-[#14532D] bg-white"
              />
            </div>
          </div>

          <div>
            <label htmlFor="pf-notes" className="block text-xs font-medium text-[#374151] mb-1.5">
              Notes (optional)
            </label>
            <textarea
              id="pf-notes"
              rows={2}
              maxLength={LIMITS.notesMax}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="Delivery schedule, temperature rule, or shelf rotation note..."
              className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:border-[#14532D] bg-white resize-none"
            />
          </div>

          <div className="pt-4 border-t border-[#E5E7EB] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#374151] border border-[#D1D5DB] hover:bg-[#F9FAFB] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#14532D] hover:bg-[#0F3F22] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              {submitting ? 'Saving...' : editingProduct ? 'Save Changes' : 'Add Product'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
