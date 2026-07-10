-- Omnirent MVP — initial schema
-- Engineering rules (MVP.md §3): soft deletes + audit log from the first migration,
-- RLS everywhere (org-scoped), UTC timestamps + Africa/Cairo business date,
-- explicit listing sync state, forward-compatible fields (§11) created but never read.
--
-- Currency is per-listing (never hardcoded): EGP default, GBP required for Channex staging.

create extension if not exists "pgcrypto";
create extension if not exists "btree_gist"; -- exclusion constraints on date ranges

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type user_role as enum ('owner', 'team_member');
create type lead_status as enum ('new', 'activated', 'rejected');
create type listing_state as enum (
  'draft', 'ready', 'connecting', 'connected', 'sync_error', 'disconnected'
);
create type channel_kind as enum ('booking_com', 'airbnb');
create type reservation_source as enum ('booking_com', 'airbnb', 'manual', 'broker', 'repeat_guest');
create type reservation_status as enum ('confirmed', 'cancelled', 'no_show', 'conflict');
create type ari_kind as enum ('rate', 'availability', 'block');
create type ari_status as enum ('pending', 'sending', 'sent', 'failed');

-- ---------------------------------------------------------------------------
-- Organizations
-- ---------------------------------------------------------------------------
create table organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  reply_to_email text,                       -- §13: reply-to = the PM's own email
  -- §11 forward-compatible fields (create, never read in MVP):
  subscription_status text,                  -- nullable
  integration_override boolean not null default false,
  type text not null default 'property_manager', -- V2: 'broker'
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- Profiles map 1:1 to auth.users. Admin (founder) role lives here too but bypasses
-- RLS via the service role — never via weakened policies (§3.6).
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  org_id uuid references organizations(id) on delete set null,
  role user_role not null default 'owner',
  is_admin boolean not null default false,   -- founder / Admin Console access
  full_name text,
  phone text,
  locale text not null default 'en',         -- §12 language persisted per user
  onboarding_dismissed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on profiles (org_id);

-- ---------------------------------------------------------------------------
-- Leads (Module 1 — ops-gated onboarding)
-- ---------------------------------------------------------------------------
create table leads (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  phone text,
  company_name text,
  approx_unit_count int,
  status lead_status not null default 'new',
  reject_reason text,                        -- soft-delete-with-reason on reject
  activated_org_id uuid references organizations(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
-- Dedupe surface: duplicate lead email flagged in admin (partial unique on live rows).
create unique index leads_email_live_uniq on leads (lower(email)) where deleted_at is null;

-- ---------------------------------------------------------------------------
-- Listings (Module 2) — flat entity: 1 Listing = 1 Channex Property/Room/Rate, inventory 1
-- ---------------------------------------------------------------------------
create table listings (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,

  -- Content (§6.1, reconciled with channex-integration.md §2)
  internal_title text not null,
  guest_title text,
  description text,
  house_rules text,

  -- Address (required-for-ready; Channex demands zip/contact at connection — §2)
  street text,
  city text,
  country text,                              -- ISO-2
  zip_code text,
  latitude double precision,
  longitude double precision,
  contact_email text,
  contact_phone text,

  currency text not null default 'EGP',      -- per-listing; GBP for staging. NEVER hardcode.
  property_type text not null default 'apartment', -- Channex bills hotel differently; always apartment (§1)

  max_adults int not null default 2,
  max_children int not null default 0,
  beds_summary text,

  default_rate_minor int,                    -- integer minor units; required for `ready` (§6.1/§4)
  checkin_time time,
  checkout_time time,

  has_existing_bookings boolean not null default false, -- drives connection-time backfill (§6.2/§7.3)

  state listing_state not null default 'draft',
  last_sync_at timestamptz,
  last_sync_error text,                      -- raw Channex error stored + shown

  -- Channex UUIDs (§2) — nullable until first connection
  channex_property_id uuid,
  channex_room_type_id uuid,
  channex_rate_plan_id uuid,

  -- §11 forward-compatible
  visibility text not null default 'private', -- V2: 'broker_network'

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on listings (org_id);
create index on listings (state);
create index on listings (channex_property_id);

create table listing_photos (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references listings(id) on delete cascade,
  storage_path text not null,                -- Supabase storage
  position int not null default 0,           -- 0 = cover (§2: photos are full-replace on push)
  created_at timestamptz not null default now()
);
create index on listing_photos (listing_id, position);

create table listing_channels (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references listings(id) on delete cascade,
  channel channel_kind not null,
  channex_channel_id uuid,
  active boolean not null default false,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (listing_id, channel)
);

-- ---------------------------------------------------------------------------
-- Rates & availability (Module 4)
-- ---------------------------------------------------------------------------
-- Date overrides stored as ranges (§8.2), flattened per-date on push.
create table rate_overrides (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references listings(id) on delete cascade,
  date_from date not null,
  date_to date not null,                     -- inclusive
  rate_minor int not null check (rate_minor > 0), -- §4: rate must be > 0
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (date_to >= date_from)
);
create index on rate_overrides (listing_id, date_from, date_to);

-- Blocks close a date range (reason free text, no price §8.2).
create table blocks (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references listings(id) on delete cascade,
  date_from date not null,
  date_to date not null,                     -- inclusive
  reason text,
  conflicted boolean not null default false, -- §8.4: reservation wins; block flagged, never reservation
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (date_to >= date_from)
);
create index on blocks (listing_id, date_from, date_to);

-- ---------------------------------------------------------------------------
-- Reservations (Module 5)
-- ---------------------------------------------------------------------------
create table reservations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  listing_id uuid not null references listings(id) on delete cascade,

  -- Channex identity: unique_id identifies the booking across revisions (§5).
  channex_unique_id text,                    -- e.g. BDC-… / ABB-…
  source reservation_source not null,
  status reservation_status not null default 'confirmed',

  checkin date not null,
  checkout date not null,                    -- exclusive (nights = checkout - checkin)

  guest_name text,
  guest_email text,
  guest_phone text,

  -- B2B invoice-prep capture only, no logic (§9.2)
  b2b_tax_id text,
  b2b_address text,
  b2b_company_name text,

  -- Price + FX captured at booking time (§9.3). Store, don't display converted amounts.
  currency text not null,
  amount_minor int,
  fx_rate_to_egp numeric(18,8),              -- CBE daily rate; fallback exchangerate.host
  fx_captured_at timestamptz,

  payment_collect text,                      -- ota / property / null (§5)
  ota_commission numeric(18,4),              -- stored, unused now (§5)

  -- §11 forward-compatible
  commission jsonb,

  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,

  check (checkout > checkin)
);
create index on reservations (org_id);
create index on reservations (listing_id);
create unique index reservations_unique_id_uniq on reservations (channex_unique_id)
  where channex_unique_id is not null;

-- Inventory locking (§3.2 / §8.4): two ACTIVE reservations must never overlap on the
-- same listing. daterange [checkin, checkout) with && overlap; only enforced on
-- confirmed/conflict/no_show live rows (cancelled frees the dates).
alter table reservations add constraint reservations_no_overlap
  exclude using gist (
    listing_id with =,
    daterange(checkin, checkout, '[)') with &&
  ) where (deleted_at is null and status <> 'cancelled');

create table reservation_status_history (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null references reservations(id) on delete cascade,
  from_status reservation_status,
  to_status reservation_status not null,
  changed_by uuid references auth.users(id),
  reason text,
  created_at timestamptz not null default now()
);
create index on reservation_status_history (reservation_id);

-- ---------------------------------------------------------------------------
-- ARI outbox (§4.1 — REQUIRED ARCHITECTURE, the one and only path to Channex)
-- ---------------------------------------------------------------------------
create table ari_outbox (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references listings(id) on delete cascade,
  channex_property_id uuid,                  -- batching key (per-property)
  kind ari_kind not null,
  date_from date not null,
  date_to date not null,
  payload jsonb not null,
  status ari_status not null default 'pending',
  attempts int not null default 0,
  channex_task_id text,                      -- returned task id, proves batching (§7 DoD #9/#12)
  last_error text,
  next_attempt_at timestamptz not null default now(), -- backoff scheduling
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index ari_outbox_drain_idx on ari_outbox (channex_property_id, status, next_attempt_at)
  where status in ('pending', 'failed');

-- ---------------------------------------------------------------------------
-- Booking revisions ledger (§5 — feed + acknowledge; dedupe by revision id)
-- ---------------------------------------------------------------------------
create table booking_revisions (
  id text primary key,                       -- revision id = idempotency key (never reused)
  unique_id text not null,                   -- booking identity across revisions
  status text not null,                      -- new / modified / cancelled
  raw jsonb not null,
  processed_at timestamptz,                  -- set after local commit, before ack
  acked_at timestamptz,                      -- POST /booking_revisions/:id/ack succeeded
  created_at timestamptz not null default now()
);
create index on booking_revisions (unique_id);
create index booking_revisions_unacked_idx on booking_revisions (acked_at) where acked_at is null;

-- ---------------------------------------------------------------------------
-- Audit log (§3.5 — on every write, from the first migration)
-- ---------------------------------------------------------------------------
create table audit_log (
  id bigint generated always as identity primary key,
  org_id uuid,                               -- nullable for admin/global events
  actor_id uuid references auth.users(id),
  actor_kind text not null default 'user',   -- user | admin | system | webhook | worker
  entity text not null,                      -- table / domain name
  entity_id text,
  action text not null,                      -- create | update | archive | state_change | push | ack …
  diff jsonb,
  created_at timestamptz not null default now()
);
create index on audit_log (org_id, created_at desc);
create index on audit_log (entity, entity_id);

-- ---------------------------------------------------------------------------
-- updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function set_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

do $$
declare t text;
begin
  foreach t in array array[
    'organizations','profiles','leads','listings','listing_channels',
    'reservations'
  ] loop
    execute format(
      'create trigger %I_set_updated_at before update on %I
       for each row execute function set_updated_at()', t, t);
  end loop;
end $$;
