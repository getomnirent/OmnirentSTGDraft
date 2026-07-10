-- Transactional domain functions. These run as SECURITY DEFINER so the outbox +
-- audit writes happen in the SAME transaction as the domain change (§4.1, §8.3).

-- Derive-and-enqueue an availability push for a date range (§4.3).
-- availability(date) = 0 if an active reservation/block covers it, else 1. We enqueue
-- the affected range; the worker recomputes exact per-date values at drain time from
-- the current DB state, so enqueuing the range is sufficient and idempotent.
create or replace function enqueue_availability(p_listing uuid, p_from date, p_to date)
returns void language plpgsql security definer set search_path = public as $$
declare v_prop uuid;
begin
  select channex_property_id into v_prop from listings where id = p_listing;
  insert into ari_outbox (listing_id, channex_property_id, kind, date_from, date_to, payload)
  values (p_listing, v_prop, 'availability', p_from, p_to,
          jsonb_build_object('reason', 'availability_derivation'));
end;
$$;

-- Manual reservation creation with inventory lock (§3.2, §9.2).
-- Locks the listing row, relies on the exclusion constraint for overlap safety,
-- writes the reservation + availability outbox + audit atomically.
create or replace function create_manual_reservation(
  p_org uuid,
  p_listing uuid,
  p_source reservation_source,
  p_checkin date,
  p_checkout date,
  p_guest_name text,
  p_guest_email text,
  p_guest_phone text,
  p_currency text,
  p_amount_minor int,
  p_fx_rate numeric,
  p_fx_at timestamptz,
  p_notes text,
  p_actor uuid
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  -- Serialize concurrent bookings on this listing.
  perform 1 from listings where id = p_listing and org_id = p_org for update;
  if not found then
    raise exception 'listing % not found for org %', p_listing, p_org;
  end if;

  -- The exclusion constraint reservations_no_overlap raises on double-book.
  insert into reservations (
    org_id, listing_id, source, status, checkin, checkout,
    guest_name, guest_email, guest_phone,
    currency, amount_minor, fx_rate_to_egp, fx_captured_at, notes
  ) values (
    p_org, p_listing, p_source, 'confirmed', p_checkin, p_checkout,
    p_guest_name, p_guest_email, p_guest_phone,
    p_currency, p_amount_minor, p_fx_rate, p_fx_at, p_notes
  ) returning id into v_id;

  insert into reservation_status_history (reservation_id, to_status, changed_by)
  values (v_id, 'confirmed', p_actor);

  perform enqueue_availability(p_listing, p_checkin, p_checkout);

  insert into audit_log (org_id, actor_id, actor_kind, entity, entity_id, action, diff)
  values (p_org, p_actor, 'user', 'reservation', v_id::text, 'create',
          jsonb_build_object('source', p_source, 'checkin', p_checkin, 'checkout', p_checkout));

  return v_id;
end;
$$;

-- Cancel a reservation locally and reopen its dates (§9.4 / §4.3).
-- Never writes back to the OTA. For synced cancellations this is called by the
-- revisions ingester; for manual, from the reservations UI.
create or replace function cancel_reservation(p_res uuid, p_actor uuid, p_actor_kind text)
returns void language plpgsql security definer set search_path = public as $$
declare
  r reservations%rowtype;
begin
  select * into r from reservations where id = p_res for update;
  if not found then raise exception 'reservation % not found', p_res; end if;
  if r.status = 'cancelled' then return; end if; -- idempotent

  update reservations set status = 'cancelled' where id = p_res;
  insert into reservation_status_history (reservation_id, from_status, to_status, changed_by)
  values (p_res, r.status, 'cancelled', p_actor);

  -- Reopen the dates — autoupdate-on-cancellation is off in Channex (§1/§4.3).
  perform enqueue_availability(r.listing_id, r.checkin, r.checkout);

  insert into audit_log (org_id, actor_id, actor_kind, entity, entity_id, action)
  values (r.org_id, p_actor, p_actor_kind, 'reservation', p_res::text, 'cancel');
end;
$$;
