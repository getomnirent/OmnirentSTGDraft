import type { SupabaseClient } from '@supabase/supabase-js';
import { provisionChannexEntities, type ListingForProvision } from '@/lib/channex/provision';
import { fullSync } from '@/lib/channex/sync';
import { assertTransition, isReady } from './listing-state';
import { env } from '@/lib/env';

// Module 3 — Channel Connection. Kept architecturally clean so the production
// pre-connection gate slots in at EXACTLY ONE choke point: preConnectionCheck (§7.2).

export type ChannelKind = 'booking_com' | 'airbnb';

// THE single choke point. MVP has no gate — any `ready` listing can connect (§7.2).
// Production inserts the slot/paywall check here; one function, one call site.
async function preConnectionCheck(
  _db: SupabaseClient,
  _listingId: string,
): Promise<{ allowed: boolean; reason?: string }> {
  return { allowed: true };
}

interface ListingRow extends ListingForProvision {
  id: string;
  org_id: string;
  state: string;
  has_existing_bookings: boolean;
  channex_property_id: string | null;
  channex_room_type_id: string | null;
  channex_rate_plan_id: string | null;
  default_rate_minor: number | null;
}

async function loadListingForConnect(db: SupabaseClient, listingId: string): Promise<ListingRow> {
  const { data: l, error } = await db.from('listings').select('*').eq('id', listingId).single();
  if (error || !l) throw new Error(`listing ${listingId} not found`);

  const { data: photos } = await db
    .from('listing_photos')
    .select('storage_path, position')
    .eq('listing_id', listingId)
    .order('position');

  return {
    ...(l as ListingRow),
    photos: (photos ?? []).map((p) => ({
      // Public URL for Channex to fetch; storage bucket assumed public-read for photos.
      url: `${env.supabaseUrl()}/storage/v1/object/public/listing-photos/${p.storage_path}`,
      position: p.position,
    })),
  };
}

async function setState(
  db: SupabaseClient,
  listingId: string,
  from: string,
  to: string,
  extra: Record<string, unknown> = {},
) {
  assertTransition(from as never, to as never);
  await db.from('listings').update({ state: to, ...extra }).eq('id', listingId);
  await db.from('audit_log').insert({
    entity: 'listing',
    entity_id: listingId,
    actor_kind: 'system',
    action: 'state_change',
    diff: { from, to },
  });
}

// Connect a `ready` listing to one or more channels (§7.1).
export async function connectListing(
  db: SupabaseClient,
  listingId: string,
  channels: ChannelKind[],
): Promise<{ state: string; warnings: string[] }> {
  const listing = await loadListingForConnect(db, listingId);

  if (listing.state !== 'ready' && listing.state !== 'disconnected') {
    throw new Error(`listing must be ready to connect (is ${listing.state})`);
  }
  if (!isReady(listing)) throw new Error('listing is missing required fields for connection');

  const gate = await preConnectionCheck(db, listingId);
  if (!gate.allowed) throw new Error(gate.reason ?? 'connection not allowed');

  await setState(db, listingId, listing.state, 'connecting');

  try {
    // 1:1:1 provisioning (§1). Only on first connection — reuse stored UUIDs otherwise.
    let ids = {
      property_id: listing.channex_property_id,
      room_type_id: listing.channex_room_type_id,
      rate_plan_id: listing.channex_rate_plan_id,
    };
    if (!ids.property_id) {
      const created = await provisionChannexEntities(listing);
      ids = created;
      await db
        .from('listings')
        .update({
          channex_property_id: created.property_id,
          channex_room_type_id: created.room_type_id,
          channex_rate_plan_id: created.rate_plan_id,
        })
        .eq('id', listingId);
    }

    // Per-channel mapping ceremony (create channel → map room + rate → activate).
    // NOTE: the Booking.com/Airbnb mapping endpoints are NOT fixed by channex-integration.md
    // (§3 says read the two OTA guides at build time). We record the channel row and defer
    // the mapping API call to mapChannel(), which must be implemented against those guides.
    // MVP.md §7 forbids inventing Channex endpoints, so this is left as an explicit seam.
    for (const channel of channels) {
      await db
        .from('listing_channels')
        .upsert({ listing_id: listingId, channel, active: false }, { onConflict: 'listing_id,channel' });
      await mapChannel(db, listingId, channel, ids);
    }

    // Full sync — 500 days availability + rates in exactly 2 calls (§4.2).
    const sync = await fullSync(db, {
      id: listing.id,
      channex_property_id: ids.property_id,
      channex_room_type_id: ids.room_type_id,
      channex_rate_plan_id: ids.rate_plan_id,
      default_rate_minor: listing.default_rate_minor,
    });

    if (!sync.ok) {
      await setState(db, listingId, 'connecting', 'sync_error', {
        last_sync_error: sync.warnings.join('; '),
        last_sync_at: new Date().toISOString(),
      });
      return { state: 'sync_error', warnings: sync.warnings };
    }

    await setState(db, listingId, 'connecting', 'connected', {
      last_sync_at: new Date().toISOString(),
      last_sync_error: null,
    });

    // Connection-time backfill (§7.3) — only if flagged at listing creation.
    if (listing.has_existing_bookings) {
      await backfillExistingBookings(db, listing);
    }

    return { state: 'connected', warnings: [] };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await setState(db, listingId, 'connecting', 'sync_error', {
      last_sync_error: message,
      last_sync_at: new Date().toISOString(),
    });
    return { state: 'sync_error', warnings: [message] };
  }
}

// Explicit disconnect (§7.4). Existing reservations untouched; no Channex property deletion.
export async function disconnectListing(db: SupabaseClient, listingId: string) {
  const { data: l } = await db.from('listings').select('state').eq('id', listingId).single();
  if (!l) throw new Error('listing not found');
  await db.from('listing_channels').update({ active: false }).eq('listing_id', listingId);
  await setState(db, listingId, l.state, 'disconnected');
  return { state: 'disconnected' };
}

// --- Seams requiring the OTA mapping guides (§3) / backfill source decision (§7.3) ---

async function mapChannel(
  _db: SupabaseClient,
  _listingId: string,
  _channel: ChannelKind,
  _ids: { property_id: string | null; room_type_id: string | null; rate_plan_id: string | null },
): Promise<void> {
  // TODO(channex-guides): create channel → map BOTH room type AND rate plan → activate.
  // Mapping rooms only is not enough — rates must be mapped or the channel never activates
  // (§3). Endpoints come from the Booking.com / Airbnb mapping guides, not yet supplied.
  // Left intentionally unimplemented rather than inventing endpoints (MVP.md §7).
}

async function backfillExistingBookings(_db: SupabaseClient, _listing: ListingRow): Promise<number> {
  // TODO(open-item): §7.3 says import existing FUTURE reservations from the channel, while
  // §5 forbids ingesting from GET /bookings for the ongoing feed. The correct backfill
  // source (one-time bookings list vs. revisions feed replay) needs confirmation before
  // implementing — flagged for the founders, not assumed. Returns 0 until resolved.
  return 0;
}
