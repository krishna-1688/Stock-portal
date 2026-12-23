// 008: daily good-morning quote.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
const DIR = fileURLToPath(new URL('../', import.meta.url))
const sql = (f) => fs.readFileSync(DIR + f, 'utf8')
let pass = 0, fail = 0
const ok = (c, m) => { if (c) { pass++; console.log('  PASS', m) } else { fail++; console.log('  FAIL', m) } }
const db = new PGlite({ extensions: { pgcrypto } })
await db.exec('create role anon; create role authenticated; create role service_role;')
await db.exec(sql('reference_production_schema.sql'))
await db.exec(`set search_path = public, extensions; insert into users(name,username,password_hash,role) values
 ('Appa','appa',crypt('appa1234',gen_salt('bf')),'super_admin'),('Meena','meena',crypt('meena123',gen_salt('bf')),'admin'),('Ravi','ravi',crypt('ravi1234',gen_salt('bf')),'staff'); set search_path = public;`)
for (const f of ['001_multi_tenant.sql', '003_whatsapp_orders_and_hardening.sql', '005_demo_shop_and_ip_rate_limit.sql', '006_restock_reminders_push.sql', '007_security_hardening.sql', '008_morning_quote.sql']) await db.exec(sql(f))
const one = async (q, p = []) => (await db.query(q, p)).rows[0]
const err = async (q, p = []) => db.query(q, p).then(() => null, e => e.message)
const tok = async (u, pw) => (await one(`select login_v2($1,$2) r`, [u, pw])).r.token
const a = await tok('appa', 'appa1234'), m = await tok('meena', 'meena123'), r = await tok('ravi', 'ravi1234')
const claim = async () => (await db.query(`select * from claim_morning_quotes()`)).rows
console.log('\n[008] morning quote')
const n = (await one(`select count(*)::int c, max(id) m from morning_quotes`))
ok(n.c === n.m && n.c >= 40, `${n.c} quotes, numbered without gaps`)
ok((await one(`select count(distinct _quote_of(date '2026-12-24' + g))::int c from generate_series(0, $1::int - 1) g`, [n.c])).c === n.c, 'no repeat until every quote was used')
ok((await one(`select _quote_of(date '2026-12-24') = _quote_of(date '2026-12-24' + $1::int) x`, [n.c])).x, 'then it starts again')
ok((await one(`select bool_and(_quote_of(date '2026-01-01' + g) is not null) x from generate_series(0,1500) g`)).x, 'every day has a quote')
let g = (await one(`select get_morning($1) r`, [a])).r
ok(!g.enabled && g.time === '07:30' && g.quote.meaning && g.name === 'Appa', 'off by default, 07:30, today\'s quote shown')
ok(/permission/.test(await err(`select get_morning($1)`, [r])) && /permission/.test(await err(`select set_morning($1,'07:30',true)`, [r])), 'staff cannot use it')
// put the shop in a timezone where it is mid-day, so "10 minutes ago" is today
for (const z of ['Asia/Kolkata', 'UTC', 'America/New_York', 'Pacific/Auckland']) { const h = (await one(`select extract(hour from now() at time zone $1)::int h`, [z])).h; if (h >= 4 && h <= 20) { await db.query(`update shops set timezone=$1 where code='sampath'`, [z]); break } }
const at = async (min) => (await one(`select to_char((now() at time zone timezone) + $1::interval,'HH24:MI') t from shops where code='sampath'`, [`${min} minutes`])).t
await db.query(`select set_morning($1,$2,true)`, [a, await at(-10)])
ok((await claim()).length === 0 && (await one(`select last_sent from morning_settings`)).last_sent === null, 'no phone yet: nothing sent, day not used up')
await db.query(`select save_push_subscription($1,'https://fcm.googleapis.com/fcm/send/appa-0123456789','BP-key-0123456789','auth-0123456789',null)`, [a])
await db.query(`select save_push_subscription($1,'https://fcm.googleapis.com/fcm/send/meena-0123456789','BP-key-0123456789','auth-0123456789',null)`, [m])
let c = await claim()
ok(c.length === 1 && c[0].user_name === 'Appa' && c[0].subscriptions.length === 1 && c[0].subscriptions[0].endpoint.includes('appa'), 'only the person who switched it on, only their phone')
ok((await claim()).length === 0, 'once a day')
const reset = () => db.query(`update morning_settings set last_sent = null`)
await reset(); await db.query(`select set_morning($1,$2,true)`, [a, await at(20)])
ok((await claim()).length === 0, 'not before the set time')
await db.query(`select set_morning($1,$2,true)`, [a, await at(-130)])
ok((await claim()).length === 0, 'not more than 2 hours late')
await db.query(`select set_morning($1,$2,false)`, [a, await at(-10)])
ok((await claim()).length === 0, 'switched off: nothing')
await db.query(`select set_morning($1,$2,true)`, [a, await at(-10)]); await db.query(`update users set is_active=false where username='appa'`)
ok((await claim()).length === 0, 'deactivated user: nothing')
for (const f of ['claim_morning_quotes()', '_quote_of(date)']) ok((await one(`select has_function_privilege('anon',$1,'execute') x`, ['public.' + f])).x === false, `anon cannot call ${f}`)
ok((await one(`select count(*)::int c from information_schema.role_table_grants where grantee in ('anon','authenticated') and table_schema='public'`)).c === 0, 'no direct table access')
console.log(`\n==== ${pass} passed, ${fail} failed ====`); process.exit(fail ? 1 : 0)
