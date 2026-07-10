-- Calendar operations (§8.3). Every rate/block/clear writes the domain change AND an
-- ari_outbox row in the SAME transaction. The UI never calls Channex directly and never
-- loops per-date — the worker batches (§4.1).

-- enqueue_rate: enqueue a restrictions push for a range.
create or replace function enqueue_rate(p_listing uuid, p_from date, p_to date)
returns void language plpgsql security definer set search_path = public as $$
declare v_prop uuid;
begin
  select channex_property_id into v_prop from listings where id = p_listing;
  insert into ari_outbox (listing_id, channex_property_id, kind, date_from, date_to, payload)
  values (p_listing, v_prop, 'rate', p_from, p_to, jsonb_build_object('reason', 'rate_change'));
end;
$$;

-- Set a price override for a date range (§8.2).
create or replace function apply_rate_override(
  p_listing uuid, p_from date, p_to date, p_rate_minor int, p_actor uuid
) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_rate_minor <= 0 then raise exception 'rate must be > 0'; end if;
  insert into rate_overrides (listing_id, date_from, date_to, rate_minor)
  values (p_listing, p_from, p_to, p_rate_minor);
  perform enqueue_rate(p_listing, p_from, p_to);
  insert into audit_log (org_id, actor_id, actor_kind, entity, entity_id, action, diff)
  select org_id, p_actor, 'user', 'rate_override', p_listing::text, 'create',
         jsonb_build_object('from', p_from, 'to', p_to, 'rate_minor', p_rate_minor)
  from listings where id = p_listing;
end;
$$;

-- Close a date range (§8.2). Availability push closes the dates.
create or replace function apply_block(
  p_listing uuid, p_from date, p_to date, p_reason text, p_actor uuid
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  insert into blocks (listing_id, date_from, date_to, reason)
  values (p_listing, p_from, p_to, p_reason) returning id into v_id;
  perform enqueue_availability(p_listing, p_from, p_to);
  insert into audit_log (org_id, actor_id, actor_kind, entity, entity_id, action, diff)
  select org_id, p_actor, 'user', 'block', v_id::text, 'create',
         jsonb_build_object('from', p_from, 'to', p_to)
  from listings where id = p_listing;
  return v_id;
end;
$$;

-- Clear a range: soft-delete overrides + blocks intersecting it, then re-push rate
-- (revert to default) and availability (reopen where nothing else covers).
create or replace function clear_range(
  p_listing uuid, p_from date, p_to date, p_actor uuid
) returns void language plpgsql security definer set search_path = public as $$
begin
  update rate_overrides set deleted_at = now()
  where listing_id = p_listing and deleted_at is null
    and daterange(date_from, date_to, '[]') && daterange(p_from, p_to, '[]');
  update blocks set deleted_at = now()
  where listing_id = p_listing and deleted_at is null
    and daterange(date_from, date_to, '[]') && daterange(p_from, p_to, '[]');
  perform enqueue_rate(p_listing, p_from, p_to);
  perform enqueue_availability(p_listing, p_from, p_to);
  insert into audit_log (org_id, actor_id, actor_kind, entity, entity_id, action, diff)
  select org_id, p_actor, 'user', 'calendar', p_listing::text, 'clear_range',
         jsonb_build_object('from', p_from, 'to', p_to)
  from listings where id = p_listing;
end;
$$;
