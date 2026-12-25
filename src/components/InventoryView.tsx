import { useMemo, useState } from 'react';
import { Search, Plus, Minus, Download, ReceiptText, Database } from 'lucide-react';
import type { CurrencyCode, MovementType, Product } from '../lib/types';
import {
  formatCurrency,
  formatWeightEquivalent,
  getStockHealth,
  PRODUCT_CATEGORIES,
} from '../lib/validation';

interface InventoryViewProps {
  products: Product[];
  currency: CurrencyCode;
  loading: boolean;
  canSeedMore: boolean;
  seeding: boolean;
  onSeedSample: () => Promise<void>;
  onAddProduct: () => void;
  onOpenBilling: () => void;
  onInspectProduct: (product: Product) => void;
  onAdjustStock: (product: Product, delta: number, type: MovementType, note: string) => Promise<void>;
  onExportCsv: () => void;
}

type StatusFilter = 'all' | 'in_stock' | 'low_stock' | 'out_of_stock';
type SortOption = 'name' | 'qty_asc' | 'qty_desc';

export function InventoryView({
  products,
  currency,
  loading,
  canSeedMore,
  seeding,
  onSeedSample,
  onAddProduct,
  onOpenBilling,
  onInspectProduct,
  onAdjustStock,
  onExportCsv,
}: InventoryViewProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('qty_asc');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => {
        if (category !== 'all' && p.category !== category) return false;
        const health = getStockHealth(p);
        if (statusFilter === 'in_stock' && health !== 'in_stock') return false;
        if (statusFilter === 'low_stock' && health !== 'low_stock') return false;
        if (statusFilter === 'out_of_stock' && health !== 'out_of_stock') return false;
        if (q) {
          return (
            p.name.toLowerCase().includes(q) ||
            p.aisle.toLowerCase().includes(q) ||
            p.supplier.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'qty_asc') return a.quantity - b.quantity;
        if (sortBy === 'qty_desc') return b.quantity - a.quantity;
        return a.name.localeCompare(b.name);
      });
  }, [products, search, category, statusFilter, sortBy]);

  const handleQuickAdjust = async (product: Product, delta: number) => {
    setBusyId(product.id);
    setError(null);
    try {
      await onAdjustStock(
        product,
        delta,
        delta > 0 ? 'restock' : 'sale',
        delta > 0
          ? `Quick +${delta} ${product.unit} from inventory table`
          : `Quick ${delta} ${product.unit} from inventory table`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to adjust stock.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSeed = async () => {
    setError(null);
    try {
      await onSeedSample();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load grocery items.');
    }
  };

  return (
    <div className="space-y-4">
      {error && (
        <div role="alert" className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3.5 py-2.5">
          {error}
        </div>
      )}
      {/* Toolbar */}
      <div className="bg-white border border-[#E5E7EB] rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, department, aisle, or supplier..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:border-[#14532D] bg-white"
            />
          </div>

          <select
            aria-label="Filter by department"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-2 text-sm border border-[#D1D5DB] rounded-md bg-white text-[#374151]"
          >
            <option value="all">All departments</option>
            {PRODUCT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort products"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="px-3 py-2 text-sm border border-[#D1D5DB] rounded-md bg-white text-[#374151]"
          >
            <option value="qty_asc">Lowest stock first</option>
            <option value="qty_desc">Highest stock first</option>
            <option value="name">Name (A–Z)</option>
          </select>

          <button
            type="button"
            onClick={onExportCsv}
            disabled={products.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#374151] border border-[#D1D5DB] hover:bg-[#F9FAFB] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Reorder CSV
          </button>

          {canSeedMore && (
            <button
              type="button"
              disabled={seeding}
              onClick={() => void handleSeed()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#14532D] border border-[#BBF7D0] bg-[#ECFDF3] hover:bg-[#DCFCE7] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Database className="w-3.5 h-3.5" />
              {seeding
                ? 'Loading...'
                : products.length === 0
                  ? 'Load 100 Items'
                  : 'Fill to 100 Items'}
            </button>
          )}

          <button
            type="button"
            onClick={onAddProduct}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#14532D] hover:bg-[#0F3F22] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Product
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#F1F3F5] rounded-md">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'out_of_stock', label: 'Out of Stock' },
                { id: 'low_stock', label: 'Low Stock' },
                { id: 'in_stock', label: 'In Stock' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === tab.id
                    ? 'bg-white text-[#111827] shadow-sm'
                    : 'text-[#4B5563] hover:text-[#111827]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <span className="text-xs text-[#6B7280] tabular-nums">
            Showing {filtered.length} of {products.length} SKUs
          </span>
        </div>
      </div>

      {/* Data Table */}
      <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-10 bg-[#F3F4F6] rounded animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-[#111827]">No matching products</p>
            <p className="text-xs text-[#6B7280] mt-1 mb-5">
              {products.length === 0
                ? 'Add your first grocery item to start tracking stock and creating customer bills.'
                : 'Try adjusting your search or clearing the active filter.'}
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={onOpenBilling}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#111827] border border-[#D1D5DB] hover:bg-[#F9FAFB] rounded-md whitespace-nowrap"
              >
                <ReceiptText className="w-3.5 h-3.5" />
                Open Billing
              </button>
              <button
                type="button"
                onClick={onAddProduct}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#14532D] hover:bg-[#0F3F22] rounded-md whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Product
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-xs font-medium text-[#6B7280]">
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-3">Department</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">On Hand</th>
                  <th className="py-3 px-3 text-right">Min / Par</th>
                  <th className="py-3 px-3 text-right">Retail</th>
                  <th className="py-3 px-4 text-right">Quick Adjust</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6] text-sm">
                {filtered.map((product) => {
                  const health = getStockHealth(product);
                  const isBusy = busyId === product.id;
                  const stepQty = product.unit === 'g' ? 100 : 1;
                  const weightHint = formatWeightEquivalent(product.quantity, product.unit);

                  return (
                    <tr
                      key={product.id}
                      onClick={() => onInspectProduct(product)}
                      className="hover:bg-[#F9FAFB] cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 max-w-[280px]">
                        <p className="font-medium text-[#111827] truncate">{product.name}</p>
                        <p className="text-xs text-[#6B7280] truncate">
                          {product.aisle || 'Unassigned'}
                          {product.supplier ? ` · ${product.supplier}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-3 text-xs text-[#374151] whitespace-nowrap">
                        {product.category}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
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
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="font-semibold text-[#111827]">{product.quantity}</span>{' '}
                        <span className="text-xs text-[#6B7280]">{product.unit}</span>
                        {weightHint && (
                          <span className="block text-[10px] text-[#9CA3AF]">≈ {weightHint}</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-[#6B7280] whitespace-nowrap">
                        {product.minThreshold} / {product.targetPar}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-[#374151] whitespace-nowrap">
                        {formatCurrency(product.unitPrice, currency)}
                        <span className="text-[10px] text-[#9CA3AF]">/{product.unit}</span>
                      </td>
                      <td
                        className="py-3 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center border border-[#D1D5DB] rounded-md overflow-hidden bg-white">
                          <button
                            type="button"
                            disabled={isBusy || product.quantity <= 0}
                            onClick={() => void handleQuickAdjust(product, -stepQty)}
                            title={`Decrease by ${stepQty} ${product.unit}`}
                            aria-label={`Decrease ${product.name} stock by ${stepQty} ${product.unit}`}
                            className="p-1.5 text-[#374151] hover:bg-[#F3F4F6] disabled:opacity-40 transition-colors"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleQuickAdjust(product, stepQty)}
                            title={`Increase by ${stepQty} ${product.unit}`}
                            aria-label={`Increase ${product.name} stock by ${stepQty} ${product.unit}`}
                            className="p-1.5 text-[#14532D] border-l border-[#D1D5DB] hover:bg-[#ECFDF3] disabled:opacity-40 transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
