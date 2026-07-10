'use client';

import { useState } from 'react';
import { useRouter } from '@/i18n/routing';

interface ListingOption {
  id: string;
  internal_title: string;
  currency: string;
}

// Add-a-reservation form. POSTs to /api/reservations, which row-locks and rejects overlaps
// (§8.4) — a double-book returns 409 and is surfaced inline.
export function NewReservationForm({ listings }: { listings: ListingOption[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currency, setCurrency] = useState(listings[0]?.currency ?? 'GBP');

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    const amountMajor = fd.get('amount') ? Number(fd.get('amount')) : null;

    try {
      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listingId: fd.get('listingId'),
          source: fd.get('source'),
          checkin: fd.get('checkin'),
          checkout: fd.get('checkout'),
          guestName: fd.get('guestName'),
          guestEmail: fd.get('guestEmail') || null,
          guestPhone: fd.get('guestPhone') || null,
          currency: fd.get('currency'),
          amountMinor: amountMajor != null ? Math.round(amountMajor * 100) : null,
          notes: fd.get('notes') || null,
        }),
      });
      if (res.status === 409) throw new Error('Those dates overlap an existing reservation on this listing.');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(typeof body.error === 'string' ? body.error : 'Could not create reservation');
      }
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (listings.length === 0) {
    return <p className="text-sm text-muted-foreground">Create a listing first to add reservations.</p>;
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="rounded bg-primary px-3 py-2 text-sm text-primary-foreground">
        + New reservation
      </button>
    );
  }

  const input = 'w-full rounded border border-border bg-background px-3 py-2 text-sm';
  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-lg border border-border p-4">
      <div className="grid grid-cols-2 gap-3">
        <label className="col-span-2 space-y-1">
          <span className="text-xs text-muted-foreground">Listing *</span>
          <select
            name="listingId"
            required
            className={input}
            onChange={(e) => {
              const l = listings.find((x) => x.id === e.target.value);
              if (l) setCurrency(l.currency);
            }}
          >
            {listings.map((l) => (
              <option key={l.id} value={l.id}>
                {l.internal_title}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted-foreground">Check-in *</span>
          <input name="checkin" type="date" required className={input} />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted-foreground">Check-out *</span>
          <input name="checkout" type="date" required className={input} />
        </label>
        <label className="col-span-2 space-y-1">
          <span className="text-xs text-muted-foreground">Guest name *</span>
          <input name="guestName" required className={input} />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted-foreground">Guest email</span>
          <input name="guestEmail" type="email" className={input} />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted-foreground">Guest phone</span>
          <input name="guestPhone" className={input} />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted-foreground">Source *</span>
          <select name="source" className={input} defaultValue="manual">
            <option value="manual">Manual</option>
            <option value="broker">Broker</option>
            <option value="repeat_guest">Repeat guest</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted-foreground">Currency *</span>
          <select name="currency" className={input} value={currency} onChange={(e) => setCurrency(e.target.value)}>
            <option value="GBP">GBP</option>
            <option value="EGP">EGP</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted-foreground">Amount</span>
          <input name="amount" type="number" step="0.01" min="0" className={input} placeholder="800.00" />
        </label>
        <label className="col-span-2 space-y-1">
          <span className="text-xs text-muted-foreground">Notes</span>
          <input name="notes" className={input} />
        </label>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="rounded bg-primary px-3 py-2 text-sm text-primary-foreground disabled:opacity-50">
          {busy ? 'Saving…' : 'Create reservation'}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded border border-border px-3 py-2 text-sm">
          Cancel
        </button>
      </div>
    </form>
  );
}
