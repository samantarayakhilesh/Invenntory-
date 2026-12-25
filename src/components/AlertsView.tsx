import { useState } from 'react';
import { Download, CheckCircle2 } from 'lucide-react';
import type { CurrencyCode, MovementType, Product, StockAlert } from '../lib/types';
import { formatCurrency, formatRelativeTime, getDaysUntilExpiry } from '../lib/validation';

interface AlertsViewProps {
  products: Product[];
  alerts: StockAlert[];
  currency: CurrencyCode;
  onInspectProduct: (product: Product) => void;
  onAdjustStock: (product: Product, delta: number, type: MovementType, note: string) => Promise<void>;
  onExportCsv: () => void;
}

type AlertTab = 'active' | 'expiring' | 'resolved';

export function AlertsView({
  products,
  alerts,
  currency,
  onInspectProduct,
  onAdjustStock,
  onExportCsv,
}: AlertsViewProps) {
  const [tab, setTab] = useState<AlertTab>('active');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const productById = new Map(products.map((p) => [p.id, p]));
  const openAlerts = alerts
    .filter((a) => a.status === 'open')
    .sort((a, b) => (a.severity === b.severity ? a.currentQty - b.currentQty : a.severity === 'critical' ? -1 : 1));
  const resolvedAlerts = alerts
    .filter((a) => a.status === 'resolved')
    .sort((a, b) => (b.resolvedAt?.toMillis() ?? Date.now()) - (a.resolvedAt?.toMillis() ?? Date.now()));
  const expiringProducts = products
    .filter((p) => {
      const days = getDaysUntilExpiry(p.expiryDate);
      return days !== null && days <= 7 && p.quantity > 0;
    })
    .sort((a, b) => (getDaysUntilExpiry(a.expiryDate) ?? 999) - (getDaysUntilExpiry(b.expiryDate) ?? 999));

  const estimatedReorderCost = products
    .filter((p) => p.quantity <= p.minThreshold)
    .reduce((sum, p) => sum + Math.max(0, p.targetPar - p.quantity) * p.unitCost, 0);

  const handleRestock = async (product: Product) => {
    const qty = Math.max(1, product.targetPar - product.quantity);
    setBusyId(product.id);
    setError(null);
    try {
      await onAdjustStock(product, qty, 'restock', `Resolved alert — restocked to par (${product.targetPar})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to restock item.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {error && (
        <div role="alert" className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3.5 py-2.5">
          {error}
        </div>
      )}
      <div className="bg-white border border-[#E5E7EB] rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 bg-[#F1F3F5] rounded-md">
          <button
            type="button"
            onClick={() => setTab('active')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              tab === 'active' ? 'bg-white text-[#111827] shadow-sm' : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            Active ({openAlerts.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('expiring')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              tab === 'expiring' ? 'bg-white text-[#111827] shadow-sm' : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            Expiring Soon ({expiringProducts.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('resolved')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              tab === 'resolved' ? 'bg-white text-[#111827] shadow-sm' : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            Resolved ({resolvedAlerts.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <span className="text-xs text-[#6B7280]">
            Est. reorder cost:{' '}
            <strong className="font-mono tabular-nums text-[#111827]">
              {formatCurrency(estimatedReorderCost, currency)}
            </strong>
          </span>
          <button
            type="button"
            disabled={openAlerts.length === 0}
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#374151] border border-[#D1D5DB] hover:bg-[#F9FAFB] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export Reorder CSV
          </button>
        </div>
      </div>

      <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
        {tab === 'active' && (
          openAlerts.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <CheckCircle2 className="w-6 h-6 text-[#15803D] mx-auto mb-2" />
              <p className="text-sm font-medium text-[#111827]">No active stock alerts</p>
              <p className="text-xs text-[#6B7280] mt-1">
                Every tracked SKU is currently above its minimum threshold.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#F3F4F6]">
              {openAlerts.map((alert) => {
                const product = productById.get(alert.productId);
                const isCritical = alert.reason === 'out_of_stock';
                const suggestedQty = product ? Math.max(1, product.targetPar - product.quantity) : 0;

                return (
                  <li
                    key={alert.id}
                    className="px-5 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-[#F9FAFB] transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs mb-1">
                        <span
                          className={`font-semibold ${
                            isCritical ? 'text-[#B91C1C]' : 'text-[#B45309]'
                          }`}
                        >
                          {isCritical ? 'Out of Stock' : 'Low Stock'}
                        </span>
                        <span aria-hidden="true" className="text-[#9CA3AF]">·</span>
                        <span className="text-[#6B7280]">{alert.category}</span>
                        <span aria-hidden="true" className="text-[#9CA3AF]">·</span>
                        <span className="text-[#6B7280]">
                          Updated {formatRelativeTime(alert.updatedAt?.toDate() ?? null)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => product && onInspectProduct(product)}
                        className="text-sm font-semibold text-[#111827] hover:text-[#14532D] transition-colors text-left"
                      >
                        {alert.productName}
                      </button>
                      <p className="text-xs text-[#4B5563] mt-0.5 font-mono tabular-nums">
                        On hand: {product?.quantity ?? alert.currentQty} · Min threshold: {alert.threshold}
                        {product ? ` · Suggested order: ${suggestedQty} ${product.unit}` : ''}
                      </p>
                    </div>

                    {product && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onInspectProduct(product)}
                          className="px-3 py-1.5 text-xs font-medium text-[#374151] border border-[#D1D5DB] hover:bg-white rounded-md transition-colors whitespace-nowrap"
                        >
                          Adjust
                        </button>
                        <button
                          type="button"
                          disabled={busyId === product.id}
                          onClick={() => void handleRestock(product)}
                          className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#14532D] hover:bg-[#0F3F22] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
                        >
                          {busyId === product.id ? 'Updating...' : `Restock +${suggestedQty}`}
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )
        )}

        {tab === 'expiring' && (
          expiringProducts.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <p className="text-sm font-medium text-[#111827]">No items expiring within 7 days</p>
              <p className="text-xs text-[#6B7280] mt-1">
                Add expiry dates on perishable SKUs to monitor shelf life here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#F3F4F6]">
              {expiringProducts.map((product) => {
                const days = getDaysUntilExpiry(product.expiryDate) ?? 0;
                const isExpired = days <= 0;
                return (
                  <li
                    key={product.id}
                    className="px-5 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-[#F9FAFB] transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs mb-1">
                        <span className={isExpired ? 'font-semibold text-[#B91C1C]' : 'font-semibold text-[#9A3412]'}>
                          {days < 0
                            ? `Expired ${Math.abs(days)}d ago`
                            : days === 0
                              ? 'Expires today'
                              : `Expires in ${days}d`}
                        </span>
                        <span aria-hidden="true" className="text-[#9CA3AF]"> · </span>
                        <span className="font-mono text-[#6B7280]">{product.expiryDate}</span>
                        <span aria-hidden="true" className="text-[#9CA3AF]"> · </span>
                        <span className="text-[#6B7280]">{product.aisle || product.category}</span>
                      </p>
                      <button
                        type="button"
                        onClick={() => onInspectProduct(product)}
                        className="text-sm font-semibold text-[#111827] hover:text-[#14532D] transition-colors"
                      >
                        {product.name}
                      </button>
                      <p className="text-xs font-mono tabular-nums text-[#6B7280] mt-0.5">
                        {product.quantity} {product.unit} on hand · Cost value{' '}
                        {formatCurrency(product.quantity * product.unitCost, currency)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onInspectProduct(product)}
                      className="px-3.5 py-1.5 text-xs font-medium text-[#374151] border border-[#D1D5DB] hover:bg-white rounded-md transition-colors whitespace-nowrap shrink-0"
                    >
                      Manage
                    </button>
                  </li>
                );
              })}
            </ul>
          )
        )}

        {tab === 'resolved' && (
          resolvedAlerts.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <p className="text-sm font-medium text-[#111827]">No resolved alerts yet</p>
              <p className="text-xs text-[#6B7280] mt-1">
                When low-stock items are restocked above threshold, they move here automatically.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#F3F4F6]">
              {resolvedAlerts.map((alert) => (
                <li key={alert.id} className="px-5 py-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs text-[#15803D] font-semibold mb-0.5">
                      Resolved{' '}
                      <span className="font-normal text-[#6B7280]">
                        · {formatRelativeTime(alert.resolvedAt?.toDate() ?? alert.updatedAt?.toDate() ?? null)}
                      </span>
                    </p>
                    <p className="text-sm font-medium text-[#111827] truncate">{alert.productName}</p>
                    <p className="text-xs text-[#6B7280]">{alert.category}</p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-[#374151] whitespace-nowrap">
                    Restocked to {alert.currentQty}
                  </span>
                </li>
              ))}
            </ul>
          )
        )}
      </div>
    </div>
  );
}
