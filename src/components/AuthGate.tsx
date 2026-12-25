import { useState } from 'react';
import { ReceiptText, BellRing, Boxes, ArrowRight } from 'lucide-react';

interface AuthGateProps {
  onSignIn: () => Promise<void>;
  error: string | null;
}

export function AuthGate({ onSignIn, error }: AuthGateProps) {
  const [signingIn, setSigningIn] = useState(false);

  const handleSignIn = async () => {
    setSigningIn(true);
    try {
      await onSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#111827] flex flex-col">
      <header className="w-full max-w-[1200px] mx-auto px-6 py-5 flex items-center justify-between gap-8 border-b border-[#E5E7EB]">
        <span className="text-lg font-bold tracking-tight text-[#111827] whitespace-nowrap shrink-0">
          Shelfmark
        </span>
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#4B5563]">
          <a href="#workflow" className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0">
            Workflow
          </a>
          <a href="#preview" className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0">
            Preview
          </a>
        </nav>
        <button
          type="button"
          onClick={handleSignIn}
          disabled={signingIn}
          className="px-4 py-2 text-sm font-medium text-white bg-[#14532D] hover:bg-[#0F3F22] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          {signingIn ? 'Signing in...' : 'Sign in'}
        </button>
      </header>

      <main className="flex-1 w-full max-w-[1200px] mx-auto px-6 py-12 lg:py-20">
        <div className="grid lg:grid-cols-12 gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <h1
              className="text-[clamp(2.2rem,4vw,3.4rem)] font-semibold tracking-tight leading-[1.08] text-[#111827] mb-5"
              style={{ textWrap: 'balance' }}
            >
              Grocery inventory and billing that alerts you before shelves run dry.
            </h1>
            <p className="text-base text-[#4B5563] leading-relaxed max-w-[54ch] mb-8">
              Track stock across aisles, create customer bills with automatic inventory deduction,
              and receive instant low-stock and expiration alerts synced in real time.
            </p>

            <div className="flex flex-wrap items-center gap-4 mb-6">
              <button
                type="button"
                onClick={handleSignIn}
                disabled={signingIn}
                className="inline-flex items-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-[#14532D] hover:bg-[#0F3F22] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <span>{signingIn ? 'Connecting account...' : 'Continue with Google'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <span className="text-xs text-[#6B7280]">
                Private store ledger · Real-time sync
              </span>
            </div>

            {error && (
              <div
                role="alert"
                className="text-sm text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-4 py-3 max-w-md"
              >
                {error}
              </div>
            )}
          </div>

          <div
            id="preview"
            className="lg:col-span-6 bg-white border border-[#E5E7EB] rounded-lg p-6 flex flex-col justify-between gap-6"
          >
            <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-4">
              <div>
                <h2 className="text-sm font-semibold text-[#111827]">Live Stock Snapshot</h2>
                <p className="text-xs text-[#6B7280] mt-0.5">Cooler A1 · Bakery · Produce</p>
              </div>
              <span className="text-xs font-medium text-[#B91C1C] tabular-nums">
                2 Out of Stock
              </span>
            </div>

            <div className="divide-y divide-[#F3F4F6]">
              {[
                { name: 'Organic Whole Milk (1 Gal)', aisle: 'Cooler A1', qty: '0', min: '12', status: 'Out of Stock', tone: 'text-[#B91C1C]' },
                { name: 'Sourdough Country Loaf', aisle: 'Aisle 1', qty: '3', min: '8', status: 'Low Stock', tone: 'text-[#B45309]' },
                { name: 'Hass Avocados (4-Pack)', aisle: 'Produce 2', qty: '5', min: '10', status: 'Low Stock', tone: 'text-[#B45309]' },
                { name: 'Pasture-Raised Eggs (12ct)', aisle: 'Cooler A2', qty: '22', min: '10', status: 'In Stock', tone: 'text-[#15803D]' },
              ].map((row) => (
                <div key={row.name} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#111827] truncate">{row.name}</p>
                    <p className="text-xs text-[#6B7280]">{row.aisle} · Min {row.min}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-mono font-medium text-[#111827] tabular-nums">
                      {row.qty} on hand
                    </p>
                    <p className={`text-xs font-medium ${row.tone}`}>{row.status}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-[#E5E7EB] flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs text-[#6B7280]">Sample Invoice · Paid Cash</p>
                <p className="text-sm font-medium text-[#111827] truncate">
                  INV-261225-4821 · 4 items
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-base font-mono font-semibold tabular-nums text-[#111827]">₹1,840.00</p>
                <p className="text-xs text-[#15803D]">Stock updated</p>
              </div>
            </div>
          </div>
        </div>

        <section
          id="workflow"
          className="mt-16 pt-10 border-t border-[#E5E7EB] grid md:grid-cols-3 gap-8"
        >
          <div className="flex flex-col gap-2">
            <ReceiptText className="w-5 h-5 text-[#14532D]" />
            <h3 className="text-base font-semibold text-[#111827]">Fast Customer Billing</h3>
            <p className="text-sm text-[#4B5563] leading-relaxed">
              Build itemized invoices with discounts, tax, and cash change calculation, then print
              clean receipts and deduct stock in one step.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <BellRing className="w-5 h-5 text-[#14532D]" />
            <h3 className="text-base font-semibold text-[#111827]">Real-Time Stock Alerts</h3>
            <p className="text-sm text-[#4B5563] leading-relaxed">
              Automatic low-stock and out-of-stock alerts sync instantly across tabs whenever a
              bill pushes inventory below threshold.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <Boxes className="w-5 h-5 text-[#14532D]" />
            <h3 className="text-base font-semibold text-[#111827]">Audit Log &amp; Reorder CSV</h3>
            <p className="text-sm text-[#4B5563] leading-relaxed">
              Every bill, restock, and shrinkage event is logged immutably, with one-click CSV
              reorder sheets for your suppliers.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
