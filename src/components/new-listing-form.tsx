'use client';

import { useState } from 'react';
import { useRouter } from '@/i18n/routing';

// Add-a-property form. Creates a draft (POST /api/listings) then fills the fields
// (PATCH /api/listings/[id]); the API auto-promotes draft→ready once required fields are
// complete (§6.3). All required-for-ready fields are marked *.
export function NewListingForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    const num = (k: string) => {
      const v = fd.get(k);
      return v === '' || v == null ? null : Number(v);
    };
    const rateMajor = num('defaultRate');

    try {
      // 1) create draft
      const createRes = await fetch('/api/listings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ internalTitle: fd.get('internalTitle'), currency: fd.get('currency') }),
      });
      if (!createRes.ok) throw new Error((await createRes.json()).error ?? 'create failed');
      const { id } = await createRes.json();

      // 2) fill fields → promotes to ready
      const patchRes = await fetch(`/api/listings/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          internalTitle: fd.get('internalTitle'),
          guestTitle: fd.get('guestTitle') || null,
          description: fd.get('description') || null,
          street: fd.get('street'),
          city: fd.get('city'),
          country: fd.get('country'),
          zipCode: fd.get('zipCode'),
          latitude: num('latitude'),
          longitude: num('longitude'),
          contactEmail: fd.get('contactEmail'),
          contactPhone: fd.get('contactPhone'),
          currency: fd.get('currency'),
          maxAdults: num('maxAdults') ?? 2,
          maxChildren: num('maxChildren') ?? 0,
          defaultRateMinor: rateMajor != null ? Math.round(rateMajor * 100) : null,
          hasExistingBookings: fd.get('hasExistingBookings') === 'on',
        }),
      });
      if (!patchRes.ok) throw new Error((await patchRes.json()).error ?? 'save failed');

      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="rounded bg-primary px-3 py-2 text-sm text-primary-foreground">
        + New listing
      </button>
    );
  }

  const input = 'w-full rounded border border-border bg-background px-3 py-2 text-sm';
  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-lg border border-border p-4">
      <div className="grid grid-cols-2 gap-3">
        <label className="col-span-2 space-y-1">
          <span className="text-xs text-muted-foreground">Internal title *</span>
          <input name="internalTitle" required className={input} placeholder="Nile View 2BR — Zamalek" />
        </label>
        <label className="col-span-2 space-y-1">
          <span className="text-xs text-muted-foreground">Guest-facing title</span>
          <input name="guestTitle" className={input} />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted-foreground">Street *</span>
          <input name="street" required className={input} />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted-foreground">City *</span>
          <input name="city" required className={input} defaultValue="Cairo" />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted-foreground">Country (ISO-2) *</span>
          <input name="country" required maxLength={2} className={input} defaultValue="EG" />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted-foreground">Zip code *</span>
          <input name="zipCode" required className={input} />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted-foreground">Latitude *</span>
          <input name="latitude" type="number" step="any" required className={input} defaultValue="30.06" />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted-foreground">Longitude *</span>
          <input name="longitude" type="number" step="any" required className={input} defaultValue="31.22" />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted-foreground">Contact email *</span>
          <input name="contactEmail" type="email" required className={input} />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted-foreground">Contact phone *</span>
          <input name="contactPhone" required className={input} />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted-foreground">Currency *</span>
          <select name="currency" className={input} defaultValue="GBP">
            <option value="GBP">GBP (staging)</option>
            <option value="EGP">EGP</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted-foreground">Default nightly rate *</span>
          <input name="defaultRate" type="number" step="0.01" min="0.01" required className={input} placeholder="200.00" />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted-foreground">Max adults</span>
          <input name="maxAdults" type="number" min="1" defaultValue="2" className={input} />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted-foreground">Max children</span>
          <input name="maxChildren" type="number" min="0" defaultValue="0" className={input} />
        </label>
        <label className="col-span-2 flex items-center gap-2 text-sm">
          <input name="hasExistingBookings" type="checkbox" />
          <span>This listing has existing bookings (drives connection-time backfill)</span>
        </label>
        <label className="col-span-2 space-y-1">
          <span className="text-xs text-muted-foreground">Description</span>
          <textarea name="description" rows={2} className={input} />
        </label>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="rounded bg-primary px-3 py-2 text-sm text-primary-foreground disabled:opacity-50">
          {busy ? 'Saving…' : 'Create listing'}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded border border-border px-3 py-2 text-sm">
          Cancel
        </button>
      </div>
    </form>
  );
}
