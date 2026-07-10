import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays } from 'date-fns';
import { buildPropertyAri } from './derive';
import { pushAvailability, pushRestrictions } from './ari';
import { businessToday } from '@/lib/domain/dates';

// Full sync (§4.2): push 500 days of availability (1 call) + 500 days of rates (1 call)
// for a property — exactly 2 API calls (DoD #12). Triggered on: first connection,
// recovery from sync_error, admin "retry sync". NEVER on a timer.

const FULL_SYNC_DAYS = 500;

interface ListingRow {
  id: string;
  channex_property_id: string | null;
  channex_room_type_id: string | null;
  channex_rate_plan_id: string | null;
  default_rate_minor: number | null;
}

export async function fullSync(db: SupabaseClient, listing: ListingRow) {
  if (!listing.channex_property_id) {
    throw new Error(`Listing ${listing.id} has no Channex property — cannot full sync`);
  }
  const from = businessToday();
  const to = addDays(from, FULL_SYNC_DAYS);

  const { availability, restrictions } = await buildPropertyAri(db, listing, from, to);

  // Two calls, always. Availability first so dates open before rates land.
  const availResult = await pushAvailability(availability);
  const rateResult = await pushRestrictions(restrictions);

  const warnings = [...availResult.warnings, ...rateResult.warnings];
  return {
    ok: availResult.ok && rateResult.ok,
    warnings,
    taskIds: [availResult.taskId, rateResult.taskId].filter(Boolean) as string[],
  };
}
