import { channex } from './client';
import { BUSINESS_TIMEZONE } from '@/lib/env';

// Entity mapping: flat Listing → Channex Property/RoomType/RatePlan, 1:1:1 (§1).
// Created in order; all three UUIDs stored on the listing row.

export interface ListingForProvision {
  guest_title: string | null;
  internal_title: string;
  currency: string;
  contact_email: string | null;
  contact_phone: string | null;
  street: string | null;
  city: string | null;
  country: string | null;
  zip_code: string | null;
  latitude: number | null;
  longitude: number | null;
  max_adults: number;
  max_children: number;
  photos: Array<{ url: string; position: number }>;
}

interface CreatedIds {
  property_id: string;
  room_type_id: string;
  rate_plan_id: string;
}

function propertyPayload(l: ListingForProvision) {
  return {
    property: {
      title: l.guest_title || l.internal_title,
      currency: l.currency, // must equal rate plan currency or mapping fails (§1)
      email: l.contact_email,
      phone: l.contact_phone,
      address: l.street,
      city: l.city,
      country: l.country,
      zip_code: l.zip_code,
      latitude: l.latitude,
      longitude: l.longitude,
      property_type: 'apartment', // NEVER 'hotel' — Channex bills differently (§1)
      timezone: BUSINESS_TIMEZONE,
      settings: {
        // allow_availability_autoupdate_on_confirmation is read-only true.
        allow_availability_autoupdate_on_modification: false,
        allow_availability_autoupdate_on_cancellation: false,
        min_stay_type: 'arrival',
      },
      // Photos are FULL-REPLACE on every update — always send the complete list (§1).
      content: {
        photos: l.photos
          .slice()
          .sort((a, b) => a.position - b.position)
          .map((p, i) => ({ url: p.url, position: i })), // position 0 = cover
      },
    },
  };
}

function roomTypePayload(propertyId: string, l: ListingForProvision) {
  return {
    room_type: {
      property_id: propertyId,
      title: l.guest_title || l.internal_title,
      // Occupancy caps rate plan occupancy — keep equal (§1).
      occ_adults: l.max_adults,
      occ_children: l.max_children,
      count_of_rooms: 1, // inventory of exactly 1
    },
  };
}

function ratePlanPayload(propertyId: string, roomTypeId: string, l: ListingForProvision) {
  return {
    rate_plan: {
      property_id: propertyId,
      room_type_id: roomTypeId,
      title: 'Standard',
      sell_mode: 'per_room',
      rate_mode: 'manual',
      currency: l.currency, // must equal property currency (§1)
      // Real rate goes via ARI immediately after creation (rate 0 default here) — §1/§4.
      options: [{ occupancy: l.max_adults, is_primary: true, rate: 0 }],
    },
  };
}

// Create the three entities in order. Returns their UUIDs for storage on the listing.
export async function provisionChannexEntities(l: ListingForProvision): Promise<CreatedIds> {
  const prop = await channex.post<{ id: string }>('/properties', propertyPayload(l));
  const propertyId = prop.data!.id;

  const room = await channex.post<{ id: string }>(
    '/room_types',
    roomTypePayload(propertyId, l),
  );
  const roomTypeId = room.data!.id;

  const rate = await channex.post<{ id: string }>(
    '/rate_plans',
    ratePlanPayload(propertyId, roomTypeId, l),
  );
  const ratePlanId = rate.data!.id;

  return { property_id: propertyId, room_type_id: roomTypeId, rate_plan_id: ratePlanId };
}

// Property update (e.g. photo changes) — must resend the full photo list (§1).
export async function updateChannexProperty(propertyId: string, l: ListingForProvision) {
  return channex.put(`/properties/${propertyId}`, propertyPayload(l));
}
