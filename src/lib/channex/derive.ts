import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays, eachDayOfInterval, format, parseISO } from 'date-fns';
import type { AvailabilityValue, RestrictionValue } from './ari';

// Derives the batched ARI payloads for one property from current DB state.
// availability(date) = 0 if an active reservation or block covers it, else 1 (§4.3).
// rates = whole window at default rate, then override sub-ranges appended (FIFO last-win, §4).

const fmt = (d: Date) => format(d, 'yyyy-MM-dd');

// Collapse a per-date value map into contiguous [from,to] range objects.
function collapse<T extends number>(
  days: Date[],
  valueAt: (d: Date) => T,
): Array<{ date_from: string; date_to: string; value: T }> {
  const out: Array<{ date_from: string; date_to: string; value: T }> = [];
  let start: Date | null = null;
  let cur: T | null = null;
  for (const d of days) {
    const v = valueAt(d);
    if (start === null) {
      start = d;
      cur = v;
    } else if (v !== cur) {
      out.push({ date_from: fmt(start), date_to: fmt(addDays(d, -1)), value: cur as T });
      start = d;
      cur = v;
    }
  }
  if (start !== null) {
    out.push({ date_from: fmt(start), date_to: fmt(days[days.length - 1]), value: cur as T });
  }
  return out;
}

interface ListingRow {
  id: string;
  channex_property_id: string | null;
  channex_room_type_id: string | null;
  channex_rate_plan_id: string | null;
  default_rate_minor: number | null;
}

// covers(date) — reservation checkout is exclusive; block date_to is inclusive.
export async function buildPropertyAri(
  db: SupabaseClient,
  listing: ListingRow,
  from: Date,
  to: Date,
): Promise<{ availability: AvailabilityValue[]; restrictions: RestrictionValue[] }> {
  const propertyId = listing.channex_property_id!;
  const roomTypeId = listing.channex_room_type_id!;
  const ratePlanId = listing.channex_rate_plan_id!;

  const fromStr = fmt(from);
  const toStr = fmt(to);

  const { data: reservations } = await db
    .from('reservations')
    .select('checkin, checkout, status')
    .eq('listing_id', listing.id)
    .is('deleted_at', null)
    .neq('status', 'cancelled')
    .lte('checkin', toStr)
    .gte('checkout', fromStr);

  const { data: blocks } = await db
    .from('blocks')
    .select('date_from, date_to')
    .eq('listing_id', listing.id)
    .is('deleted_at', null)
    .lte('date_from', toStr)
    .gte('date_to', fromStr);

  const { data: overrides } = await db
    .from('rate_overrides')
    .select('date_from, date_to, rate_minor')
    .eq('listing_id', listing.id)
    .is('deleted_at', null)
    .lte('date_from', toStr)
    .gte('date_to', fromStr);

  const days = eachDayOfInterval({ start: from, end: to });

  const isClosed = (d: Date): 0 | 1 => {
    for (const r of reservations ?? []) {
      // [checkin, checkout) — checkout exclusive
      if (d >= parseISO(r.checkin) && d < parseISO(r.checkout)) return 0;
    }
    for (const b of blocks ?? []) {
      // [date_from, date_to] — inclusive
      if (d >= parseISO(b.date_from) && d <= parseISO(b.date_to)) return 0;
    }
    return 1;
  };

  const rateAt = (d: Date): number => {
    let rate = listing.default_rate_minor ?? 0;
    for (const o of overrides ?? []) {
      if (d >= parseISO(o.date_from) && d <= parseISO(o.date_to)) rate = o.rate_minor;
    }
    return rate;
  };

  const availability: AvailabilityValue[] = collapse(days, isClosed).map((r) => ({
    property_id: propertyId,
    room_type_id: roomTypeId,
    date_from: r.date_from,
    date_to: r.date_to,
    availability: r.value,
  }));

  // Rate must be > 0 (§4) — drop any zero-rate spans rather than let Channex reject them.
  const restrictions: RestrictionValue[] = collapse(days, rateAt)
    .filter((r) => r.value > 0)
    .map((r) => ({
      property_id: propertyId,
      rate_plan_id: ratePlanId,
      date_from: r.date_from,
      date_to: r.date_to,
      rate: r.value,
    }));

  return { availability, restrictions };
}
