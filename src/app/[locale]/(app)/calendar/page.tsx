import { getTranslations } from 'next-intl/server';
import { createClient } from '@/lib/supabase/server';
import { addDays, eachDayOfInterval, format, parseISO } from 'date-fns';
import { businessToday } from '@/lib/domain/dates';
import { cn } from '@/lib/utils';

// Calendar (Module 4): multi-listing rows × dates, 3-month forward window (§8.1).
// Reservations render as bars color-coded by source; blocks distinctly. Range-select +
// price/block/clear popover is a client layer that POSTs to /api/calendar.
export const dynamic = 'force-dynamic';

export default async function CalendarPage() {
  const t = await getTranslations('calendar');
  const db = createClient();

  const start = businessToday();
  const end = addDays(start, 90); // minimum 3-month forward view (§8.1)
  const days = eachDayOfInterval({ start, end });
  const startStr = format(start, 'yyyy-MM-dd');
  const endStr = format(end, 'yyyy-MM-dd');

  const { data: listings } = await db
    .from('listings')
    .select('id, internal_title')
    .is('deleted_at', null)
    .order('internal_title');

  const listingIds = (listings ?? []).map((l) => l.id);

  const [{ data: reservations }, { data: blocks }] = await Promise.all([
    db
      .from('reservations')
      .select('listing_id, source, status, checkin, checkout')
      .in('listing_id', listingIds.length ? listingIds : ['00000000-0000-0000-0000-000000000000'])
      .neq('status', 'cancelled')
      .is('deleted_at', null)
      .lte('checkin', endStr)
      .gte('checkout', startStr),
    db
      .from('blocks')
      .select('listing_id, date_from, date_to, conflicted')
      .in('listing_id', listingIds.length ? listingIds : ['00000000-0000-0000-0000-000000000000'])
      .is('deleted_at', null)
      .lte('date_from', endStr)
      .gte('date_to', startStr),
  ]);

  const sourceColor = (source: string) =>
    source === 'booking_com'
      ? 'bg-source-booking'
      : source === 'airbnb'
        ? 'bg-source-airbnb'
        : 'bg-source-manual';

  function cellFor(listingId: string, day: Date) {
    for (const r of reservations ?? []) {
      if (r.listing_id === listingId && day >= parseISO(r.checkin) && day < parseISO(r.checkout)) {
        return <div className={cn('h-4 w-full', sourceColor(r.source))} title={`${r.source} (${r.status})`} />;
      }
    }
    for (const b of blocks ?? []) {
      if (b.listing_id === listingId && day >= parseISO(b.date_from) && day <= parseISO(b.date_to)) {
        return (
          <div
            className={cn('h-4 w-full', b.conflicted ? 'bg-red-500' : 'bg-gray-400')}
            title={b.conflicted ? t('conflict') : 'block'}
          />
        );
      }
    }
    return <div className="h-4 w-full" />;
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="min-w-max text-xs">
          <thead>
            <tr>
              <th className="sticky start-0 z-10 bg-background p-2 text-start font-medium">Listing</th>
              {days.map((d) => (
                <th key={d.toISOString()} className="min-w-[28px] p-1 text-center font-normal text-muted-foreground">
                  {format(d, 'd')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(listings ?? []).map((l) => (
              <tr key={l.id} className="border-t border-border">
                <td className="sticky start-0 z-10 bg-background p-2 font-medium">{l.internal_title}</td>
                {days.map((d) => (
                  <td key={d.toISOString()} className="p-0.5">
                    {cellFor(l.id, d)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        Legend: <span className="text-source-booking">Booking.com</span> ·{' '}
        <span className="text-source-airbnb">Airbnb</span> ·{' '}
        <span className="text-source-manual">Manual</span> · gray = block · red = conflict
      </p>
    </div>
  );
}
