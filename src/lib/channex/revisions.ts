import { channex } from './client';

// Booking revisions feed + acknowledge (§5). This is the ONLY ingestion path —
// never consume GET /bookings. Feed is ordered inserted_at asc.

export interface BookingRevision {
  id: string; // revision id — idempotency key
  unique_id: string; // booking identity across revisions (BDC-… / ABB-…)
  status: 'new' | 'modified' | 'cancelled';
  property_id?: string;
  ota_name?: string;
  currency?: string;
  amount?: string; // amounts arrive as strings
  ota_commission?: string;
  payment_collect?: 'ota' | 'property' | null;
  arrival_date?: string;
  departure_date?: string;
  customer?: {
    name?: string;
    surname?: string;
    mail?: string;
    phone?: string;
    address?: string;
    company?: string;
    zip?: string;
    country?: string;
  } | null;
  rooms?: Array<{
    room_type_id?: string;
    rate_plan_id?: string;
    days?: Record<string, string>; // per-day breakdown
    checkin_date?: string;
    checkout_date?: string;
  }>;
  // NOTE: `guarantee` (masked card data) is deliberately NOT typed or stored — not PCI (§5).
  [k: string]: unknown;
}

// Fetch the revisions feed (ordered inserted_at asc). Returns pending revisions.
export async function fetchRevisionsFeed(): Promise<BookingRevision[]> {
  const res = await channex.get<BookingRevision[]>(
    '/booking_revisions/feed?order[inserted_at]=asc',
  );
  return res.data ?? [];
}

// Ack a revision AFTER the local DB transaction commits (§5). Unacked revisions are
// re-served for 30 min and then trigger warning emails — ack is mandatory.
export async function ackRevision(id: string): Promise<void> {
  await channex.post(`/booking_revisions/${id}/ack`, {});
}
