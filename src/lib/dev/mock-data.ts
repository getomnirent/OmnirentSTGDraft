// Dev-only seed data (DEV_MOCK=1). Lets you click through the app with no Supabase/email.
// Dates are generated relative to "today" so reservations always fall inside the calendar's
// forward window. NEVER used in production (see isMockMode).

const today = new Date();
function iso(offsetDays: number): string {
  const d = new Date(today);
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

const ORG = { id: 'dev-org', name: 'Cairo Stays (demo)' };

export const seed = {
  profiles: [
    { id: 'dev-user', org_id: ORG.id, role: 'owner', is_admin: true, full_name: 'Demo Owner', locale: 'en', onboarding_dismissed: false, deleted_at: null },
  ],

  organizations: [ORG],

  listings: [
    {
      id: 'listing-1', org_id: ORG.id, internal_title: 'Nile View 2BR — Zamalek', guest_title: 'Nile View 2BR',
      currency: 'GBP', default_rate_minor: 20000, state: 'connected', last_sync_at: iso(0), last_sync_error: null,
      deleted_at: null, organizations: { name: ORG.name },
    },
    {
      id: 'listing-2', org_id: ORG.id, internal_title: 'Studio — Maadi', guest_title: 'Cozy Maadi Studio',
      currency: 'GBP', default_rate_minor: 9000, state: 'sync_error', last_sync_at: iso(-1),
      last_sync_error: 'ARI warnings: rate rejected for 2 dates (rate must be > 0)',
      deleted_at: null, organizations: { name: ORG.name },
    },
    {
      id: 'listing-3', org_id: ORG.id, internal_title: 'Sea View — North Coast', guest_title: null,
      currency: 'EGP', default_rate_minor: null, state: 'draft', last_sync_at: null, last_sync_error: null,
      deleted_at: null, organizations: { name: ORG.name },
    },
    {
      id: 'listing-4', org_id: ORG.id, internal_title: 'Penthouse — New Cairo', guest_title: 'New Cairo Penthouse',
      currency: 'GBP', default_rate_minor: 35000, state: 'ready', last_sync_at: null, last_sync_error: null,
      deleted_at: null, organizations: { name: ORG.name },
    },
  ],

  reservations: [
    {
      id: 'res-1', org_id: ORG.id, listing_id: 'listing-1', source: 'booking_com', status: 'confirmed',
      checkin: iso(3), checkout: iso(7), guest_name: 'Sarah Mitchell', guest_email: 'sarah@example.com',
      guest_phone: '+44 7700 900123', currency: 'GBP', amount_minor: 80000, deleted_at: null,
      listings: { internal_title: 'Nile View 2BR — Zamalek' },
    },
    {
      id: 'res-2', org_id: ORG.id, listing_id: 'listing-1', source: 'airbnb', status: 'confirmed',
      checkin: iso(12), checkout: iso(16), guest_name: 'A. Guest', guest_email: null,
      guest_phone: null, currency: 'GBP', amount_minor: 84000, deleted_at: null,
      listings: { internal_title: 'Nile View 2BR — Zamalek' },
    },
    {
      id: 'res-3', org_id: ORG.id, listing_id: 'listing-2', source: 'manual', status: 'confirmed',
      checkin: iso(5), checkout: iso(9), guest_name: 'Omar Farouk', guest_email: 'omar@example.com',
      guest_phone: '+20 100 123 4567', currency: 'GBP', amount_minor: 36000, deleted_at: null,
      listings: { internal_title: 'Studio — Maadi' },
    },
    {
      id: 'res-4', org_id: ORG.id, listing_id: 'listing-1', source: 'booking_com', status: 'conflict',
      checkin: iso(28), checkout: iso(31), guest_name: 'Conflicted Booking', guest_email: null,
      guest_phone: null, currency: 'GBP', amount_minor: 60000, deleted_at: null,
      listings: { internal_title: 'Nile View 2BR — Zamalek' },
    },
  ],

  blocks: [
    { id: 'block-1', listing_id: 'listing-2', date_from: iso(20), date_to: iso(23), reason: 'Owner stay', conflicted: false, deleted_at: null },
    { id: 'block-2', listing_id: 'listing-1', date_from: iso(28), date_to: iso(31), reason: 'Maintenance', conflicted: true, deleted_at: null },
  ],

  leads: [
    { id: 'lead-1', name: 'Layla Hassan', email: 'layla@newpartner.com', phone: '+20 122 000 1111', company_name: 'Red Sea Rentals', approx_unit_count: 12, status: 'new', reject_reason: null, deleted_at: null, created_at: iso(-2) },
    { id: 'lead-2', name: 'Karim Nabil', email: 'karim@bluenile.com', phone: '+20 111 222 3333', company_name: 'Blue Nile Homes', approx_unit_count: 8, status: 'activated', reject_reason: null, deleted_at: null, created_at: iso(-5) },
  ],

  ari_outbox: [] as Record<string, unknown>[],
  audit_log: [] as Record<string, unknown>[],
} satisfies Record<string, Record<string, unknown>[]>;

export type SeedTable = keyof typeof seed;
