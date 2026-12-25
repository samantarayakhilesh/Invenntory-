import { Fragment, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { ChevronLeft, ChevronRight, Download, ChevronDown, ChevronUp } from 'lucide-react';
import type { Bill, CurrencyCode, PaymentMethod, Product } from '../lib/types';
import { formatCurrency, PAYMENT_LABELS } from '../lib/validation';

interface IncomeViewProps {
  bills: Bill[];
  products: Product[];
  currency: CurrencyCode;
  storeName: string;
  loading: boolean;
  onViewReceipt: (bill: Bill) => void;
}

type IncomeTab = 'daily' | 'monthly';

interface DaySummary {
  dateKey: string; // YYYY-MM-DD
  dayNum: number;
  label: string;
  weekday: string;
  billCount: number;
  grossSales: number;
  discounts: number;
  tax: number;
  netIncome: number;
  estProfit: number;
  byPayment: Record<PaymentMethod, number>;
  bills: Bill[];
}

interface MonthSummary {
  monthKey: string; // YYYY-MM
  label: string;
  closingDateLabel: string;
  daysInMonth: number;
  billCount: number;
  grossSales: number;
  discounts: number;
  tax: number;
  netIncome: number;
  estProfit: number;
  dailyAverage: number;
  isCurrentMonth: boolean;
}

function getLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getLocalMonthKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function parseMonthKey(monthKey: string): { year: number; monthIndex: number } {
  const [y, m] = monthKey.split('-').map(Number);
  return { year: y, monthIndex: (m || 1) - 1 };
}

function shiftMonthKey(monthKey: string, delta: number): string {
  const { year, monthIndex } = parseMonthKey(monthKey);
  const d = new Date(year, monthIndex + delta, 1);
  return getLocalMonthKey(d);
}

function formatMonthLabel(monthKey: string): string {
  const { year, monthIndex } = parseMonthKey(monthKey);
  return new Date(year, monthIndex, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
}

function getDaysInMonth(monthKey: string): number {
  const { year, monthIndex } = parseMonthKey(monthKey);
  return new Date(year, monthIndex + 1, 0).getDate();
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function escapeCsv(val: string): string {
  return `"${val.replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, rows: string[][]) {
  const csv = rows.map((row) => row.map(escapeCsv).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function IncomeView({
  bills,
  products,
  currency,
  storeName,
  loading,
  onViewReceipt,
}: IncomeViewProps) {
  const today = new Date();
  const todayKey = getLocalDateKey(today);
  const currentMonthKey = getLocalMonthKey(today);

  const [tab, setTab] = useState<IncomeTab>('daily');
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey);
  const [showAllDays, setShowAllDays] = useState<boolean>(false);
  const [expandedDay, setExpandedDay] = useState<string | null>(null);

  const costByProductId = useMemo(
    () => new Map(products.map((p) => [p.id, p.unitCost])),
    [products],
  );

  // Estimate bill profit (ex-tax revenue minus matched product unit cost)
  const calcBillProfit = useMemo(() => {
    return (bill: Bill) => {
      const cogs = bill.items.reduce((sum, item) => {
        const unitCost = costByProductId.get(item.productId) ?? 0;
        return sum + unitCost * item.quantity;
      }, 0);
      return round2(bill.subtotal - bill.discountAmount - cogs);
    };
  }, [costByProductId]);

  // Aggregate daily summaries for the selected month
  const dailyData = useMemo(() => {
    const { year, monthIndex } = parseMonthKey(selectedMonth);
    const totalDays = getDaysInMonth(selectedMonth);
    const map = new Map<string, DaySummary>();

    for (let day = 1; day <= totalDays; day += 1) {
      const dt = new Date(year, monthIndex, day);
      const dateKey = getLocalDateKey(dt);
      map.set(dateKey, {
        dateKey,
        dayNum: day,
        label: dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        weekday: dt.toLocaleDateString(undefined, { weekday: 'short' }),
        billCount: 0,
        grossSales: 0,
        discounts: 0,
        tax: 0,
        netIncome: 0,
        estProfit: 0,
        byPayment: { cash: 0, card: 0, upi: 0, credit: 0 },
        bills: [],
      });
    }

    for (const bill of bills) {
      const dt = bill.createdAt?.toDate();
      if (!dt) continue;
      if (getLocalMonthKey(dt) !== selectedMonth) continue;
      const dateKey = getLocalDateKey(dt);
      const entry = map.get(dateKey);
      if (!entry) continue;

      entry.billCount += 1;
      entry.grossSales = round2(entry.grossSales + bill.subtotal);
      entry.discounts = round2(entry.discounts + bill.discountAmount);
      entry.tax = round2(entry.tax + bill.taxAmount);
      entry.netIncome = round2(entry.netIncome + bill.total);
      entry.estProfit = round2(entry.estProfit + calcBillProfit(bill));
      entry.byPayment[bill.paymentMethod] = round2(
        entry.byPayment[bill.paymentMethod] + bill.total,
      );
      entry.bills.push(bill);
    }

    const days = Array.from(map.values());
    const monthTotals = days.reduce(
      (acc, d) => ({
        billCount: acc.billCount + d.billCount,
        grossSales: round2(acc.grossSales + d.grossSales),
        discounts: round2(acc.discounts + d.discounts),
        tax: round2(acc.tax + d.tax),
        netIncome: round2(acc.netIncome + d.netIncome),
        estProfit: round2(acc.estProfit + d.estProfit),
        cash: round2(acc.cash + d.byPayment.cash),
        card: round2(acc.card + d.byPayment.card),
        upi: round2(acc.upi + d.byPayment.upi),
        credit: round2(acc.credit + d.byPayment.credit),
      }),
      {
        billCount: 0,
        grossSales: 0,
        discounts: 0,
        tax: 0,
        netIncome: 0,
        estProfit: 0,
        cash: 0,
        card: 0,
        upi: 0,
        credit: 0,
      },
    );

    const todaySummary = map.get(todayKey) ?? null;
    const elapsedDays =
      selectedMonth === currentMonthKey
        ? Math.max(1, today.getDate())
        : totalDays;

    return {
      days,
      totalDays,
      monthTotals,
      todayIncome: todaySummary?.netIncome ?? 0,
      todayBills: todaySummary?.billCount ?? 0,
      avgDailyIncome: round2(monthTotals.netIncome / elapsedDays),
      avgBillValue:
        monthTotals.billCount > 0
          ? round2(monthTotals.netIncome / monthTotals.billCount)
          : 0,
      closingDateLabel: new Date(year, monthIndex, totalDays).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
    };
  }, [bills, calcBillProfit, currentMonthKey, selectedMonth, today, todayKey]);

  // Aggregate end-of-month summaries across all recorded months (always includes current month)
  const monthlySummaries = useMemo((): MonthSummary[] => {
    const keys = new Set<string>([currentMonthKey, selectedMonth]);
    const grouped = new Map<string, Bill[]>();

    for (const bill of bills) {
      const dt = bill.createdAt?.toDate();
      if (!dt) continue;
      const mk = getLocalMonthKey(dt);
      keys.add(mk);
      const list = grouped.get(mk) ?? [];
      list.push(bill);
      grouped.set(mk, list);
    }

    return Array.from(keys)
      .sort((a, b) => b.localeCompare(a))
      .map((monthKey) => {
        const { year, monthIndex } = parseMonthKey(monthKey);
        const daysInMonth = getDaysInMonth(monthKey);
        const list = grouped.get(monthKey) ?? [];
        const billCount = list.length;
        const grossSales = round2(list.reduce((s, b) => s + b.subtotal, 0));
        const discounts = round2(list.reduce((s, b) => s + b.discountAmount, 0));
        const tax = round2(list.reduce((s, b) => s + b.taxAmount, 0));
        const netIncome = round2(list.reduce((s, b) => s + b.total, 0));
        const estProfit = round2(list.reduce((s, b) => s + calcBillProfit(b), 0));
        const isCurrentMonth = monthKey === currentMonthKey;
        const divisor = isCurrentMonth ? Math.max(1, today.getDate()) : daysInMonth;

        return {
          monthKey,
          label: formatMonthLabel(monthKey),
          closingDateLabel: new Date(year, monthIndex, daysInMonth).toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          }),
          daysInMonth,
          billCount,
          grossSales,
          discounts,
          tax,
          netIncome,
          estProfit,
          dailyAverage: round2(netIncome / divisor),
          isCurrentMonth,
        };
      });
  }, [bills, calcBillProfit, currentMonthKey, selectedMonth, today]);

  const visibleDays = useMemo(() => {
    if (showAllDays) return [...dailyData.days].reverse();
    const active = dailyData.days.filter((d) => d.billCount > 0 || d.dateKey === todayKey);
    return active.reverse();
  }, [dailyData.days, showAllDays, todayKey]);

  const safeStoreSlug =
    storeName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'store';

  const handleExportMonthlyCsv = () => {
    const rows: string[][] = [
      ['Date', 'Day', 'Bills', 'Gross Sales', 'Discounts', 'Tax', 'Net Income', 'Est. Profit', 'Cash', 'Card', 'UPI / Transfer', 'Store Credit'],
      ...dailyData.days.map((d) => [
        d.dateKey,
        d.weekday,
        String(d.billCount),
        d.grossSales.toFixed(2),
        d.discounts.toFixed(2),
        d.tax.toFixed(2),
        d.netIncome.toFixed(2),
        d.estProfit.toFixed(2),
        d.byPayment.cash.toFixed(2),
        d.byPayment.card.toFixed(2),
        d.byPayment.upi.toFixed(2),
        d.byPayment.credit.toFixed(2),
      ]),
      [
        `END OF MONTH TOTAL (${dailyData.closingDateLabel})`,
        '',
        String(dailyData.monthTotals.billCount),
        dailyData.monthTotals.grossSales.toFixed(2),
        dailyData.monthTotals.discounts.toFixed(2),
        dailyData.monthTotals.tax.toFixed(2),
        dailyData.monthTotals.netIncome.toFixed(2),
        dailyData.monthTotals.estProfit.toFixed(2),
        dailyData.monthTotals.cash.toFixed(2),
        dailyData.monthTotals.card.toFixed(2),
        dailyData.monthTotals.upi.toFixed(2),
        dailyData.monthTotals.credit.toFixed(2),
      ],
    ];
    downloadCsv(`${safeStoreSlug}-income-${selectedMonth}.csv`, rows);
  };

  const handleExportAnnualCsv = () => {
    const rows: string[][] = [
      ['Month', 'End of Month Date', 'Status', 'Bills', 'Gross Sales', 'Discounts', 'Tax', 'Month-End Income', 'Est. Profit', 'Daily Average'],
      ...monthlySummaries.map((m) => [
        m.label,
        m.closingDateLabel,
        m.isCurrentMonth ? 'In Progress' : 'Closed',
        String(m.billCount),
        m.grossSales.toFixed(2),
        m.discounts.toFixed(2),
        m.tax.toFixed(2),
        m.netIncome.toFixed(2),
        m.estProfit.toFixed(2),
        m.dailyAverage.toFixed(2),
      ]),
    ];
    downloadCsv(`${safeStoreSlug}-monthly-income-summary.csv`, rows);
  };

  const monthChartData = useMemo(
    () =>
      dailyData.days.map((d) => ({
        day: String(d.dayNum),
        fullLabel: d.label,
        income: d.netIncome,
        bills: d.billCount,
      })),
    [dailyData.days],
  );

  const monthlyChartData = useMemo(
    () =>
      [...monthlySummaries].reverse().map((m) => ({
        month: m.label.split(' ')[0].slice(0, 3) + ' ' + m.monthKey.slice(2, 4),
        income: m.netIncome,
        bills: m.billCount,
      })),
    [monthlySummaries],
  );

  const isSelectedCurrentMonth = selectedMonth === currentMonthKey;

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-14 bg-white border border-[#E5E7EB] rounded-lg animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-[#E5E7EB] rounded-lg animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-white border border-[#E5E7EB] rounded-lg animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Controls bar */}
      <div className="bg-white border border-[#E5E7EB] rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 bg-[#F1F3F5] rounded-md">
          <button
            type="button"
            onClick={() => setTab('daily')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              tab === 'daily' ? 'bg-white text-[#111827] shadow-sm' : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            Daily Income
          </button>
          <button
            type="button"
            onClick={() => setTab('monthly')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              tab === 'monthly' ? 'bg-white text-[#111827] shadow-sm' : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            End-of-Month Summary
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {tab === 'daily' && (
            <div className="inline-flex items-center border border-[#D1D5DB] rounded-md bg-white overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  setSelectedMonth((m) => shiftMonthKey(m, -1));
                  setExpandedDay(null);
                }}
                aria-label="Previous month"
                className="p-2 text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3 text-xs font-semibold text-[#111827] min-w-[132px] text-center whitespace-nowrap">
                {formatMonthLabel(selectedMonth)}
              </span>
              <button
                type="button"
                disabled={selectedMonth >= currentMonthKey}
                onClick={() => {
                  setSelectedMonth((m) => shiftMonthKey(m, 1));
                  setExpandedDay(null);
                }}
                aria-label="Next month"
                className="p-2 text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827] disabled:opacity-35"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {tab === 'daily' && !isSelectedCurrentMonth && (
            <button
              type="button"
              onClick={() => {
                setSelectedMonth(currentMonthKey);
                setExpandedDay(null);
              }}
              className="text-xs font-medium text-[#14532D] hover:underline whitespace-nowrap"
            >
              This month
            </button>
          )}

          <button
            type="button"
            onClick={tab === 'daily' ? handleExportMonthlyCsv : handleExportAnnualCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#374151] border border-[#D1D5DB] hover:bg-[#F9FAFB] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            {tab === 'daily' ? 'Export Month CSV' : 'Export Summary CSV'}
          </button>
        </div>
      </div>

      {tab === 'daily' && (
        <>
          {/* 4-column flat summary strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#E5E7EB] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#E5E7EB]">
            <div className="p-5">
              <p className="text-xs font-medium text-[#6B7280]">
                {isSelectedCurrentMonth ? "Today's Income" : 'Daily Average'}
              </p>
              <p className="text-2xl font-semibold font-mono tabular-nums text-[#111827] mt-1">
                {formatCurrency(
                  isSelectedCurrentMonth ? dailyData.todayIncome : dailyData.avgDailyIncome,
                  currency,
                )}
              </p>
              <p className="text-xs text-[#6B7280] mt-1 tabular-nums">
                {isSelectedCurrentMonth
                  ? `${dailyData.todayBills} ${dailyData.todayBills === 1 ? 'bill' : 'bills'} today`
                  : `${dailyData.totalDays} days in month`}
              </p>
            </div>

            <div className="p-5">
              <p className="text-xs font-medium text-[#6B7280]">
                {isSelectedCurrentMonth ? 'Month-to-Date Income' : 'End-of-Month Total'}
              </p>
              <p className="text-2xl font-semibold font-mono tabular-nums text-[#14532D] mt-1">
                {formatCurrency(dailyData.monthTotals.netIncome, currency)}
              </p>
              <p className="text-xs text-[#6B7280] mt-1">
                {isSelectedCurrentMonth ? `Closes ${dailyData.closingDateLabel}` : `Closed ${dailyData.closingDateLabel}`}
              </p>
            </div>

            <div className="p-5">
              <p className="text-xs font-medium text-[#6B7280]">Estimated Profit</p>
              <p
                className={`text-2xl font-semibold font-mono tabular-nums mt-1 ${
                  dailyData.monthTotals.estProfit >= 0 ? 'text-[#111827]' : 'text-[#B91C1C]'
                }`}
              >
                {formatCurrency(dailyData.monthTotals.estProfit, currency)}
              </p>
              <p className="text-xs text-[#6B7280] mt-1">
                Ex-tax sales minus unit cost
              </p>
            </div>

            <div className="p-5">
              <p className="text-xs font-medium text-[#6B7280]">Total Bills</p>
              <p className="text-2xl font-semibold font-mono tabular-nums text-[#111827] mt-1">
                {dailyData.monthTotals.billCount}
              </p>
              <p className="text-xs text-[#6B7280] mt-1 tabular-nums">
                Avg {formatCurrency(dailyData.avgBillValue, currency)} / bill
              </p>
            </div>
          </div>

          {/* Daily income bar chart */}
          <section className="bg-white border border-[#E5E7EB] rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[#111827]">
                  Daily Revenue — {formatMonthLabel(selectedMonth)}
                </h2>
                <p className="text-xs text-[#6B7280] mt-0.5 tabular-nums">
                  Cash {formatCurrency(dailyData.monthTotals.cash, currency)}
                  {' · '}Card {formatCurrency(dailyData.monthTotals.card, currency)}
                  {' · '}UPI {formatCurrency(dailyData.monthTotals.upi, currency)}
                  {' · '}Credit {formatCurrency(dailyData.monthTotals.credit, currency)}
                </p>
              </div>
              <span className="text-xs text-[#6B7280] tabular-nums">
                Avg/day: <strong className="font-mono text-[#111827]">{formatCurrency(dailyData.avgDailyIncome, currency)}</strong>
              </span>
            </div>

            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthChartData} margin={{ top: 4, right: 8, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F3F4F6" />
                  <XAxis
                    dataKey="day"
                    tick={{ fontSize: 11, fill: '#6B7280', fontFamily: 'IBM Plex Mono, monospace' }}
                    interval={1}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#6B7280', fontFamily: 'IBM Plex Mono, monospace' }}
                    width={52}
                  />
                  <Tooltip
                    formatter={(value) => [formatCurrency(Number(value), currency), 'Income']}
                    labelFormatter={(_, payload) => {
                      const item = payload?.[0]?.payload as { fullLabel?: string; bills?: number } | undefined;
                      if (!item) return '';
                      return `${item.fullLabel ?? ''} (${item.bills ?? 0} bills)`;
                    }}
                    contentStyle={{
                      borderRadius: 6,
                      border: '1px solid #E5E7EB',
                      fontSize: 12,
                      fontFamily: 'Plus Jakarta Sans, sans-serif',
                    }}
                  />
                  <Bar dataKey="income" fill="#14532D" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Daily ledger table with End-of-Month closing footer */}
          <section className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-[#111827]">Daily Income Ledger</h2>
              <label className="inline-flex items-center gap-2 text-xs text-[#4B5563] cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={showAllDays}
                  onChange={(e) => setShowAllDays(e.target.checked)}
                  className="accent-[#14532D]"
                />
                Show all {dailyData.totalDays} days
              </label>
            </div>

            {visibleDays.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm font-medium text-[#111827]">No bills recorded in {formatMonthLabel(selectedMonth)}</p>
                <p className="text-xs text-[#6B7280] mt-1">
                  Complete a customer bill to start calculating daily and end-of-month income.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-xs font-medium text-[#6B7280]">
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-3 text-right">Bills</th>
                      <th className="py-3 px-3 text-right">Gross Sales</th>
                      <th className="py-3 px-3 text-right">Discounts</th>
                      <th className="py-3 px-3 text-right">Tax</th>
                      <th className="py-3 px-3 text-right">Est. Profit</th>
                      <th className="py-3 px-4 text-right">Daily Income</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F4F6] text-sm">
                    {visibleDays.map((d) => {
                      const isToday = d.dateKey === todayKey;
                      const isExpanded = expandedDay === d.dateKey;
                      const hasBills = d.billCount > 0;
                      return (
                        <Fragment key={d.dateKey}>
                          <tr
                            onClick={() => hasBills && setExpandedDay(isExpanded ? null : d.dateKey)}
                            className={
                              hasBills
                                ? 'cursor-pointer hover:bg-[#F9FAFB] transition-colors'
                                : 'opacity-65'
                            }
                          >
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span className="inline-flex items-center gap-2">
                                <span className="font-medium text-[#111827]">{d.label}</span>
                                <span className="text-xs text-[#6B7280]">
                                  {isToday ? 'Today' : d.weekday}
                                </span>
                                {hasBills &&
                                  (isExpanded ? (
                                    <ChevronUp className="w-3.5 h-3.5 text-[#6B7280]" />
                                  ) : (
                                    <ChevronDown className="w-3.5 h-3.5 text-[#9CA3AF]" />
                                  ))}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-[#4B5563] whitespace-nowrap">
                              {d.billCount}
                            </td>
                            <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-[#4B5563] whitespace-nowrap">
                              {formatCurrency(d.grossSales, currency)}
                            </td>
                            <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-[#15803D] whitespace-nowrap">
                              {d.discounts > 0 ? `-${formatCurrency(d.discounts, currency)}` : '—'}
                            </td>
                            <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-[#4B5563] whitespace-nowrap">
                              {d.tax > 0 ? formatCurrency(d.tax, currency) : '—'}
                            </td>
                            <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-[#374151] whitespace-nowrap">
                              {hasBills ? formatCurrency(d.estProfit, currency) : '—'}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-sm font-semibold tabular-nums text-[#111827] whitespace-nowrap">
                              {formatCurrency(d.netIncome, currency)}
                            </td>
                          </tr>

                          {isExpanded && hasBills && (
                            <tr>
                              <td colSpan={7} className="bg-[#F9FAFB] px-6 py-3">
                                <p className="text-[11px] font-medium text-[#6B7280] mb-2">
                                  Invoices on {d.label} ({d.billCount})
                                </p>
                                <div className="divide-y divide-[#E5E7EB]">
                                  {d.bills.map((bill) => (
                                    <div
                                      key={bill.id}
                                      className="py-2 flex flex-wrap items-center justify-between gap-3 text-xs"
                                    >
                                      <div className="flex items-center gap-2 min-w-0">
                                        <span className="font-mono font-semibold text-[#111827]">
                                          {bill.invoiceNumber}
                                        </span>
                                        <span aria-hidden="true" className="text-[#9CA3AF]">·</span>
                                        <span className="text-[#374151] truncate">{bill.customerName}</span>
                                        <span aria-hidden="true" className="text-[#9CA3AF]">·</span>
                                        <span className="text-[#6B7280]">
                                          {PAYMENT_LABELS[bill.paymentMethod]}
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-4 shrink-0">
                                        <span className="font-mono font-semibold tabular-nums text-[#111827]">
                                          {formatCurrency(bill.total, currency)}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => onViewReceipt(bill)}
                                          className="font-semibold text-[#14532D] hover:underline"
                                        >
                                          Receipt
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-[#E5E7EB] bg-[#F7F8FA] text-sm font-semibold">
                      <td className="py-3.5 px-4 text-[#111827] whitespace-nowrap">
                        End-of-Month Total
                        <span className="block text-[11px] font-normal text-[#6B7280]">
                          {isSelectedCurrentMonth ? `Month-to-date · closes ${dailyData.closingDateLabel}` : dailyData.closingDateLabel}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#111827]">
                        {dailyData.monthTotals.billCount}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#111827]">
                        {formatCurrency(dailyData.monthTotals.grossSales, currency)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#15803D]">
                        {dailyData.monthTotals.discounts > 0
                          ? `-${formatCurrency(dailyData.monthTotals.discounts, currency)}`
                          : '—'}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#111827]">
                        {formatCurrency(dailyData.monthTotals.tax, currency)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#111827]">
                        {formatCurrency(dailyData.monthTotals.estProfit, currency)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-base text-[#14532D]">
                        {formatCurrency(dailyData.monthTotals.netIncome, currency)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {tab === 'monthly' && (
        <div className="space-y-5">
          <section className="bg-white border border-[#E5E7EB] rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[#111827]">Monthly Closing Totals</h2>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Total revenue calculated automatically at the end of every month
              </p>
            </div>
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyChartData} margin={{ top: 4, right: 8, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F3F4F6" />
                  <XAxis
                    dataKey="month"
                    tick={{ fontSize: 12, fill: '#4B5563', fontFamily: 'Plus Jakarta Sans, sans-serif' }}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#6B7280', fontFamily: 'IBM Plex Mono, monospace' }}
                    width={56}
                  />
                  <Tooltip
                    formatter={(value) => [formatCurrency(Number(value), currency), 'Month Total']}
                    contentStyle={{
                      borderRadius: 6,
                      border: '1px solid #E5E7EB',
                      fontSize: 12,
                      fontFamily: 'Plus Jakarta Sans, sans-serif',
                    }}
                  />
                  <Bar dataKey="income" fill="#14532D" radius={[3, 3, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-xs font-medium text-[#6B7280]">
                    <th className="py-3 px-4">Month</th>
                    <th className="py-3 px-3">Closing Date</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Bills</th>
                    <th className="py-3 px-3 text-right">Gross Sales</th>
                    <th className="py-3 px-3 text-right">Discounts</th>
                    <th className="py-3 px-3 text-right">Tax</th>
                    <th className="py-3 px-3 text-right">Daily Avg</th>
                    <th className="py-3 px-3 text-right">Month-End Total</th>
                    <th className="py-3 px-4 text-right"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6] text-sm">
                  {monthlySummaries.map((m) => (
                    <tr key={m.monthKey} className="hover:bg-[#F9FAFB] transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-[#111827] whitespace-nowrap">
                        {m.label}
                      </td>
                      <td className="py-3.5 px-3 font-mono text-xs text-[#6B7280] whitespace-nowrap">
                        {m.closingDateLabel}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold ${
                            m.isCurrentMonth ? 'text-[#B45309]' : 'text-[#15803D]'
                          }`}
                        >
                          {m.isCurrentMonth ? 'In progress' : 'Closed'}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-[#4B5563]">
                        {m.billCount}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-[#4B5563]">
                        {formatCurrency(m.grossSales, currency)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-[#15803D]">
                        {m.discounts > 0 ? `-${formatCurrency(m.discounts, currency)}` : '—'}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-[#4B5563]">
                        {formatCurrency(m.tax, currency)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-[#4B5563]">
                        {formatCurrency(m.dailyAverage, currency)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono font-semibold tabular-nums text-[#14532D]">
                        {formatCurrency(m.netIncome, currency)}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMonth(m.monthKey);
                            setTab('daily');
                          }}
                          className="text-xs font-semibold text-[#14532D] hover:underline"
                        >
                          Open
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
