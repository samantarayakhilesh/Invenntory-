import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { CurrencyCode, StoreConfig } from '../lib/types';
import { CURRENCIES, LIMITS } from '../lib/validation';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  store: StoreConfig | null;
  onSave: (updates: Partial<Pick<StoreConfig, 'name' | 'currency' | 'soundAlerts'>>) => Promise<void>;
}

export function SettingsModal({ open, onClose, store, onSave }: SettingsModalProps) {
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [soundAlerts, setSoundAlerts] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !store) return;
    setName(store.name);
    setCurrency(store.currency);
    setSoundAlerts(store.soundAlerts);
    setError(null);
  }, [open, store]);

  if (!open || !store) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Store name cannot be empty.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({ name: cleanName, currency, soundAlerts });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#111827]/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="bg-white border border-[#E5E7EB] rounded-lg w-full max-w-md overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E5E7EB] flex items-center justify-between gap-4">
          <h2 id="settings-modal-title" className="text-base font-semibold text-[#111827]">
            Store Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          {error && (
            <div role="alert" className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3.5 py-2.5">
              {error}
            </div>
          )}
          <div>
            <label htmlFor="store-name" className="block text-xs font-medium text-[#374151] mb-1.5">
              Store name
            </label>
            <input
              id="store-name"
              type="text"
              required
              maxLength={LIMITS.storeNameMax}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:border-[#14532D]"
            />
          </div>

          <div>
            <label htmlFor="store-currency" className="block text-xs font-medium text-[#374151] mb-1.5">
              Currency
            </label>
            <select
              id="store-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:border-[#14532D] bg-white"
            >
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-start gap-3 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={soundAlerts}
              onChange={(e) => setSoundAlerts(e.target.checked)}
              className="mt-0.5 accent-[#14532D]"
            />
            <span className="text-sm text-[#374151]">
              Play sound cues for completed bills and new low-stock alerts
            </span>
          </label>

          <div className="pt-4 border-t border-[#E5E7EB] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#374151] border border-[#D1D5DB] hover:bg-[#F9FAFB] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#14532D] hover:bg-[#0F3F22] disabled:opacity-60 rounded-md"
            >
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
