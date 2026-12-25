import { useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { PackagePlus, Database, ArrowRight } from 'lucide-react';
import type { AppView, Bill, CurrencyCode, MovementType, Product, StockAlert } from '../lib/types';
import { formatCurrency, getDaysUntilExpiry, getLocalDateKey, getLocalMonthKey } from '../lib/validation';

interface OverviewViewProps {
  products: Product[];
  bills: Bill[];
  openAlerts: StockAlert[];
  currency: CurrencyCode;
  loading: boolean;
  canSeedSample: boolean;
  seeding: boolean;
  onSeedSample: () => Promise<void>;
  onAddProduct: () => void;
  onNavigate: (view: AppView) => void;
  onInspectProduct: (product: Product) => void;
  onAdjustStock: (product: Product, delta: number, type: MovementType, note: string) => Promise<void>;
}

export function OverviewView({
  products,
  bills,
  openAlerts,
  currency,
  loading,
  canSeedSample,
  seeding,
  onSeedSample,
  onAddProduct,
  onNavigate,
  onInspectProduct,
  onAdjustStock,
}: OverviewViewProps) {
  const [actionError, setActionError] = useState<string | null>(null);
  const [restockingId, setRestockingId] = useState<string | null>(null);

  const handleQuickRestock = async (product: Product, restockQty: number) => {
    setActionError(null);
    setRestockingId(product.id);
    try {
      await onAdjustStock(
        product,
        restockQty,
        'restock',
        `Quick restock to par (${product.targetPar})`,
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to restock item.');
    } finally {
      setRestockingId(null);
    }
  };

  const handleSeed = async () => {
    setActionError(null);
    try {
      await onSeedSample();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to load sample grocery stock.');
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-[#E5E7EB] rounded-lg animate-pulse" />
          ))}
        </div>
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 h-80 bg-white border border-[#E5E7EB] rounded-lg animate-pulse" />
          <div className="lg:col-span-5 h-80 bg-white border border-[#E5E7EB] rounded-lg animate-pulse" />
        </div>
      </div>
    );
  }

  if (products.length === 0) {
    return (
      <div className="bg-white border border-[#E5E7EB] rounded-lg px-6 py-16 text-center max-w-2xl mx-auto mt-6">
        <h2 className="text-xl font-semibold text-[#111827] mb-2">
          Your store inventory is empty
        </h2>
        <p className="text-sm text-[#4B5563] max-w-md mx-auto mb-8 leading-relaxed">
          Register your first grocery SKU with its price and reorder threshold, or load 10
          sample grocery items to test customer billing and live stock alerts right away.
        </p>
        {actionError && (
          <div role="alert" className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3.5 py-2.5 max-w-md mx-auto mb-5">
            {actionError}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onAddProduct}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#14532D] hover:bg-[#0F3F22] rounded-md transition-colors whitespace-nowrap"
          >
            <PackagePlus className="w-4 h-4" />
            Add First Product
          </button>
          {canSeedSample && (
            <button
              type="button"
              disabled={seeding}
              onClick={() => void handleSeed()}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-[#111827] border border-[#D1D5DB] hover:bg-[#F9FAFB] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
            >
              <Database className="w-4 h-4" />
              {seeding ? 'Loading sample stock...' : 'Load Sample Grocery Stock'}
            </button>
          )}
        </div>
      </div>
    );
  }

  const outOfStockCount = products.filter((p) => p.quantity <= 0).length;
  const lowStockCount = products.filter((p) => p.quantity > 0 && p.quantity <= p.minThreshold).length;
  const expiringCount = products.filter((p) => {
    const days = getDaysUntilExpiry(p.expiryDate);
    return days !== null && days <= 7 && p.quantity > 0;
  }).length;
  const stockValueAtCost = products.reduce((sum, p) => sum + p.quantity * p.unitCost, 0);

  const now = new Date();
  const todayStr = getLocalDateKey(now);
  const monthStr = getLocalMonthKey(now);
  const todayIncome = bills
    .filter((b) => getLocalDateKey(b.createdAt?.toDate() ?? now) === todayStr)
    .reduce((sum, b) => sum + b.total, 0);
  const monthIncome = bills
    .filter((b) => getLocalMonthKey(b.createdAt?.toDate() ?? now) === monthStr)
    .reduce((sum, b) => sum + b.total, 0);

  // Aggregate units vs reorder threshold by department
  const deptMap = new Map<string, { department: string; onHand: number; threshold: number }>();
  for (const p of products) {
    const entry = deptMap.get(p.category) ?? { department: p.category, onHand: 0, threshold: 0 };
    entry.onHand += p.quantity;
    entry.threshold += p.minThreshold;
    deptMap.set(p.category, entry);
  }
  const chartData = Array.from(deptMap.values()).sort((a, b) => b.onHand - a.onHand);

  const priorityProducts = products
    .filter((p) => p.quantity <= p.minThreshold)
    .sort((a, b) => a.quantity - b.quantity)
    .slice(0, 6);

  return (
    <div className="space-y-6">
      {actionError && (
        <div role="alert" className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3.5 py-2.5">
          {actionError}
        </div>
      )}
      {/* Flat 4-column KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#E5E7EB] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#E5E7EB]">
        <button
          type="button"
          onClick={() => onNavigate('income')}
          className="p-5 text-left hover:bg-[#F9FAFB] transition-colors"
        >
          <p className="text-xs font-medium text-[#6B7280]">Today&apos;s Income</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#14532D] mt-1">
            {formatCurrency(todayIncome, currency)}
          </p>
          <p className="text-xs text-[#6B7280] mt-1 tabular-nums">
            Month: {formatCurrency(monthIncome, currency)}
          </p>
        </button>

        <div className="p-5">
          <p className="text-xs font-medium text-[#6B7280]">Active SKUs</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#111827] mt-1">
            {products.length}
          </p>
          <p className="text-xs text-[#6B7280] mt-1">
            {deptMap.size} departments
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[#6B7280]">Open Stock Alerts</p>
          <p
            className={`text-2xl font-semibold font-mono tabular-nums mt-1 ${
              openAlerts.length > 0 ? 'text-[#B45309]' : 'text-[#15803D]'
            }`}
          >
            {openAlerts.length}
          </p>
          <p className="text-xs text-[#6B7280] mt-1">
            {lowStockCount} low · {outOfStockCount} out · {expiringCount} expiring
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[#6B7280]">Inventory Value (Cost)</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#111827] mt-1">
            {formatCurrency(stockValueAtCost, currency)}
          </p>
          <p className="text-xs text-[#6B7280] mt-1">
            On-hand wholesale basis
          </p>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-stretch">
        {/* Live alerts list */}
        <section className="lg:col-span-6 bg-white border border-[#E5E7EB] rounded-lg flex flex-col">
          <div className="px-5 py-4 border-b border-[#E5E7EB] flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-[#111827]">Attention Needed</h2>
              <p className="text-xs text-[#6B7280]">Items at or below reorder threshold</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('alerts')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#14532D] hover:underline whitespace-nowrap shrink-0"
            >
              View all
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {priorityProducts.length === 0 ? (
            <div className="p-8 text-center flex-1 flex flex-col items-center justify-center">
              <p className="text-sm font-medium text-[#15803D]">All items are above alert thresholds</p>
              <p className="text-xs text-[#6B7280] mt-1">
                New alerts appear here automatically as bills are completed or stock is adjusted.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#F3F4F6] flex-1">
              {priorityProducts.map((p) => {
                const isOut = p.quantity <= 0;
                const restockQty = Math.max(1, p.targetPar - p.quantity);
                return (
                  <li
                    key={p.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#F9FAFB] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onInspectProduct(p)}
                      className="min-w-0 text-left flex-1"
                    >
                      <p className="text-sm font-medium text-[#111827] truncate">{p.name}</p>
                      <p className="text-xs text-[#6B7280] mt-0.5">
                        <span className={isOut ? 'text-[#B91C1C] font-semibold' : 'text-[#B45309] font-semibold'}>
                          {isOut ? 'Out of Stock' : 'Low Stock'}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono tabular-nums">
                          {p.quantity}/{p.minThreshold} {p.unit}
                        </span>
                        {p.aisle ? ` · ${p.aisle}` : ''}
                      </p>
                    </button>
                    <button
                      type="button"
                      disabled={restockingId === p.id}
                      onClick={() => void handleQuickRestock(p, restockQty)}
                      className="px-3 py-1.5 text-xs font-semibold text-[#14532D] border border-[#BBF7D0] bg-[#ECFDF3] hover:bg-[#DCFCE7] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
                    >
                      {restockingId === p.id ? 'Updating...' : `Restock +${restockQty}`}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Department stock vs threshold bar chart */}
        <section className="lg:col-span-6 bg-white border border-[#E5E7EB] rounded-lg flex flex-col">
          <div className="px-5 py-4 border-b border-[#E5E7EB] flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-[#111827]">Stock by Department</h2>
              <p className="text-xs text-[#6B7280]">On-hand units compared to alert thresholds</p>
            </div>
            <div className="flex items-center gap-3 text-xs text-[#6B7280] shrink-0">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#14532D]" />
                On hand
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#D97706]" />
                Min threshold
              </span>
            </div>
          </div>

          <div className="p-4 flex-1 min-h-[290px]">
            <ResponsiveContainer width="100%" height={280}>
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#F3F4F6" />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#6B7280', fontFamily: 'IBM Plex Mono, monospace' }} />
                <YAxis
                  type="category"
                  dataKey="department"
                  width={108}
                  tick={{ fontSize: 12, fill: '#374151' }}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: 6,
                    border: '1px solid #E5E7EB',
                    fontSize: 12,
                    fontFamily: 'Plus Jakarta Sans, sans-serif',
                  }}
                />
                <Bar dataKey="onHand" name="On hand" fill="#14532D" radius={[0, 3, 3, 0]} barSize={12} />
                <Bar dataKey="threshold" name="Min threshold" fill="#D97706" radius={[0, 3, 3, 0]} barSize={8} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>
    </div>
  );
}
