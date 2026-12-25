import { useMemo, useState } from 'react';
import { Search, Plus, Minus, Trash2, ReceiptText, CheckCircle2 } from 'lucide-react';
import type {
  Bill,
  BillLineItem,
  CreateBillInput,
  CurrencyCode,
  DiscountType,
  PaymentMethod,
  Product,
} from '../lib/types';
import { formatCurrency, formatRelativeTime, formatWeightEquivalent, getLocalDateKey, LIMITS, PAYMENT_LABELS } from '../lib/validation';

interface BillingViewProps {
  products: Product[];
  bills: Bill[];
  currency: CurrencyCode;
  loading: boolean;
  onCompleteBill: (input: CreateBillInput) => Promise<Bill>;
  onViewReceipt: (bill: Bill) => void;
  onAddProduct: () => void;
}

type BillingTab = 'new' | 'history';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function BillingView({
  products,
  bills,
  currency,
  loading,
  onCompleteBill,
  onViewReceipt,
  onAddProduct,
}: BillingViewProps) {
  const [tab, setTab] = useState<BillingTab>('new');
  const [productQuery, setProductQuery] = useState('');
  const [historyQuery, setHistoryQuery] = useState('');

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [items, setItems] = useState<BillLineItem[]>([]);
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});
  const [discountType, setDiscountType] = useState<DiscountType>('percent');
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [taxRate, setTaxRate] = useState<number>(0);
  const [amountPaidInput, setAmountPaidInput] = useState<string>('');
  const [note, setNote] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const matchingProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    const sorted = [...products].sort((a, b) => {
      if (a.quantity <= 0 && b.quantity > 0) return 1;
      if (b.quantity <= 0 && a.quantity > 0) return -1;
      return a.name.localeCompare(b.name);
    });
    if (!q) return sorted.slice(0, 8);
    return sorted
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.aisle.toLowerCase().includes(q),
      )
      .slice(0, 12);
  }, [products, productQuery]);

  const filteredBills = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    if (!q) return bills;
    return bills.filter(
      (b) =>
        b.invoiceNumber.toLowerCase().includes(q) ||
        b.customerName.toLowerCase().includes(q) ||
        b.customerPhone.toLowerCase().includes(q),
    );
  }, [bills, historyQuery]);

  // Totals
  const subtotal = round2(items.reduce((sum, item) => sum + item.lineTotal, 0));
  const clampedDiscountVal = Math.max(0, Number.isFinite(discountValue) ? discountValue : 0);
  const discountAmount = round2(
    discountType === 'percent'
      ? Math.min(subtotal, (subtotal * Math.min(100, clampedDiscountVal)) / 100)
      : Math.min(subtotal, clampedDiscountVal),
  );
  const taxableBase = Math.max(0, subtotal - discountAmount);
  const clampedTaxRate = Math.max(0, Math.min(100, Number.isFinite(taxRate) ? taxRate : 0));
  const taxAmount = round2((taxableBase * clampedTaxRate) / 100);
  const total = round2(taxableBase + taxAmount);

  const rawPaidNum = Number(amountPaidInput);
  const parsedPaid =
    amountPaidInput.trim() === ''
      ? total
      : Math.min(10_000_000, Math.max(0, Number.isFinite(rawPaidNum) ? rawPaidNum : 0));
  const changeDue = paymentMethod === 'cash' ? round2(Math.max(0, parsedPaid - total)) : 0;

  const addProductToBill = (product: Product) => {
    setError(null);
    if (product.quantity <= 0) {
      setError(`${product.name} is out of stock. Restock it before billing.`);
      return;
    }

    setItems((prev) => {
      const step = product.unit === 'g' ? Math.min(100, product.quantity) : Math.min(1, product.quantity);
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        const nextQty = round2(existing.quantity + step);
        if (nextQty > product.quantity) {
          setError(`Only ${product.quantity} ${product.unit} of ${product.name} available in stock.`);
          return prev;
        }
        return prev.map((i) =>
          i.productId === product.id
            ? { ...i, quantity: nextQty, lineTotal: round2(nextQty * i.unitPrice) }
            : i,
        );
      }
      if (prev.length >= LIMITS.billItemsMax) {
        setError(`A single bill can contain up to ${LIMITS.billItemsMax} items.`);
        return prev;
      }
      return [
        ...prev,
        {
          productId: product.id,
          productName: product.name,
          unit: product.unit,
          quantity: step,
          unitPrice: product.unitPrice,
          lineTotal: round2(step * product.unitPrice),
        },
      ];
    });
    setProductQuery('');
  };

  const updateLineQty = (productId: string, nextQtyRaw: number) => {
    setError(null);
    if (!Number.isFinite(nextQtyRaw)) return;
    const product = productById.get(productId);
    const maxAvail = product?.quantity ?? LIMITS.qtyMax;
    const nextQty = Math.max(0, round2(nextQtyRaw));
    if (nextQty <= 0) {
      setItems((prev) => prev.filter((i) => i.productId !== productId));
      setQtyDrafts((prev) => {
        const next = { ...prev };
        delete next[productId];
        return next;
      });
      return;
    }
    if (nextQty > maxAvail) {
      setError(`Only ${maxAvail} ${product?.unit ?? 'units'} available for ${product?.name ?? 'this item'}.`);
      return;
    }
    setItems((prev) =>
      prev.map((i) =>
        i.productId === productId
          ? { ...i, quantity: nextQty, lineTotal: round2(nextQty * i.unitPrice) }
          : i,
      ),
    );
    setQtyDrafts((prev) => {
      if (!(productId in prev)) return prev;
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  };

  const handleQtyDraftChange = (productId: string, raw: string) => {
    setError(null);
    setQtyDrafts((prev) => ({ ...prev, [productId]: raw }));
    if (raw.trim() === '') return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const product = productById.get(productId);
    const maxAvail = product?.quantity ?? LIMITS.qtyMax;
    const clamped = round2(parsed);
    if (clamped > maxAvail) {
      setError(`Only ${maxAvail} ${product?.unit ?? 'units'} available for ${product?.name ?? 'this item'}.`);
      return;
    }
    setItems((prev) =>
      prev.map((i) =>
        i.productId === productId
          ? { ...i, quantity: clamped, lineTotal: round2(clamped * i.unitPrice) }
          : i,
      ),
    );
  };

  const commitQtyDraft = (productId: string) => {
    const raw = qtyDrafts[productId];
    if (raw === undefined) return;
    const parsed = Number(raw);
    const product = productById.get(productId);
    const maxAvail = product?.quantity ?? LIMITS.qtyMax;
    if (raw.trim() !== '' && Number.isFinite(parsed) && parsed > 0) {
      const clamped = Math.min(maxAvail, round2(parsed));
      setItems((prev) =>
        prev.map((i) =>
          i.productId === productId
            ? { ...i, quantity: clamped, lineTotal: round2(clamped * i.unitPrice) }
            : i,
        ),
      );
    }
    setQtyDrafts((prev) => {
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  };

  const updateLinePrice = (productId: string, nextPriceRaw: number) => {
    const nextPrice = Math.max(0, Math.min(LIMITS.priceMax, Number.isFinite(nextPriceRaw) ? nextPriceRaw : 0));
    setItems((prev) =>
      prev.map((i) =>
        i.productId === productId
          ? { ...i, unitPrice: nextPrice, lineTotal: round2(i.quantity * nextPrice) }
          : i,
      ),
    );
  };

  const removeLine = (productId: string) => {
    setItems((prev) => prev.filter((i) => i.productId !== productId));
    setQtyDrafts((prev) => {
      if (!(productId in prev)) return prev;
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  };

  const resetForm = () => {
    setCustomerName('');
    setCustomerPhone('');
    setPaymentMethod('cash');
    setItems([]);
    setQtyDrafts({});
    setDiscountType('percent');
    setDiscountValue(0);
    setTaxRate(0);
    setAmountPaidInput('');
    setNote('');
    setProductQuery('');
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (items.length === 0) {
      setError('Add at least one grocery item to complete the bill.');
      return;
    }
    if (paymentMethod === 'cash' && amountPaidInput.trim() !== '' && parsedPaid < total) {
      setError('Amount received is less than the bill total.');
      return;
    }

    for (const item of items) {
      const prod = productById.get(item.productId);
      if (!prod) {
        setError(`${item.productName} is no longer in inventory.`);
        return;
      }
      if (item.quantity > prod.quantity) {
        setError(`Not enough stock for ${item.productName}. Only ${prod.quantity} ${prod.unit} available.`);
        return;
      }
    }

    setSubmitting(true);
    try {
      const createdBill = await onCompleteBill({
        customerName: customerName.trim() || 'Walk-in Customer',
        customerPhone: customerPhone.trim(),
        paymentMethod,
        items,
        discountType,
        discountValue: clampedDiscountVal,
        taxRate: clampedTaxRate,
        amountPaid: paymentMethod === 'cash' ? parsedPaid : total,
        note: note.trim(),
      });
      resetForm();
      onViewReceipt(createdBill);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save bill.');
    } finally {
      setSubmitting(false);
    }
  };

  const todaySalesTotal = useMemo(() => {
    const now = new Date();
    const today = getLocalDateKey(now);
    return bills
      .filter((b) => getLocalDateKey(b.createdAt?.toDate() ?? now) === today)
      .reduce((sum, b) => sum + b.total, 0);
  }, [bills]);

  return (
    <div className="space-y-4">
      {/* Top tab & daily summary bar */}
      <div className="bg-white border border-[#E5E7EB] rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 bg-[#F1F3F5] rounded-md">
          <button
            type="button"
            onClick={() => setTab('new')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              tab === 'new' ? 'bg-white text-[#111827] shadow-sm' : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            New Bill
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              tab === 'history' ? 'bg-white text-[#111827] shadow-sm' : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            Recent Bills ({bills.length})
          </button>
        </div>

        <div className="text-xs text-[#6B7280] tabular-nums">
          Today&apos;s billing total:{' '}
          <strong className="font-mono text-[#111827]">
            {formatCurrency(todaySalesTotal, currency)}
          </strong>
        </div>
      </div>

      {tab === 'new' && (
        <form onSubmit={handleSubmit} className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left column: customer details + product picker + line items */}
          <div className="lg:col-span-8 space-y-4">
            {/* Customer & payment metadata */}
            <div className="bg-white border border-[#E5E7EB] rounded-lg p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[#111827]">Customer &amp; Payment</h2>
              <div className="grid sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="bill-customer" className="block text-xs font-medium text-[#374151] mb-1.5">
                    Customer name
                  </label>
                  <input
                    id="bill-customer"
                    type="text"
                    maxLength={LIMITS.customerNameMax}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Walk-in Customer"
                    className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:border-[#14532D] bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="bill-phone" className="block text-xs font-medium text-[#374151] mb-1.5">
                    Phone (optional)
                  </label>
                  <input
                    id="bill-phone"
                    type="tel"
                    maxLength={LIMITS.customerPhoneMax}
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="e.g. 555-0192"
                    className="w-full px-3 py-2 text-sm font-mono border border-[#D1D5DB] rounded-md focus:border-[#14532D] bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="bill-payment" className="block text-xs font-medium text-[#374151] mb-1.5">
                    Payment method
                  </label>
                  <select
                    id="bill-payment"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:border-[#14532D] bg-white"
                  >
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                    <option value="upi">UPI / Transfer</option>
                    <option value="credit">Store Credit</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Product search & add */}
            <div className="bg-white border border-[#E5E7EB] rounded-lg p-5 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <h2 className="text-sm font-semibold text-[#111827]">Add Items to Bill</h2>
                {products.length === 0 && (
                  <button
                    type="button"
                    onClick={onAddProduct}
                    className="text-xs font-semibold text-[#14532D] hover:underline whitespace-nowrap"
                  >
                    Add a product first
                  </button>
                )}
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={productQuery}
                  onChange={(e) => setProductQuery(e.target.value)}
                  placeholder="Search grocery item by name, department, or aisle..."
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-[#D1D5DB] rounded-md focus:border-[#14532D] bg-white"
                />
              </div>

              {products.length > 0 && (
                <div className="grid sm:grid-cols-2 gap-2 pt-1 max-h-[240px] overflow-y-auto">
                  {matchingProducts.map((p) => {
                    const out = p.quantity <= 0;
                    const inCartQty = items.find((i) => i.productId === p.id)?.quantity ?? 0;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={out}
                        onClick={() => addProductToBill(p)}
                        className={`text-left px-3 py-2.5 rounded-md border flex items-center justify-between gap-3 transition-colors ${
                          out
                            ? 'border-[#E5E7EB] bg-[#F9FAFB] opacity-55 cursor-not-allowed'
                            : 'border-[#E5E7EB] bg-white hover:border-[#14532D] hover:bg-[#ECFDF3]/40'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#111827] truncate">{p.name}</p>
                          <p className="text-xs text-[#6B7280] font-mono tabular-nums">
                            {out ? 'Out of stock' : `${p.quantity} ${p.unit} left`}
                            {inCartQty > 0 ? ` · ${inCartQty} added` : ''}
                          </p>
                        </div>
                        <span className="text-xs font-mono font-semibold tabular-nums text-[#111827] shrink-0 text-right">
                          {formatCurrency(p.unitPrice, currency)}
                          <span className="block text-[10px] font-normal text-[#9CA3AF]">/{p.unit}</span>
                        </span>
                      </button>
                    );
                  })}
                  {matchingProducts.length === 0 && (
                    <p className="sm:col-span-2 text-xs text-[#6B7280] py-3 text-center">
                      No items match &ldquo;{productQuery}&rdquo;.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Line items table */}
            <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#111827]">
                  Line Items ({items.length})
                </h2>
                {items.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setItems([]);
                      setQtyDrafts({});
                    }}
                    className="text-xs font-medium text-[#6B7280] hover:text-[#B91C1C]"
                  >
                    Remove all
                  </button>
                )}
              </div>

              {items.length === 0 ? (
                <div className="px-5 py-12 text-center">
                  <p className="text-sm font-medium text-[#111827]">No items added yet</p>
                  <p className="text-xs text-[#6B7280] mt-1">
                    Select products above to build this customer&apos;s bill.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-xs font-medium text-[#6B7280]">
                        <th className="py-2.5 px-4">Item</th>
                        <th className="py-2.5 px-3 text-right">Unit Price</th>
                        <th className="py-2.5 px-3 text-center">Quantity</th>
                        <th className="py-2.5 px-3 text-right">Line Total</th>
                        <th className="py-2.5 px-4 text-right"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F3F4F6] text-sm">
                      {items.map((item) => {
                        const prod = productById.get(item.productId);
                        const stepQty = item.unit === 'g' ? 100 : 1;
                        const weightHint = formatWeightEquivalent(item.quantity, item.unit);
                        return (
                          <tr key={item.productId}>
                            <td className="py-3 px-4 max-w-[240px]">
                              <p className="font-medium text-[#111827] truncate">{item.productName}</p>
                              <p className="text-xs text-[#6B7280] font-mono tabular-nums">
                                {prod ? `${prod.quantity} ${item.unit} available` : item.unit}
                                {weightHint ? ` · ${item.quantity} ${item.unit} ≈ ${weightHint}` : ''}
                              </p>
                            </td>
                            <td className="py-3 px-3 text-right">
                              <input
                                type="number"
                                min={0}
                                max={LIMITS.priceMax}
                                step="any"
                                aria-label={`Unit price for ${item.productName}`}
                                value={item.unitPrice}
                                onChange={(e) => updateLinePrice(item.productId, Number(e.target.value))}
                                className="w-24 px-2 py-1 text-right text-xs font-mono tabular-nums border border-[#D1D5DB] rounded-md"
                              />
                            </td>
                            <td className="py-3 px-3 text-center">
                              <div className="inline-flex items-center border border-[#D1D5DB] rounded-md overflow-hidden bg-white">
                                <button
                                  type="button"
                                  onClick={() => updateLineQty(item.productId, item.quantity - stepQty)}
                                  aria-label={`Decrease quantity for ${item.productName}`}
                                  className="p-1.5 text-[#374151] hover:bg-[#F3F4F6]"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <input
                                  type="number"
                                  min={0.01}
                                  max={prod?.quantity ?? LIMITS.qtyMax}
                                  step="any"
                                  aria-label={`Quantity for ${item.productName}`}
                                  value={qtyDrafts[item.productId] ?? String(item.quantity)}
                                  onChange={(e) => handleQtyDraftChange(item.productId, e.target.value)}
                                  onBlur={() => commitQtyDraft(item.productId)}
                                  className="w-16 py-1 text-center text-xs font-mono tabular-nums border-x border-[#D1D5DB] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => updateLineQty(item.productId, item.quantity + stepQty)}
                                  aria-label={`Increase quantity for ${item.productName}`}
                                  className="p-1.5 text-[#14532D] hover:bg-[#ECFDF3]"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-[#111827] whitespace-nowrap">
                              {formatCurrency(item.lineTotal, currency)}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => removeLine(item.productId)}
                                aria-label={`Remove ${item.productName}`}
                                className="p-1.5 text-[#9CA3AF] hover:text-[#B91C1C] rounded-md"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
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

          {/* Right column: bill summary & checkout */}
          <div className="lg:col-span-4 bg-white border border-[#E5E7EB] rounded-lg p-5 space-y-5 lg:sticky lg:top-24">
            <h2 className="text-sm font-semibold text-[#111827] pb-3 border-b border-[#E5E7EB]">
              Bill Summary
            </h2>

            {error && (
              <div role="alert" className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3 py-2.5">
                {error}
              </div>
            )}

            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between text-[#4B5563]">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums font-medium text-[#111827]">
                  {formatCurrency(subtotal, currency)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="bill-discount" className="block text-xs text-[#6B7280] mb-1">
                    Discount
                  </label>
                  <div className="flex">
                    <input
                      id="bill-discount"
                      type="number"
                      min={0}
                      max={discountType === 'percent' ? 100 : LIMITS.priceMax}
                      step="0.01"
                      value={discountValue}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setDiscountValue(Number.isFinite(val) ? Math.max(0, val) : 0);
                      }}
                      className="w-full min-w-0 px-2.5 py-1.5 text-xs font-mono tabular-nums border border-[#D1D5DB] rounded-l-md"
                    />
                    <button
                      type="button"
                      onClick={() => setDiscountType((t) => (t === 'percent' ? 'flat' : 'percent'))}
                      title="Toggle percentage or flat discount"
                      className="px-2.5 py-1.5 text-xs font-mono font-medium border border-l-0 border-[#D1D5DB] bg-[#F9FAFB] hover:bg-[#F3F4F6] rounded-r-md whitespace-nowrap"
                    >
                      {discountType === 'percent' ? '%' : currency}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="bill-tax" className="block text-xs text-[#6B7280] mb-1">
                    Tax (%)
                  </label>
                  <input
                    id="bill-tax"
                    type="number"
                    min={0}
                    max={100}
                    step="0.1"
                    value={taxRate}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setTaxRate(Number.isFinite(val) ? Math.max(0, Math.min(100, val)) : 0);
                    }}
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-[#D1D5DB] rounded-md"
                  />
                </div>
              </div>

              {discountAmount > 0 && (
                <div className="flex items-center justify-between text-xs text-[#15803D]">
                  <span>Discount applied</span>
                  <span className="font-mono tabular-nums">
                    -{formatCurrency(discountAmount, currency)}
                  </span>
                </div>
              )}

              {taxAmount > 0 && (
                <div className="flex items-center justify-between text-xs text-[#4B5563]">
                  <span>Tax ({clampedTaxRate}%)</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(taxAmount, currency)}
                  </span>
                </div>
              )}

              <div className="pt-3 border-t border-[#E5E7EB] flex items-baseline justify-between">
                <span className="text-sm font-semibold text-[#111827]">Grand Total</span>
                <span className="text-2xl font-mono font-bold tabular-nums text-[#111827]">
                  {formatCurrency(total, currency)}
                </span>
              </div>

              {paymentMethod === 'cash' && (
                <div className="pt-2 space-y-2">
                  <div className="flex items-center justify-between">
                    <label htmlFor="bill-paid" className="text-xs font-medium text-[#374151]">
                      Cash received
                    </label>
                    <button
                      type="button"
                      onClick={() => setAmountPaidInput(total.toFixed(2))}
                      className="text-xs font-medium text-[#14532D] hover:underline"
                    >
                      Exact amount
                    </button>
                  </div>
                  <input
                    id="bill-paid"
                    type="number"
                    min={0}
                    max={LIMITS.priceMax * 10}
                    step="0.01"
                    value={amountPaidInput}
                    onChange={(e) => setAmountPaidInput(e.target.value)}
                    placeholder={total.toFixed(2)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D1D5DB] rounded-md"
                  />
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#6B7280]">Change due</span>
                    <span className="font-mono tabular-nums font-semibold text-[#111827]">
                      {formatCurrency(changeDue, currency)}
                    </span>
                  </div>
                </div>
              )}

              <div className="pt-1">
                <label htmlFor="bill-note" className="block text-xs text-[#6B7280] mb-1">
                  Note (optional)
                </label>
                <input
                  id="bill-note"
                  type="text"
                  maxLength={LIMITS.billNoteMax}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Delivery instruction or reference..."
                  className="w-full px-3 py-2 text-xs border border-[#D1D5DB] rounded-md"
                />
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <button
                type="submit"
                disabled={submitting || items.length === 0}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#14532D] hover:bg-[#0F3F22] disabled:opacity-55 rounded-md transition-colors"
              >
                <CheckCircle2 className="w-4 h-4" />
                {submitting ? 'Generating bill...' : 'Complete Bill'}
              </button>
              <button
                type="button"
                onClick={resetForm}
                disabled={submitting}
                className="w-full px-4 py-2 text-xs font-medium text-[#374151] border border-[#D1D5DB] hover:bg-[#F9FAFB] rounded-md transition-colors"
              >
                Clear Form
              </button>
            </div>
            <p className="text-[11px] text-[#6B7280] leading-relaxed">
              Completing a bill automatically deducts inventory and triggers low-stock alerts if
              any item drops to or below its threshold.
            </p>
          </div>
        </form>
      )}

      {tab === 'history' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E5E7EB] rounded-lg p-4">
            <div className="relative max-w-md">
              <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={historyQuery}
                onChange={(e) => setHistoryQuery(e.target.value)}
                placeholder="Search invoice number, customer name, or phone..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:border-[#14532D] bg-white"
              />
            </div>
          </div>

          <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
            {loading ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-10 bg-[#F3F4F6] rounded animate-pulse" />
                ))}
              </div>
            ) : filteredBills.length === 0 ? (
              <div className="px-6 py-16 text-center">
                <ReceiptText className="w-6 h-6 text-[#9CA3AF] mx-auto mb-2" />
                <p className="text-sm font-medium text-[#111827]">No bills recorded yet</p>
                <p className="text-xs text-[#6B7280] mt-1">
                  Completed customer invoices will appear here for lookup and reprinting.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-xs font-medium text-[#6B7280]">
                      <th className="py-3 px-4">Invoice</th>
                      <th className="py-3 px-3">Date</th>
                      <th className="py-3 px-3">Customer</th>
                      <th className="py-3 px-3">Payment</th>
                      <th className="py-3 px-3 text-right">Items</th>
                      <th className="py-3 px-3 text-right">Total</th>
                      <th className="py-3 px-4 text-right">Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F4F6] text-sm">
                    {filteredBills.map((bill) => (
                      <tr key={bill.id} className="hover:bg-[#F9FAFB] transition-colors">
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-[#111827] whitespace-nowrap">
                          {bill.invoiceNumber}
                        </td>
                        <td className="py-3 px-3 text-xs font-mono text-[#6B7280] whitespace-nowrap tabular-nums">
                          {formatRelativeTime(bill.createdAt?.toDate() ?? null)}
                        </td>
                        <td className="py-3 px-3 max-w-[200px]">
                          <p className="font-medium text-[#111827] truncate">{bill.customerName}</p>
                          {bill.customerPhone && (
                            <p className="text-xs font-mono text-[#6B7280]">{bill.customerPhone}</p>
                          )}
                        </td>
                        <td className="py-3 px-3 text-xs text-[#374151] whitespace-nowrap">
                          {PAYMENT_LABELS[bill.paymentMethod]}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-[#6B7280]">
                          {bill.items.reduce((s, i) => s + i.quantity, 0)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-[#111827] whitespace-nowrap">
                          {formatCurrency(bill.total, currency)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onViewReceipt(bill)}
                            className="text-xs font-semibold text-[#14532D] hover:underline"
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
