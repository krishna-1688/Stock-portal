# Database — multi-tenant go-live runbook

All business logic lives in Supabase SQL functions. This folder holds every
change to them, in order.

| File | What it is | Run on production? |
| --- | --- | --- |
| `reference_production_schema.sql` | Exact copy of production **before** multi-tenancy (tables + all 32 original functions). | **No.** Reference and testing only. |
| `000_backup_before_migration.sql` | Copies every table into schema `backup_pre_multitenant`. | Yes, step 2 |
| `001_multi_tenant.sql` | The migration: shops, `shop_id`, platform owner, shop-scoped functions, security fixes. | Yes, step 3 |
| `002_create_platform_owner.sql` | Creates **your** platform-owner login. | Yes, step 4 (edit first) |
| `003_whatsapp_orders_and_hardening.sql` | WhatsApp order history, login lockout, bcrypt cost 10, size limits. | Yes, after the new frontend is live |
| `005_demo_shop_and_ip_rate_limit.sql` | Public demo shop "Demo Mart" + per-IP login rate limit. | Yes, after 003 |
| `006_restock_reminders_push.sql` | Per-supplier restock reminders (days + time) and push-notification phones. | Yes, after 005, then follow the 006 steps |
| `007_security_hardening.sql` | New passwords need 8+ characters; fixed `search_path` on helper functions. | Yes, after 006 |
| `008_morning_quote.sql` | Good-morning notification with a daily motivating quote, per person, off by default. | Yes, after 006, then redeploy `send-reminders` |
| `004_remove_legacy_login.sql` | Removes the old unprotected `login()` / `platform_login()`. | Yes, about 1 week after 003 |
| `rollback_001.sql` | Emergency undo of 001. Refuses to run once a second shop exists. | Only if something goes wrong |
| `rollback_003.sql` | Emergency undo of 003 (deletes WhatsApp order history). | Only if something goes wrong |
| `tests/` | Runs all of the above on a local Postgres (PGlite): `npm run test:db` | — |

## How the existing client is protected

- Every existing row is attached to **Shop #1** (`00000000-0000-0000-0000-000000000001`,
  "Sampath Super Market"). No row is deleted or rewritten. The test suite checks
  every row byte for byte before and after.
- Every function keeps its exact name and parameters. The **currently deployed
  frontend keeps working** after the migration, and logged-in users stay logged in.
- Usernames stay globally unique, so nobody's login changes and no shop code is needed.
- The whole migration is one transaction: it either fully applies or changes nothing.
  It refuses to run twice.

### Behaviour changes the client WILL notice (all fixes)

| Before | After |
| --- | --- |
| Deactivated users could still log in. | They can't. Reactivate them in Manage Users if needed. |
| "Today" switched at 5:30 AM IST (server ran on UTC). | "Today" switches at midnight in the shop's timezone (Asia/Kolkata). |
| Updating a count the same day showed the *first* entry's numbers when re-opened. | It shows the latest entry. |
| Super Admin dashboard counted deactivated admins/staff. | It counts active users only. |
| Admin dashboard always showed 0 submitted today and "—" for products/submissions. | It shows real numbers. |
| Admin agency page always showed "In stock —". | It shows the latest stock (last 4 days). |
| Staff submission history/detail could be read **without logging in**. | Login required, own shop only. |

## Go-live steps

Do this when the shop is closed (e.g. late night). The SQL takes seconds.

1. **Run tests locally** (optional, already passing): `npm run test:db`
2. **Backup.** Supabase → SQL Editor → paste `000_backup_before_migration.sql` → Run.
   The result table must show `live` = `backup` for all 6 tables.
3. **Migrate.** Paste `001_multi_tenant.sql` → Run. Expect "Success. No rows returned".
   If it errors, nothing changed. Send me the error message.
4. **Create your platform login.** Open `002_create_platform_owner.sql`, replace
   name / username / password, paste → Run. Don't save the real password in the file.
5. **Check the old app still works.** Open the live app as the client would
   (staff, admin and super admin). Everything should look as before.
6. **Deploy the new frontend** (this repo, `main`).
7. **Check the new app:**
   - Client: log in as each role and check the shop name in the header,
     agency list, stock entry and the WhatsApp order message.
   - You: open `/platform/login`, sign in, and check that "Sampath Super Market"
     is listed with correct counts.
   - Create a test shop, log in as its super admin, and confirm you see **none**
     of Sampath's data. Then suspend the test shop.

## Status

| Step | Done |
| --- | --- |
| 000 backup | ✅ 2026-10-08 (counts matched: 5 users, 22 agencies, 1189 products, 13 submissions, 125 items) |
| 001 migration | ✅ 2026-10-08 (all counts matched after) |
| 002 platform owner | ✅ `krishna_kk` |
| Frontend `multi-tenant` branch | Preview verified; merge to `main` to go live |
| 003 | ✅ applied |
| 005 | Pending |
| 004 | Pending: about one week after 003 |

## 003 / 004 steps

1. Merge the `multi-tenant` branch so the new frontend is live. It works with or
   without 003; logins fall back to the old function until 003 exists.
2. Run `003_whatsapp_orders_and_hardening.sql` in the SQL Editor. Expect "Success".
3. Log in once as each role. Send one WhatsApp order from an agency page and check
   it appears under Super Admin → WhatsApp Orders.
4. About a week later, run `004_remove_legacy_login.sql`.

## 005 steps (demo shop + IP rate limit)

1. Run `005_demo_shop_and_ip_rate_limit.sql` in the SQL Editor. Expect "Success".
   It refuses to run if a real user already has a `demo_*` username.
2. Open `/demo` on the live site and enter as each role.
3. **Nightly reset.** Supabase → **Database → Extensions** → enable **pg_cron**, then run once:
   ```sql
   select cron.schedule('reset-demo-shop', '30 20 * * *', 'select public.reset_demo_shop()');
   ```
   (20:30 UTC = 2:00 AM IST.) To reset by hand at any time: `select public.reset_demo_shop();`
4. To take the demo offline: suspend "Demo Mart" from `/platform`.

## 006 steps (restock reminders with push notifications)

Admins and super admins pick, per supplier, the days and time they place orders
(**Restock Reminders** on the dashboard). Their phones get a notification then.
It is skipped when that supplier's order was already sent the same day.

1. Run `006_restock_reminders_push.sql` in the SQL Editor. Expect "Success".
   Nothing existing is changed: it only adds tables and functions.
2. Deploy the sender: `supabase functions deploy send-reminders --no-verify-jwt`
   (it checks its own job password instead of a user login).
3. Supabase → **Database → Extensions** → enable **pg_cron** and **pg_net**, then run once
   (fill in the project ref). The job password is generated into Supabase Vault, so nobody sees or copies it:
   ```sql
   select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'stock_portal_reminder_job');
   select cron.schedule('send-restock-reminders', '*/5 * * * *', $job$
     select net.http_post(
       url     := 'https://YOUR-PROJECT-REF.supabase.co/functions/v1/send-reminders',
       headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret',
         (select decrypted_secret from vault.decrypted_secrets where name = 'stock_portal_reminder_job')),
       body    := '{}'::jsonb, timeout_milliseconds := 30000) $job$);
   ```
   The first run creates the notification key pair in Vault. Don't delete it: every phone would
   have to turn notifications on again. To stop the job: `select cron.unschedule('send-restock-reminders');`
4. On each phone: open the app → **Restock Reminders** → **Turn on notifications**, then **Send a test**.
   On iPhone this only works from the Home Screen icon (Share → Add to Home Screen, iOS 16.4 or later).

How it behaves:
- Times are in the shop's timezone (`shops.timezone`, Asia/Kolkata for Sampath).
- Each supplier is reminded at most once a day, at the set time or up to 3 hours after it
  (a missed 5-minute run is caught up, but nothing arrives at night).
- If nobody has notifications on yet, the day is not used up: a phone added later still gets it.
- Phones that unsubscribed or uninstalled the app are removed automatically.
- The Supabase **free plan pauses a project after a week of inactivity**, which also stops
  the reminders. Use the Pro plan for a paying shop.
- Logging out on a phone stops its reminders.
- Check the last runs: `select status_code, content, created from net._http_response order by id desc limit 5;`
  and the function's logs in Supabase → Edge Functions → send-reminders.

## Onboarding a new shop

`/platform` → **+ New Shop** → name, code, timezone, support contact, and the first
super admin's name/username/password. Give those credentials to the shop owner.
They log in at the normal login page and create their own admins, staff,
agencies and products.

## If something goes wrong

- **Only the new frontend misbehaves:** redeploy the previous frontend
  (`git checkout pre-multitenant`). The migrated database works with it.
- **The database must go back:** run `rollback_001.sql`, then redeploy the
  `pre-multitenant` frontend. It only works while Sampath is the only shop.
  All Sampath data is kept, including anything entered after the migration.
- **Worst case:** restore tables from `backup_pre_multitenant` (instructions at
  the top of `000_backup_before_migration.sql`).

Remove the backup schema after a few weeks of stable running:
`drop schema backup_pre_multitenant cascade;`

## Rules for future changes

- Every new tenant table gets `shop_id uuid not null references shops(id)` (no default).
- Every function starts with `select * into me from _auth(p_token, array[...roles])`
  and filters every query by `me.shop_id`.
- Add a test in `tests/test_migration.mjs` proving shop 2 can't see or change shop 1's data.
