// 007: 8-character passwords, fixed search_path; 004: legacy logins removed.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
const DB_DIR = fileURLToPath(new URL('../', import.meta.url))
const sql = (f) => fs.readFileSync(`${DB_DIR}${f}`, 'utf8')
let pass = 0, fail = 0
const ok = (c, m) => { if (c) { pass++; console.log('  PASS', m) } else { fail++; console.log('  FAIL', m) } }
const db = new PGlite({ extensions: { pgcrypto } })
await db.exec('create role anon; create role authenticated; create role service_role;')
await db.exec(sql('reference_production_schema.sql'))
await db.exec(`set search_path = public, extensions;
  insert into users(name,username,password_hash,role) values ('KK','kk',crypt('short6',gen_salt('bf')),'super_admin');
  set search_path = public;`)
for (const f of ['001_multi_tenant.sql', '003_whatsapp_orders_and_hardening.sql', '005_demo_shop_and_ip_rate_limit.sql', '006_restock_reminders_push.sql']) await db.exec(sql(f))
const one = async (q, p = []) => (await db.query(q, p)).rows[0]
const err = async (q, p = []) => db.query(q, p).then(() => null, e => e.message)
const snap = async () => JSON.stringify((await db.query(`select * from users order by id`)).rows)
const before = await snap()
await db.exec(sql('007_security_hardening.sql')); await db.exec(sql('007_security_hardening.sql')); await db.exec(sql('004_remove_legacy_login.sql'))
console.log('\n[007] hardening')
ok(await snap() === before, 'no user row changed; running twice is fine')
const k = (await one(`select login_v2('kk','short6') r`)).r
ok(k.ok, 'an existing 6-character password still logs in')
ok(/at least 8/.test(await err(`select create_user($1,'A','aaa','1234567','staff')`, [k.token])), 'create_user refuses 7 characters')
const id = (await one(`select create_user($1,'A','aaa','12345678','staff') id`, [k.token])).id
ok(!!id, 'create_user accepts 8')
ok(/at least 8/.test(await err(`select reset_password($1,$2,'1234567')`, [k.token, id])), 'reset_password refuses 7')
ok((await err(`select reset_password($1,$2,'abcdefgh')`, [k.token, id])) === null && (await one(`select login_v2('aaa','abcdefgh') r`)).r.ok, 'reset_password accepts 8 and the user can log in')
ok((await one(`select count(*)::int c from pg_proc where pronamespace='public'::regnamespace and proconfig is null`)).c === 0, 'every function has a fixed search_path')
ok((await one(`select has_function_privilege('anon','public._client_ip()','execute') x`)).x === false, 'helpers are still private')
await db.exec('select reset_demo_shop()')
ok((await one(`select login_v2('demo_admin','demo1234') r`)).r.ok, 'the demo still resets and logs in')
ok((await one(`select count(*)::int c from pg_proc where pronamespace='public'::regnamespace and proname in ('login','platform_login')`)).c === 0, 'logins without brute-force protection are gone')
console.log(`\n==== ${pass} passed, ${fail} failed ====`)
process.exit(fail ? 1 : 0)
