import { getTranslations } from 'next-intl/server';
import { createClient } from '@/lib/supabase/server';
import { NewReservationForm } from '@/components/new-reservation-form';
import { formatMinor } from '@/lib/utils';

const SOURCE_LABEL: Record<string, string> = {
  booking_com: 'Booking.com',
  airbnb: 'Airbnb',
  manual: 'Manual',
  broker: 'Broker',
  repeat_guest: 'Repeat guest',
};

// Reservations list (§9.3). Filterable by listing/source/status/date; upcoming first.
// Detail + edit-guest + cancel are wired via /api/reservations/[id]/*.
export const dynamic = 'force-dynamic';

export default async function ReservationsPage() {
  const t = await getTranslations('reservations');
  const db = createClient();

  const { data: reservations } = await db
    .from('reservations')
    .select('id, source, status, checkin, checkout, guest_name, currency, amount_minor, listings(internal_title)')
    .is('deleted_at', null)
    .order('checkin', { ascending: true })
    .gte('checkout', new Date().toISOString().slice(0, 10));

  const { data: listingOptions } = await db
    .from('listings')
    .select('id, internal_title, currency')
    .is('deleted_at', null)
    .order('internal_title');

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>

      <NewReservationForm listings={listingOptions ?? []} />
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th className="p-3 text-start font-medium">Listing</th>
              <th className="p-3 text-start font-medium">{t('guestName')}</th>
              <th className="p-3 text-start font-medium">Dates</th>
              <th className="p-3 text-start font-medium">{t('source')}</th>
              <th className="p-3 text-start font-medium">{t('status')}</th>
              <th className="p-3 text-start font-medium">Price</th>
            </tr>
          </thead>
          <tbody>
            {(reservations ?? []).map((r) => (
              <tr key={r.id} className="border-t border-border">
                <td className="p-3">{(r.listings as { internal_title?: string })?.internal_title ?? '—'}</td>
                <td className="p-3">{r.guest_name ?? '—'}</td>
                <td className="p-3">
                  {r.checkin} → {r.checkout}
                </td>
                <td className="p-3">{SOURCE_LABEL[r.source] ?? r.source}</td>
                <td className="p-3">
                  {r.status === 'conflict' ? (
                    <span className="rounded bg-red-100 px-2 py-0.5 text-xs text-red-800">conflict</span>
                  ) : (
                    r.status
                  )}
                </td>
                <td className="p-3">{formatMinor(r.amount_minor, r.currency)}</td>
              </tr>
            ))}
            {(!reservations || reservations.length === 0) && (
              <tr>
                <td colSpan={6} className="p-6 text-center text-muted-foreground">
                  No upcoming reservations.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
