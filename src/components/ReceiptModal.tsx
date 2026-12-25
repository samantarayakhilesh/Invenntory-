import { X, Printer } from 'lucide-react';
import type { Bill, CurrencyCode } from '../lib/types';
import { formatCurrency, PAYMENT_LABELS } from '../lib/validation';

interface ReceiptModalProps {
  bill: Bill | null;
  storeName: string;
  currency: CurrencyCode;
  onClose: () => void;
}

export function ReceiptModal({ bill, storeName, currency, onClose }: ReceiptModalProps) {
  if (!bill) return null;

  const issuedAt = bill.createdAt?.toDate() ?? new Date();

  return (
    <div
      className="fixed inset-0 z-50 bg-[#111827]/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
    >
      <div className="bg-white border border-[#E5E7EB] rounded-lg w-full max-w-md overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex items-center justify-between gap-4">
          <h2 id="receipt-modal-title" className="text-sm font-semibold text-[#111827]">
            Invoice Receipt
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt"
            className="p-1.5 text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div id="printable-receipt" className="overflow-y-auto px-6 py-5 space-y-4 bg-white">
          <div className="text-center border-b border-dashed border-[#D1D5DB] pb-4">
            <h3 className="text-base font-bold text-[#111827]">{storeName}</h3>
            <p className="text-xs font-mono text-[#4B5563] mt-1">{bill.invoiceNumber}</p>
            <p className="text-xs text-[#6B7280] mt-0.5 tabular-nums">
              {issuedAt.toLocaleString(undefined, {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </p>
          </div>

          <div className="flex justify-between text-xs text-[#4B5563] gap-4">
            <div className="min-w-0">
              <p className="text-[#6B7280]">Customer</p>
              <p className="font-medium text-[#111827] truncate">{bill.customerName}</p>
              {bill.customerPhone && (
                <p className="font-mono text-[#4B5563]">{bill.customerPhone}</p>
              )}
            </div>
            <div className="text-right shrink-0">
              <p className="text-[#6B7280]">Payment</p>
              <p className="font-medium text-[#111827]">{PAYMENT_LABELS[bill.paymentMethod]}</p>
            </div>
          </div>

          <div className="border-t border-b border-dashed border-[#D1D5DB] py-3 space-y-2">
            <div className="grid grid-cols-12 text-[11px] font-medium text-[#6B7280]">
              <span className="col-span-6">Item</span>
              <span className="col-span-2 text-right">Qty</span>
              <span className="col-span-2 text-right">Rate</span>
              <span className="col-span-2 text-right">Total</span>
            </div>
            {bill.items.map((item) => (
              <div key={item.productId} className="grid grid-cols-12 text-xs items-start gap-1">
                <span className="col-span-6 text-[#111827] leading-snug">{item.productName}</span>
                <span className="col-span-2 text-right font-mono tabular-nums text-[#374151]">
                  {item.quantity}
                </span>
                <span className="col-span-2 text-right font-mono tabular-nums text-[#6B7280]">
                  {item.unitPrice.toFixed(2)}
                </span>
                <span className="col-span-2 text-right font-mono tabular-nums text-[#111827] font-medium">
                  {item.lineTotal.toFixed(2)}
                </span>
              </div>
            ))}
          </div>

          <dl className="space-y-1.5 text-xs">
            <div className="flex justify-between text-[#4B5563]">
              <dt>Subtotal</dt>
              <dd className="font-mono tabular-nums">{formatCurrency(bill.subtotal, currency)}</dd>
            </div>
            {bill.discountAmount > 0 && (
              <div className="flex justify-between text-[#15803D]">
                <dt>
                  Discount
                  {bill.discountType === 'percent' ? ` (${bill.discountValue}%)` : ''}
                </dt>
                <dd className="font-mono tabular-nums">
                  -{formatCurrency(bill.discountAmount, currency)}
                </dd>
              </div>
            )}
            {bill.taxAmount > 0 && (
              <div className="flex justify-between text-[#4B5563]">
                <dt>Tax ({bill.taxRate}%)</dt>
                <dd className="font-mono tabular-nums">{formatCurrency(bill.taxAmount, currency)}</dd>
              </div>
            )}
            <div className="flex justify-between text-sm font-bold text-[#111827] pt-2 border-t border-[#E5E7EB]">
              <dt>Total</dt>
              <dd className="font-mono tabular-nums">{formatCurrency(bill.total, currency)}</dd>
            </div>
            <div className="flex justify-between text-[#4B5563] pt-1">
              <dt>Paid ({PAYMENT_LABELS[bill.paymentMethod]})</dt>
              <dd className="font-mono tabular-nums">{formatCurrency(bill.amountPaid, currency)}</dd>
            </div>
            {bill.changeDue > 0 && (
              <div className="flex justify-between text-[#111827] font-medium">
                <dt>Change Due</dt>
                <dd className="font-mono tabular-nums">{formatCurrency(bill.changeDue, currency)}</dd>
              </div>
            )}
          </dl>

          {bill.note && (
            <p className="text-xs text-[#6B7280] pt-2 border-t border-[#F3F4F6]">
              Note: {bill.note}
            </p>
          )}

          <p className="text-center text-[11px] text-[#9CA3AF] pt-2">
            Thank you for shopping with us.
          </p>
        </div>

        <div className="px-5 py-3.5 border-t border-[#E5E7EB] flex items-center justify-end gap-2 bg-[#F9FAFB]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-[#374151] border border-[#D1D5DB] bg-white hover:bg-[#F3F4F6] rounded-md transition-colors whitespace-nowrap"
          >
            Done
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#14532D] hover:bg-[#0F3F22] rounded-md transition-colors whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Receipt
          </button>
        </div>
      </div>
    </div>
  );
}
