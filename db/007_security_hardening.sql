-- =============================================================================
-- 007_security_hardening.sql
--
-- 1. New passwords need 8 characters (was 6). Existing passwords keep working.
-- 2. Fixed search_path on the seven small helpers that did not have one.
--
-- Changes functions only: no table and no row is touched. One transaction.
-- Requires 005. Safe to run twice.
-- =============================================================================

begin;

set local lock_timeout = '10s';

do $$
declare f regprocedure; d text; n text;
begin
  foreach f in array array[
    'public.create_user(uuid,text,text,text,text)',
    'public.reset_password(uuid,uuid,text)',
    'public.platform_create_shop(uuid,text,text,text,text,text,text,text)',
    'public.platform_create_shop_user(uuid,uuid,text,text,text,text)',
    'public.platform_reset_user_password(uuid,uuid,text)']::regprocedure[]
  loop
    d := pg_get_functiondef(f);
    continue when position('at least 8 characters' in d) > 0;
    n := replace(replace(d, '< 6 then', '< 8 then'), 'at least 6 characters', 'at least 8 characters');
    if position('< 8 then' in n) = 0 or position('at least 8 characters' in n) = 0 then
      raise exception 'Unexpected definition of %. Nothing was changed.', f;
    end if;
    execute n;   -- create or replace: keeps owner and permissions
  end loop;

  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proconfig is null
      and p.proname in ('_client_ip','_demo_guard_limit','_demo_guard_users','_demo_guard_whatsapp',
                        '_demo_resetting','_hash_is_weak','_is_demo_shop')
  loop
    execute format('alter function %s set search_path = public', f);
  end loop;
end $$;

commit;
