-- =============================================================================
-- 006_restock_reminders_push.sql
--
-- Restock reminders with web push.
--
--   * Each supplier (agency) can have a reminder: days of the week + a time, in
--     the shop's own timezone. Admins and super admins edit it inside the app.
--   * Admins / super admins who turn notifications on for a phone get a push
--     notification at that time ("Parle Agencies: time to check stock and order").
--   * Skipped when the order for that supplier was already sent from the app
--     that day, so nobody is nagged after the job is done.
--   * Sent at most once per supplier per day, up to 3 hours after the set time
--     (so a missed cron run is caught up, but a reminder never arrives at night).
--
-- The push itself is sent by the Edge Function in supabase/functions/send-reminders,
-- which calls claim_due_reminders() every 5 minutes (pg_cron + pg_net, see db/README.md).
--
-- SAFE FOR EXISTING SHOPS: adds three new tables and new functions only. No
-- existing row or function is touched. One transaction. Requires 005.
-- =============================================================================

begin;

set local lock_timeout = '10s';

do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'login_attempts' and column_name = 'ip') then
    raise exception 'Run 005_demo_shop_and_ip_rate_limit.sql first. Nothing was changed.';
  end if;
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'agency_reminders') then
    raise exception 'Migration 006 has already been applied. Nothing was changed.';
  end if;
end $$;

-- ── 1. tables ───────────────────────────────────────────────────────────────

-- One reminder per supplier. days: ISO weekdays, 1 = Monday ... 7 = Sunday.
create table public.agency_reminders (
  agency_id   uuid primary key,
  shop_id     uuid not null references public.shops(id),
  days        smallint[] not null default '{}',
  remind_time time not null default '09:00',
  is_enabled  boolean not null default true,
  updated_by  uuid,
  updated_at  timestamptz not null default now(),
  foreign key (agency_id, shop_id) references public.agencies(id, shop_id) on delete cascade,
  check (days <@ array[1,2,3,4,5,6,7]::smallint[]),
  check (cardinality(days) <= 7)
);
create index agency_reminders_shop_idx on public.agency_reminders(shop_id);

-- One row per phone/browser that agreed to notifications.
create table public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null,
  shop_id    uuid not null references public.shops(id),
  endpoint   text not null unique check (char_length(endpoint) between 20 and 1000 and endpoint like 'https://%'),
  p256dh     text not null check (char_length(p256dh) between 10 and 200),
  auth       text not null check (char_length(auth) between 10 and 100),
  user_agent text check (char_length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  foreign key (user_id, shop_id) references public.users(id, shop_id) on delete cascade
);
create index push_subscriptions_user_idx on public.push_subscriptions(user_id);
create index push_subscriptions_shop_idx on public.push_subscriptions(shop_id);

-- Which reminder was already claimed on which local day (makes sending idempotent).
create table public.reminder_log (
  agency_id  uuid not null references public.agencies(id) on delete cascade,
  local_date date not null,
  claimed_at timestamptz not null default now(),
  primary key (agency_id, local_date)
);

alter table public.agency_reminders  enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.reminder_log       enable row level security;
revoke all on public.agency_reminders   from anon, authenticated;
revoke all on public.push_subscriptions from anon, authenticated;
revoke all on public.reminder_log       from anon, authenticated;

-- ── 2. app functions (token-checked, like every other function) ─────────────

-- Every active supplier of the shop with its reminder (null days = none set yet).
create function public.get_reminders(p_token uuid)
returns table(agency_id uuid, agency_name text, days smallint[], remind_time text, is_enabled boolean)
language plpgsql security definer set search_path = public
as $$
#variable_conflict use_column
declare me record;
begin
  select * into me from _auth(p_token, array['admin','super_admin']);
  return query
  select a.id, a.name,
         coalesce(r.days, '{}'::smallint[]),
         to_char(coalesce(r.remind_time, time '09:00'), 'HH24:MI'),
         coalesce(r.is_enabled, false)
  from agencies a
  left join agency_reminders r on r.agency_id = a.id
  where a.shop_id = me.shop_id and a.is_active
  order by lower(a.name);
end;
$$;

create function public.set_reminder(p_token uuid, p_agency_id uuid, p_days integer[], p_time time, p_enabled boolean)
returns void language plpgsql security definer set search_path = public
as $$
declare me record; v_days smallint[];
begin
  select * into me from _auth(p_token, array['admin','super_admin']);
  if not exists (select 1 from agencies where id = p_agency_id and shop_id = me.shop_id) then
    raise exception 'Agency not found';
  end if;
  if p_time is null then raise exception 'Choose a time for the reminder'; end if;
  if exists (select 1 from unnest(coalesce(p_days, '{}')) d where d is null or d < 1 or d > 7) then
    raise exception 'Days must be between Monday and Sunday';
  end if;
  select coalesce(array_agg(distinct d::smallint order by d::smallint), '{}')
    into v_days from unnest(coalesce(p_days, '{}')) d;
  if p_enabled and cardinality(v_days) = 0 then
    raise exception 'Choose at least one day for the reminder';
  end if;
  insert into agency_reminders (agency_id, shop_id, days, remind_time, is_enabled, updated_by, updated_at)
  values (p_agency_id, me.shop_id, v_days, date_trunc('minute', p_time), p_enabled, me.user_id, now())
  on conflict (agency_id) do update
    set days = excluded.days, remind_time = excluded.remind_time, is_enabled = excluded.is_enabled,
        updated_by = excluded.updated_by, updated_at = excluded.updated_at;
end;
$$;

-- Register (or re-assign) this phone for notifications.
create function public.save_push_subscription(p_token uuid, p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void language plpgsql security definer set search_path = public
as $$
declare me record;
begin
  select * into me from _auth(p_token, array['admin','super_admin']);
  if exists (select 1 from shops where id = me.shop_id and code = 'demo') then
    raise exception 'Notifications are not available in the demo';
  end if;
  -- The sender will POST to this address, so accept only the real browser push
  -- services (Chrome/Android, Firefox, Safari/iPhone, Edge), never an arbitrary URL.
  if p_endpoint is null or p_endpoint !~ '^https://(([a-z0-9-]+\.)+(googleapis\.com|google\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com))/' then
    raise exception 'This browser''s notification service is not supported';
  end if;
  -- the same browser can belong to someone else after a logout/login: the endpoint is unique
  delete from push_subscriptions where endpoint = p_endpoint and user_id <> me.user_id;
  if (select count(*) from push_subscriptions where user_id = me.user_id and endpoint <> p_endpoint) >= 10 then
    raise exception 'Too many devices are registered. Turn notifications off on an old phone first.';
  end if;
  insert into push_subscriptions (user_id, shop_id, endpoint, p256dh, auth, user_agent)
  values (me.user_id, me.shop_id, p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
    set p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent;
end;
$$;

create function public.remove_push_subscription(p_token uuid, p_endpoint text)
returns void language plpgsql security definer set search_path = public
as $$
declare me record;
begin
  select * into me from _auth(p_token, array['admin','super_admin']);
  delete from push_subscriptions where endpoint = p_endpoint and user_id = me.user_id;
end;
$$;

-- ── 3. functions for the sender (Edge Function, service role only) ──────────

-- Atomically claims every reminder that is due right now and returns it with the
-- phones to notify. A reminder is due when, in the shop's timezone:
--   today is one of its days, the time has passed (but by less than 3 hours),
--   it was not claimed yet today, no order was sent to that supplier today,
--   and at least one phone is registered to receive it.
create function public.claim_due_reminders()
returns table(agency_id uuid, agency_name text, shop_id uuid, local_day integer, subscriptions jsonb)
language plpgsql security definer set search_path = public
as $$
#variable_conflict use_column
declare r record; v_local timestamp; v_min integer; v_subs jsonb;
begin
  for r in
    select ar.agency_id, a.name as agency_name, ar.shop_id, ar.days, ar.remind_time, sh.timezone
    from agency_reminders ar
    join agencies a on a.id = ar.agency_id and a.is_active
    join shops sh on sh.id = ar.shop_id and sh.is_active and sh.code <> 'demo'
    where ar.is_enabled and cardinality(ar.days) > 0
  loop
    v_local := now() at time zone coalesce(r.timezone, 'UTC');
    v_min := extract(hour from v_local)::int * 60 + extract(minute from v_local)::int;

    continue when not (extract(isodow from v_local)::smallint = any(r.days));
    continue when v_min < extract(hour from r.remind_time)::int * 60 + extract(minute from r.remind_time)::int;
    continue when v_min >= extract(hour from r.remind_time)::int * 60 + extract(minute from r.remind_time)::int + 180;
    continue when exists (select 1 from reminder_log l where l.agency_id = r.agency_id and l.local_date = v_local::date);
    continue when exists (
      select 1 from whatsapp_orders w
      where w.agency_id = r.agency_id and (w.sent_at at time zone coalesce(r.timezone, 'UTC'))::date = v_local::date);

    select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::jsonb)
      into v_subs
    from push_subscriptions s
    join users u on u.id = s.user_id and u.is_active and u.role in ('admin','super_admin')
    where s.shop_id = r.shop_id;
    -- nobody to notify yet: do not use up the day, a phone added later still gets it
    continue when jsonb_array_length(v_subs) = 0;

    insert into reminder_log (agency_id, local_date) values (r.agency_id, v_local::date)
    on conflict do nothing;
    continue when not found;   -- another run claimed it first

    agency_id := r.agency_id; agency_name := r.agency_name; shop_id := r.shop_id;
    local_day := extract(isodow from v_local)::int; subscriptions := v_subs;
    return next;
  end loop;

  delete from reminder_log where local_date < current_date - 14;
end;
$$;

-- The sender reports phones that the push service says no longer exist (404/410).
create function public.prune_push_subscriptions(p_endpoints text[])
returns integer language plpgsql security definer set search_path = public
as $$
declare n integer;
begin
  delete from push_subscriptions where endpoint = any(p_endpoints);
  get diagnostics n = row_count;
  return n;
end;
$$;

-- The key pair that signs notifications and the password for the 5-minute job live
-- encrypted in Supabase Vault. Nobody has to copy them, and they are never in the code.

-- Public half of the key pair (safe to share). Null until the sender has run once.
create function public.get_push_public_key(p_token uuid)
returns text language plpgsql security definer set search_path = public
as $$
declare v text;
begin
  perform 1 from _auth(p_token, array['admin','super_admin']);
  select decrypted_secret into v from vault.decrypted_secrets where name = 'stock_portal_vapid_public';
  return v;
end;
$$;

create function public.check_reminder_secret(p_secret text)
returns boolean language plpgsql security definer set search_path = public, extensions
as $$
declare v text;
begin
  select decrypted_secret into v from vault.decrypted_secrets where name = 'stock_portal_reminder_job';
  -- compare digests, so the time taken says nothing about the secret
  return v is not null and p_secret is not null and digest(v, 'sha256') = digest(p_secret, 'sha256');
end;
$$;

create function public.get_push_keys()
returns jsonb language plpgsql security definer set search_path = public
as $$
declare v_pub text; v_priv text;
begin
  select decrypted_secret into v_pub  from vault.decrypted_secrets where name = 'stock_portal_vapid_public';
  select decrypted_secret into v_priv from vault.decrypted_secrets where name = 'stock_portal_vapid_private';
  if v_pub is null or v_priv is null then return null; end if;
  return jsonb_build_object('public', v_pub, 'private', v_priv);
end;
$$;

-- Stores the first key pair and returns the one in use; never overwrites it
-- (a new pair would silently disconnect every phone).
create function public.init_push_keys(p_public text, p_private text)
returns jsonb language plpgsql security definer set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtext('stock_portal_vapid'));
  if get_push_keys() is null then
    perform vault.create_secret(p_public,  'stock_portal_vapid_public',  'Restock reminders: public push key');
    perform vault.create_secret(p_private, 'stock_portal_vapid_private', 'Restock reminders: private push key');
  end if;
  return get_push_keys();
end;
$$;

revoke all on function public.claim_due_reminders()              from public, anon, authenticated;
revoke all on function public.prune_push_subscriptions(text[])   from public, anon, authenticated;
revoke all on function public.check_reminder_secret(text)        from public, anon, authenticated;
revoke all on function public.get_push_keys()                    from public, anon, authenticated;
revoke all on function public.init_push_keys(text, text)         from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.claim_due_reminders()            to service_role;
    grant execute on function public.prune_push_subscriptions(text[]) to service_role;
    grant execute on function public.check_reminder_secret(text)      to service_role;
    grant execute on function public.get_push_keys()                  to service_role;
    grant execute on function public.init_push_keys(text, text)       to service_role;
  end if;
end $$;

commit;
