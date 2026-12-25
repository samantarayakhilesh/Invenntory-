import { useEffect, useState } from 'react';
import { X, Pencil, Trash2, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import type { CurrencyCode, MovementType, Product } from '../lib/types';
import { formatCurrency, formatWeightEquivalent, getDaysUntilExpiry, getStockHealth, LIMITS } from '../lib/validation';

interface ProductDetailDrawerProps {
  product: Product | null;
  currency: CurrencyCode;
  onClose: () => void;
  onEdit: (product: Product) => void;
  onDelete: (product: Product) => Promise<void>;
  onAdjustStock: (product: Product, delta: number, type: MovementType, note: string) => Promise<void>;
}

export function ProductDetailDrawer({
  product,
  currency,
  onClose,
  onEdit,
  onDelete,
  onAdjustStock,
}: ProductDetailDrawerProps) {
  const [qtyInput, setQtyInput] = useState(1);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setQtyInput(product?.unit === 'g' ? 100 : 1);
    setNote('');
    setConfirmDelete(false);
    setError(null);
  }, [product?.id, product?.unit]);

  if (!product) return null;

  const health = getStockHealth(product);
  const daysLeft = getDaysUntilExpiry(product.expiryDate);
  const parPct = product.targetPar > 0 ? Math.min(100, Math.round((product.quantity / product.targetPar) * 100)) : 100;
  const restockGap = Math.max(0, product.targetPar - product.quantity);

  const handleAdjust = async (delta: number, type: MovementType, defaultNote: string) => {
    setBusy(true);
    setError(null);
    try {
      await onAdjustStock(product, delta, type, note.trim() || defaultNote);
      setNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update stock.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    setError(null);
    try {
      await onDelete(product);
      setConfirmDelete(false);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete product.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#111827]/40" role="dialog" aria-modal="true">
      <div className="w-full max-w-md bg-white border-l border-[#E5E7EB] h-full flex flex-col">
        <div className="px-6 py-4 border-b border-[#E5E7EB] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#111827] truncate">{product.name}</h2>
            <p className="text-xs text-[#6B7280]">
              {product.category}
              {product.aisle ? ` · ${product.aisle}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="p-1.5 text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] rounded-md transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {error && (
            <div role="alert" className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3.5 py-2.5">
              {error}
            </div>
          )}
          {/* Stock meter */}
          <div className="space-y-2.5">
            <div className="flex items-baseline justify-between">
              <div>
                <p className="text-xs text-[#6B7280]">On hand</p>
                <p className="text-2xl font-semibold font-mono tabular-nums text-[#111827]">
                  {product.quantity}{' '}
                  <span className="text-sm font-sans font-normal text-[#6B7280]">{product.unit}</span>
                </p>
                {formatWeightEquivalent(product.quantity, product.unit) && (
                  <p className="text-xs font-mono text-[#6B7280]">
                    ≈ {formatWeightEquivalent(product.quantity, product.unit)}
                  </p>
                )}
              </div>
              <div className="text-right">
                <p
                  className={`text-xs font-semibold ${
                    health === 'out_of_stock'
                      ? 'text-[#B91C1C]'
                      : health === 'low_stock'
                        ? 'text-[#B45309]'
                        : 'text-[#15803D]'
                  }`}
                >
                  {health === 'out_of_stock'
                    ? 'Out of Stock'
                    : health === 'low_stock'
                      ? 'Low Stock'
                      : 'In Stock'}
                </p>
                <p className="text-xs font-mono tabular-nums text-[#6B7280]">
                  Min {product.minThreshold} · Par {product.targetPar}
                </p>
              </div>
            </div>
            <div className="h-2 bg-[#E5E7EB] rounded-full overflow-hidden">
              <div
                className={`h-full transition-all ${
                  health === 'out_of_stock'
                    ? 'bg-[#B91C1C]'
                    : health === 'low_stock'
                      ? 'bg-[#D97706]'
                      : 'bg-[#15803D]'
                }`}
                style={{ width: `${parPct}%` }}
              />
            </div>
            {restockGap > 0 && product.quantity <= product.minThreshold && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleAdjust(restockGap, 'restock', `Restocked to par (${product.targetPar})`)}
                className="w-full py-2 text-xs font-semibold text-white bg-[#14532D] hover:bg-[#0F3F22] disabled:opacity-60 rounded-md transition-colors"
              >
                Restock +{restockGap} to Target Par ({product.targetPar})
              </button>
            )}
          </div>

          {/* Quick stock adjustment */}
          <div className="pt-5 border-t border-[#E5E7EB] space-y-3">
            <h3 className="text-xs font-semibold text-[#374151]">Quick Stock Adjustment</h3>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0.01}
                max={LIMITS.qtyMax}
                step="any"
                value={qtyInput}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setQtyInput(Number.isFinite(val) ? Math.max(0.01, Math.min(LIMITS.qtyMax, val)) : 1);
                }}
                aria-label="Adjustment quantity"
                className="w-24 px-3 py-2 text-sm font-mono tabular-nums border border-[#D1D5DB] rounded-md"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => handleAdjust(qtyInput, 'restock', `Added ${qtyInput} ${product.unit}`)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#14532D] border border-[#BBF7D0] bg-[#ECFDF3] hover:bg-[#DCFCE7] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                Restock
              </button>
              <button
                type="button"
                disabled={busy || product.quantity <= 0}
                onClick={() => handleAdjust(-qtyInput, 'sale', `Removed ${qtyInput} ${product.unit}`)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#B91C1C] border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
              >
                <ArrowDownRight className="w-3.5 h-3.5" />
                Sale / Out
              </button>
            </div>
            <input
              type="text"
              maxLength={240}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note (e.g. morning delivery, damaged)"
              className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md"
            />
            <button
              type="button"
              disabled={busy || product.quantity <= 0}
              onClick={() => handleAdjust(-qtyInput, 'shrinkage', 'Marked as shrinkage / expired')}
              className="text-xs font-medium text-[#6B7280] hover:text-[#B91C1C] transition-colors disabled:opacity-50"
            >
              Record -{qtyInput} as shrinkage / damaged
            </button>
          </div>

          {/* Product metadata */}
          <dl className="pt-5 border-t border-[#E5E7EB] grid grid-cols-2 gap-y-4 gap-x-4 text-sm">
            <div>
              <dt className="text-xs text-[#6B7280]">Unit cost</dt>
              <dd className="font-mono tabular-nums text-[#111827]">
                {formatCurrency(product.unitCost, currency)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#6B7280]">Retail price</dt>
              <dd className="font-mono tabular-nums text-[#111827]">
                {formatCurrency(product.unitPrice, currency)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#6B7280]">Stock value (cost)</dt>
              <dd className="font-mono tabular-nums text-[#111827]">
                {formatCurrency(product.quantity * product.unitCost, currency)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#6B7280]">Supplier</dt>
              <dd className="text-[#111827] truncate">{product.supplier || '—'}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-[#6B7280]">Expiry date</dt>
              <dd
                className={`font-mono text-sm ${
                  daysLeft !== null && daysLeft <= 0
                    ? 'text-[#B91C1C] font-medium'
                    : daysLeft !== null && daysLeft <= 7
                      ? 'text-[#B45309] font-medium'
                      : 'text-[#111827]'
                }`}
              >
                {product.expiryDate
                  ? `${product.expiryDate}${
                      daysLeft !== null
                        ? daysLeft < 0
                          ? ` (${Math.abs(daysLeft)}d expired)`
                          : daysLeft === 0
                            ? ' (expires today)'
                            : ` (${daysLeft}d left)`
                        : ''
                    }`
                  : 'No expiry tracked'}
              </dd>
            </div>
            {product.notes && (
              <div className="col-span-2">
                <dt className="text-xs text-[#6B7280]">Notes</dt>
                <dd className="text-sm text-[#374151] mt-0.5 leading-relaxed">{product.notes}</dd>
              </div>
            )}
          </dl>
        </div>

        <div className="px-6 py-4 border-t border-[#E5E7EB] flex items-center justify-between gap-3">
          {!confirmDelete ? (
            <>
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B7280] hover:text-[#B91C1C] transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
              <button
                type="button"
                onClick={() => onEdit(product)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#111827] border border-[#D1D5DB] hover:bg-[#F9FAFB] rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit Product
              </button>
            </>
          ) : (
            <div className="w-full flex items-center justify-between gap-3">
              <span className="text-xs text-[#B91C1C] font-medium">Remove this product?</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-3 py-1.5 text-xs font-medium text-[#374151] border border-[#D1D5DB] rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDelete}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 rounded-md"
                >
                  {busy ? 'Deleting...' : 'Confirm delete'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
