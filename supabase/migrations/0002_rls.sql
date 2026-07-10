-- Row-level security — org-scoped access on every table (MVP.md §3.6).
-- Regular users are constrained to their own org. The founder/admin path uses the
-- service role (Admin Console + workers + webhooks), which bypasses RLS entirely —
-- so we never weaken these policies to accommodate admins.

-- Helper: the org_id of the currently authenticated user.
create or replace function auth_org_id() returns uuid
language sql stable security definer set search_path = public as $$
  select org_id from profiles where id = auth.uid() and deleted_at is null;
$$;

-- ---------------------------------------------------------------------------
alter table organizations enable row level security;
alter table profiles enable row level security;
alter table leads enable row level security;
alter table listings enable row level security;
alter table listing_photos enable row level security;
alter table listing_channels enable row level security;
alter table rate_overrides enable row level security;
alter table blocks enable row level security;
alter table reservations enable row level security;
alter table reservation_status_history enable row level security;
alter table ari_outbox enable row level security;
alter table booking_revisions enable row level security;
alter table audit_log enable row level security;

-- Organizations: members can read/update their own org.
create policy org_read on organizations
  for select using (id = auth_org_id() and deleted_at is null);
create policy org_update on organizations
  for update using (id = auth_org_id());

-- Profiles: users see profiles within their org; can update their own row.
create policy profile_read on profiles
  for select using (org_id = auth_org_id() and deleted_at is null);
create policy profile_self_update on profiles
  for update using (id = auth.uid());

-- Leads: no tenant access. Admin-only via service role (Module 6). No policies = deny all
-- for authenticated users (RLS on, zero permissive policies).

-- Listings + children: org-scoped full access on live rows.
create policy listing_all on listings
  for all using (org_id = auth_org_id()) with check (org_id = auth_org_id());

create policy listing_photo_all on listing_photos
  for all using (
    exists (select 1 from listings l where l.id = listing_id and l.org_id = auth_org_id())
  ) with check (
    exists (select 1 from listings l where l.id = listing_id and l.org_id = auth_org_id())
  );

create policy listing_channel_all on listing_channels
  for all using (
    exists (select 1 from listings l where l.id = listing_id and l.org_id = auth_org_id())
  ) with check (
    exists (select 1 from listings l where l.id = listing_id and l.org_id = auth_org_id())
  );

create policy rate_override_all on rate_overrides
  for all using (
    exists (select 1 from listings l where l.id = listing_id and l.org_id = auth_org_id())
  ) with check (
    exists (select 1 from listings l where l.id = listing_id and l.org_id = auth_org_id())
  );

create policy block_all on blocks
  for all using (
    exists (select 1 from listings l where l.id = listing_id and l.org_id = auth_org_id())
  ) with check (
    exists (select 1 from listings l where l.id = listing_id and l.org_id = auth_org_id())
  );

-- Reservations: org-scoped.
create policy reservation_all on reservations
  for all using (org_id = auth_org_id()) with check (org_id = auth_org_id());

create policy reservation_history_read on reservation_status_history
  for select using (
    exists (select 1 from reservations r where r.id = reservation_id and r.org_id = auth_org_id())
  );

-- Outbox / revisions: system tables. Workers use the service role. Read-only for the org
-- (so the calendar can surface sync state) scoped through the listing.
create policy ari_outbox_read on ari_outbox
  for select using (
    exists (select 1 from listings l where l.id = listing_id and l.org_id = auth_org_id())
  );

-- booking_revisions: no tenant policies (service role only).

-- Audit log: org members read their org's entries and may append rows scoped to their
-- own org (API-layer events). SECURITY DEFINER domain functions bypass this and write
-- freely (including null-org admin/system events).
create policy audit_read on audit_log
  for select using (org_id = auth_org_id());
create policy audit_insert on audit_log
  for insert with check (org_id = auth_org_id());
