-- Synced reservation ingestion (§5). Atomic upsert-by-unique_id + status history +
-- availability derivation + block-conflict flagging + audit, in one transaction.
-- Called by the revisions ingester (service role) after mapping a revision to a listing.

create or replace function upsert_synced_reservation(
  p_unique_id text,
  p_property_id uuid,
  p_source reservation_source,
  p_new_status text,          -- new / modified / cancelled
  p_checkin date,
  p_checkout date,
  p_guest_name text,
  p_guest_email text,
  p_guest_phone text,
  p_currency text,
  p_amount_minor int,
  p_fx_rate numeric,
  p_fx_at timestamptz,
  p_payment_collect text,
  p_ota_commission numeric
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_listing uuid;
  v_org uuid;
  v_id uuid;
  v_prev reservation_status;
begin
  select id, org_id into v_listing, v_org
  from listings where channex_property_id = p_property_id and deleted_at is null;
  if v_listing is null then
    raise exception 'no listing mapped to channex property %', p_property_id;
  end if;

  perform 1 from listings where id = v_listing for update;

  select id, status into v_id, v_prev
  from reservations where channex_unique_id = p_unique_id;

  if p_new_status = 'cancelled' then
    if v_id is null then
      return null; -- nothing local to cancel; availability already open
    end if;
    if v_prev = 'cancelled' then return v_id; end if; -- idempotent
    update reservations set status = 'cancelled' where id = v_id;
    insert into reservation_status_history (reservation_id, from_status, to_status)
    values (v_id, v_prev, 'cancelled');
    -- Reopen dates — Channex does not auto-reopen on cancellation (§1/§4.3).
    perform enqueue_availability(v_listing, p_checkin, p_checkout);
    insert into audit_log (org_id, actor_kind, entity, entity_id, action)
    values (v_org, 'webhook', 'reservation', v_id::text, 'sync_cancel');
    return v_id;
  end if;

  -- new / modified → confirmed. Upsert by unique_id.
  if v_id is null then
    insert into reservations (
      org_id, listing_id, channex_unique_id, source, status,
      checkin, checkout, guest_name, guest_email, guest_phone,
      currency, amount_minor, fx_rate_to_egp, fx_captured_at,
      payment_collect, ota_commission
    ) values (
      v_org, v_listing, p_unique_id, p_source, 'confirmed',
      p_checkin, p_checkout, p_guest_name, p_guest_email, p_guest_phone,
      p_currency, p_amount_minor, p_fx_rate, p_fx_at,
      p_payment_collect, p_ota_commission
    ) returning id into v_id;
    insert into reservation_status_history (reservation_id, to_status) values (v_id, 'confirmed');
    insert into audit_log (org_id, actor_kind, entity, entity_id, action)
    values (v_org, 'webhook', 'reservation', v_id::text, 'sync_new');
  else
    update reservations set
      checkin = p_checkin, checkout = p_checkout,
      guest_name = coalesce(p_guest_name, guest_name),
      guest_email = coalesce(p_guest_email, guest_email),
      guest_phone = coalesce(p_guest_phone, guest_phone),
      amount_minor = coalesce(p_amount_minor, amount_minor),
      payment_collect = coalesce(p_payment_collect, payment_collect),
      ota_commission = coalesce(p_ota_commission, ota_commission),
      status = case when status = 'cancelled' then 'confirmed' else status end
    where id = v_id;
    insert into audit_log (org_id, actor_kind, entity, entity_id, action)
    values (v_org, 'webhook', 'reservation', v_id::text, 'sync_modify');
  end if;

  -- §8.4: the reservation always wins. Flag (never cancel) any manual block it overlaps.
  update blocks set conflicted = true
  where listing_id = v_listing and deleted_at is null
    and daterange(date_from, date_to, '[]') && daterange(p_checkin, p_checkout, '[)');

  -- Close the reserved dates on the other channel.
  perform enqueue_availability(v_listing, p_checkin, p_checkout);

  return v_id;
end;
$$;
