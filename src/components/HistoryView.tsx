import { useMemo, useState } from 'react';
import type { MovementType, StockMovement } from '../lib/types';
import { formatRelativeTime, MOVEMENT_LABELS } from '../lib/validation';

interface HistoryViewProps {
  movements: StockMovement[];
  loading: boolean;
}

const FILTER_OPTIONS: { id: 'all' | MovementType; label: string }[] = [
  { id: 'all', label: 'All events' },
  { id: 'sale', label: 'Sale' },
  { id: 'restock', label: 'Restock' },
  { id: 'shrinkage', label: 'Shrinkage' },
  { id: 'adjustment', label: 'Adjustment' },
  { id: 'initial', label: 'Initial Stock' },
];

export function HistoryView({ movements, loading }: HistoryViewProps) {
  const [filter, setFilter] = useState<'all' | MovementType>('all');

  const filtered = useMemo(() => {
    if (filter === 'all') return movements;
    if (filter === 'sale') return movements.filter((m) => m.type === 'sale' || m.type === 'scan_out');
    if (filter === 'restock') return movements.filter((m) => m.type === 'restock' || m.type === 'scan_in');
    return movements.filter((m) => m.type === filter);
  }, [movements, filter]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#E5E7EB] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#F1F3F5] rounded-md">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                filter === opt.id
                  ? 'bg-white text-[#111827] shadow-sm'
                  : 'text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-[#6B7280] tabular-nums">
          {filtered.length} recorded {filtered.length === 1 ? 'event' : 'events'}
        </span>
      </div>

      <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-10 bg-[#F3F4F6] rounded animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="text-sm font-medium text-[#111827]">No activity logs yet</p>
            <p className="text-xs text-[#6B7280] mt-1">
              Every customer bill, restock, sale, and shrinkage record is logged here automatically.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-xs font-medium text-[#6B7280]">
                  <th className="py-3 px-4">Time</th>
                  <th className="py-3 px-3">Product</th>
                  <th className="py-3 px-3">Action</th>
                  <th className="py-3 px-3 text-right">Change</th>
                  <th className="py-3 px-3 text-right">Stock</th>
                  <th className="py-3 px-3">Note</th>
                  <th className="py-3 px-4">Recorded By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6] text-sm">
                {filtered.map((m) => (
                  <tr key={m.id} className="hover:bg-[#F9FAFB] transition-colors">
                    <td className="py-3 px-4 text-xs text-[#6B7280] whitespace-nowrap font-mono tabular-nums">
                      {formatRelativeTime(m.createdAt?.toDate() ?? null)}
                    </td>
                    <td className="py-3 px-3 max-w-[260px]">
                      <p className="font-medium text-[#111827] truncate">{m.productName}</p>
                    </td>
                    <td className="py-3 px-3 text-xs font-medium text-[#374151] whitespace-nowrap">
                      {MOVEMENT_LABELS[m.type]}
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                        m.delta > 0
                          ? 'text-[#15803D]'
                          : m.delta < 0
                            ? 'text-[#B91C1C]'
                            : 'text-[#6B7280]'
                      }`}
                    >
                      {m.delta > 0 ? `+${m.delta}` : m.delta}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-[#6B7280] whitespace-nowrap">
                      {m.previousQty} → <span className="text-[#111827] font-medium">{m.newQty}</span>
                    </td>
                    <td className="py-3 px-3 text-xs text-[#4B5563] max-w-[240px] truncate">
                      {m.note || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#6B7280] whitespace-nowrap">
                      {m.actorName || 'Store Manager'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
