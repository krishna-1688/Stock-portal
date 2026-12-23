// 006: per-supplier restock reminders + web push subscriptions.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const DB_DIR = fileURLToPath(new URL('../', import.meta.url))
const sql = (f) => fs.readFileSync(`${DB_DIR}${f}`, 'utf8')
let pass = 0, fail = 0
const ok = (c, m) => { if (c) { pass++; console.log('  PASS', m) } else { fail++; console.log('  FAIL', m) } }

const db = new PGlite({ extensions: { pgcrypto } })
await db.exec(`create role anon; create role authenticated; create role service_role;`)
await db.exec(sql('reference_production_schema.sql'))
await db.exec(`
  set search_path = public, extensions;
  insert into users(id,name,username,password_hash,role) values
    ('11111111-0000-0000-0000-000000000001','KK','kk',crypt('kkpass1',gen_salt('bf')),'super_admin'),
    ('11111111-0000-0000-0000-000000000002','Meena','meena',crypt('meena123',gen_salt('bf')),'admin'),
    ('11111111-0000-0000-0000-000000000003','Ravi','ravi',crypt('ravi123',gen_salt('bf')),'staff');
  insert into agencies(id,name,whatsapp_number) values
    ('22222222-0000-0000-0000-000000000001','Nestle','919800000001'),
    ('22222222-0000-0000-0000-000000000002','Parle','919800000002'),
    ('22222222-0000-0000-0000-000000000003','Britannia','919800000003');
  insert into products(id,agency_id,name) values ('33333333-0000-0000-0000-000000000001','22222222-0000-0000-0000-000000000001','KitKat');
  set search_path = public;`)
await db.exec(sql('001_multi_tenant.sql'))
await db.exec(sql('003_whatsapp_orders_and_hardening.sql'))

const one = async (q, p = []) => (await db.query(q, p)).rows[0]
const all = async (q, p = []) => (await db.query(q, p)).rows
const err = async (q, p = []) => db.query(q, p).then(() => null, e => e.message)
const login = async (u, pw) => (await one(`select login_v2($1,$2) r`, [u, pw])).r

const NESTLE = '22222222-0000-0000-0000-000000000001'
const PARLE = '22222222-0000-0000-0000-000000000002'
const BRIT = '22222222-0000-0000-0000-000000000003'
const SHOP1 = '00000000-0000-0000-0000-000000000001'

console.log('\n[006] preconditions')
ok(/Run 005/.test(await db.exec(sql('006_restock_reminders_push.sql')).then(() => '', e => e.message)), '006 refuses to run before 005')
await db.exec('rollback').catch(() => {})
await db.exec(sql('005_demo_shop_and_ip_rate_limit.sql'))
const before = {}
for (const t of ['users', 'agencies', 'products', 'stock_submissions', 'whatsapp_orders']) before[t] = JSON.stringify(await all(`select * from ${t} order by id`))
await db.exec(sql('006_restock_reminders_push.sql'))
ok(true, '006 applied')
ok(/already been applied/.test(await db.exec(sql('006_restock_reminders_push.sql')).then(() => '', e => e.message)), '006 refuses to run twice')
await db.exec('rollback').catch(() => {})
for (const t of Object.keys(before)) ok(JSON.stringify(await all(`select * from ${t} order by id`)) === before[t], `existing ${t}: unchanged`)

const k = await login('kk', 'kkpass1'), m = await login('meena', 'meena123'), r = await login('ravi', 'ravi123')
const da = await login('demo_admin', 'demo1234')
ok(k.ok && m.ok && r.ok && da.ok, 'logins work')

console.log('\n[006] schedule: get_reminders / set_reminder')
let list = await all(`select * from get_reminders($1)`, [m.token])
ok(list.length === 3 && list.every(x => x.is_enabled === false && x.days.length === 0 && x.remind_time === '09:00'), 'every active supplier listed, no reminder yet, default 09:00')
ok(/permission/.test(await err(`select * from get_reminders($1)`, [r.token])), 'staff cannot read reminders')
ok(/permission/.test(await err(`select set_reminder($1,$2,'{1}',time '09:00',true)`, [r.token, NESTLE])), 'staff cannot set reminders')
await db.query(`select set_reminder($1,$2,'{3,1,1,5}',time '18:45:30',true)`, [m.token, NESTLE])
const n1 = (await all(`select * from get_reminders($1)`, [m.token])).find(x => x.agency_id === NESTLE)
ok(JSON.stringify(n1.days) === '[1,3,5]' && n1.remind_time === '18:45' && n1.is_enabled, 'admin saves Mon/Wed/Fri 18:45 (sorted, de-duplicated, seconds dropped)')
await db.query(`select set_reminder($1,$2,'{2}',time '07:00',true)`, [k.token, NESTLE])
ok((await all(`select * from agency_reminders`)).length === 1, 'saving again updates the same row')
ok(/at least one day/.test(await err(`select set_reminder($1,$2,'{}',time '09:00',true)`, [m.token, PARLE])), 'enabled reminder needs a day')
await db.query(`select set_reminder($1,$2,'{}',time '09:00',false)`, [m.token, PARLE])
ok(true, 'a disabled reminder may have no days')
for (const bad of ['{0}', '{8}', '{99999}', '{1,null}']) ok(/Monday and Sunday/.test(await err(`select set_reminder($1,$2,$3::integer[],time '09:00',true)`, [m.token, PARLE, bad])), `rejects days ${bad}`)
ok(/Agency not found/.test(await err(`select set_reminder($1,$2,'{1}',time '09:00',true)`, [da.token, NESTLE])), 'another shop (demo) cannot touch Shop #1 suppliers')
ok((await all(`select * from get_reminders($1)`, [da.token])).every(x => x.agency_id !== NESTLE), 'another shop never sees Shop #1 suppliers')
ok(/Agency not found/.test(await err(`select set_reminder($1,'99999999-0000-0000-0000-000000000000','{1}',time '09:00',true)`, [m.token])), 'unknown supplier rejected')
await db.query(`select set_reminder($1,$2,'{1,2,3,4,5,6,7}',time '09:00',true)`, [m.token, BRIT])
await db.query(`update agencies set is_active=false where id=$1`, [BRIT])
ok((await all(`select * from get_reminders($1)`, [m.token])).every(x => x.agency_id !== BRIT), 'deactivated suppliers are not listed')

console.log('\n[006] phone subscriptions')
const EP = (n) => `https://fcm.googleapis.com/fcm/send/endpoint-${n}-0123456789`
const sub = (tok, n) => db.query(`select save_push_subscription($1,$2,'BP-key-0123456789','auth-0123456789','Chrome Android')`, [tok, EP(n)])
await sub(m.token, 1)
await sub(k.token, 2)
ok((await all(`select * from push_subscriptions`)).length === 2, 'admin and super admin can register phones')
ok(/permission/.test(await err(`select save_push_subscription($1,$2,'BP-key-0123456789','auth-0123456789',null)`, [r.token, EP(9)])), 'staff cannot register for restock reminders')
ok(/Notifications are not available in the demo/.test(await err(`select save_push_subscription($1,$2,'BP-key-0123456789','auth-0123456789',null)`, [da.token, EP(8)])), 'demo shop cannot register phones')
for (const bad of ['http://fcm.googleapis.com/fcm/send/abcdefghijkl', 'https://evil.example.com/abcdefghijklmnop', 'https://169.254.169.254/latest/meta-data/', 'https://fcm.googleapis.com@evil.com/abcdefghijkl', 'https://evil.com/fcm.googleapis.com/abcdef', 'https://fcm.googleapis.com.evil.com/abcdefg', 'https://notgoogle.com/abcdefghijklmnop'])
  ok(/not supported/.test(await err(`select save_push_subscription($1,$2,'BP-key-0123456789','auth-0123456789',null)`, [m.token, bad])), `refuses to post to ${bad}`)
for (const good of ['https://web.push.apple.com/QGuQyavXutnMH', 'https://updates.push.services.mozilla.com/wpush/v2/gAAA', 'https://wns2-sg2p.notify.windows.com/w/?token=BQY'])
  ok((await err(`select save_push_subscription($1,$2,'BP-key-0123456789','auth-0123456789',null)`, [m.token, good])) === null, `accepts ${new URL(good).host}`)
await db.query(`delete from push_subscriptions where endpoint not like 'https://fcm%'`)
ok(/not supported/.test(await err(`select save_push_subscription($1,'http://insecure.example.com/abcdefghijklmnop','BP-key-0123456789','auth-0123456789',null)`, [m.token])), 'plain http is refused')
await sub(m.token, 1)
ok((await all(`select * from push_subscriptions where endpoint=$1`, [EP(1)])).length === 1, 'registering the same phone twice keeps one row')
await sub(k.token, 1)
ok((await one(`select user_id from push_subscriptions where endpoint=$1`, [EP(1)])).user_id === '11111111-0000-0000-0000-000000000001', 'a phone logged in by someone else moves to that user')
await sub(m.token, 1)
for (let i = 10; i < 19; i++) await sub(m.token, i)
ok((await all(`select * from push_subscriptions where user_id='11111111-0000-0000-0000-000000000002'`)).length === 10, 'ten phones per person')
ok(/Too many devices/.test(await err(`select save_push_subscription($1,$2,'BP-key-0123456789','auth-0123456789',null)`, [m.token, EP(99)])), 'the 11th phone is refused')
await db.query(`select remove_push_subscription($1,$2)`, [k.token, EP(1)])
ok((await all(`select * from push_subscriptions where endpoint=$1`, [EP(1)])).length === 1, 'cannot remove someone else’s phone')
await db.query(`select remove_push_subscription($1,$2)`, [m.token, EP(1)])
ok((await all(`select * from push_subscriptions where endpoint=$1`, [EP(1)])).length === 0, 'removes own phone')
await db.query(`delete from push_subscriptions`)
await sub(m.token, 1); await sub(k.token, 2)

console.log('\n[006] claim_due_reminders')
// choose a timezone where local time is comfortably mid-day, so "10 minutes ago" is today
let tz = null
for (const c of ['Asia/Kolkata', 'UTC', 'America/New_York', 'Pacific/Auckland', 'Asia/Tokyo', 'Europe/London']) {
  const x = await one(`select extract(hour from now() at time zone $1)::int*60 + extract(minute from now() at time zone $1)::int m`, [c])
  if (x.m >= 240 && x.m <= 1200) { tz = c; break }
}
await db.query(`update shops set timezone=$1 where id=$2`, [tz, SHOP1])
const local = (offsetMin) => one(`select to_char((now() at time zone $1) + ($2 || ' minutes')::interval, 'HH24:MI') t, extract(isodow from now() at time zone $1)::int d`, [tz, String(offsetMin)])
const setR = async (agency, days, offsetMin, enabled = true) => db.query(`select set_reminder($1,$2,$3::integer[],$4::time,$5)`, [m.token, agency, days, (await local(offsetMin)).t, enabled])
const today = (await local(0)).d
const tomorrow = today % 7 + 1
const claim = async () => all(`select * from claim_due_reminders()`)
console.log(`  (shop timezone for this run: ${tz})`)

ok((await claim()).length === 0, 'nothing due while no reminder is enabled for now')
await db.query(`delete from agency_reminders`)
await db.query(`update agencies set is_active=true where id=$1`, [BRIT])
await setR(NESTLE, [today], -10)
await setR(PARLE, [tomorrow], -10)
await setR(BRIT, [today], 30)
let due = await claim()
ok(due.length === 1 && due[0].agency_id === NESTLE, 'only Nestle is due (Parle is another day, Britannia is later today)')
ok(due[0].agency_name === 'Nestle' && due[0].local_day === today && due[0].shop_id === SHOP1, 'row carries name, shop and weekday')
const eps = due[0].subscriptions.map(s => s.endpoint).sort()
ok(eps.length === 2 && eps[0] === EP(1) && eps[1] === EP(2), 'both admin phones get it')
ok(due[0].subscriptions.every(s => s.p256dh && s.auth), 'subscription keys are returned for sending')
ok((await claim()).length === 0, 'claimed once: the next run (5 minutes later) sends nothing')
ok((await all(`select * from reminder_log`)).length === 1, 'claim is logged per supplier per day')

await db.query(`delete from reminder_log`)
await setR(NESTLE, [today], -250)
ok((await claim()).length === 0, 'too late (more than 3 hours past the set time): skipped, no night-time reminder')
await setR(NESTLE, [today], -10, false)
ok((await claim()).length === 0, 'disabled reminder is skipped')
await setR(NESTLE, [today], -10)
await db.query(`update agencies set is_active=false where id=$1`, [NESTLE])
ok((await claim()).length === 0, 'deactivated supplier is skipped')
await db.query(`update agencies set is_active=true where id=$1`, [NESTLE])

await db.query(`select log_whatsapp_order($1,$2,$3,'order')`, [m.token, NESTLE, JSON.stringify([{ name: 'KitKat', qty: 2, unit: 'pcs' }])])
ok((await claim()).length === 0, 'already ordered from this supplier today: no reminder')
await db.query(`update whatsapp_orders set sent_at = now() - interval '2 days'`)
due = await claim()
ok(due.length === 1 && due[0].agency_id === NESTLE, 'an order from an earlier day does not suppress it')

await db.query(`delete from reminder_log`)
await db.query(`update users set is_active=false where username='kk'`)
due = await claim()
ok(due.length === 1 && due[0].subscriptions.length === 1 && due[0].subscriptions[0].endpoint === EP(1), 'deactivated users are not notified')
await db.query(`update users set is_active=true where username='kk'`)
await db.query(`delete from reminder_log`)
await db.query(`delete from push_subscriptions`)
ok((await claim()).length === 0 && (await all(`select * from reminder_log`)).length === 0, 'with no phones registered nothing is claimed, so the day is not used up')
await sub(m.token, 1); await sub(k.token, 2)
due = await claim()
ok(due.length === 1 && due[0].subscriptions.length === 2, 'a phone added later the same day still gets the reminder')

await db.query(`delete from reminder_log`)
await db.query(`update shops set is_active=false where id=$1`, [SHOP1])
ok((await claim()).length === 0, 'suspended shop is skipped')
await db.query(`update shops set is_active=true where id=$1`, [SHOP1])

console.log('\n[006] other shops stay separate')
// the demo shop cannot register phones through the app; force one in to prove it is never used
const demoAdmin = (await one(`select id, shop_id from users where username='demo_admin'`))
await db.query(`insert into push_subscriptions(user_id, shop_id, endpoint, p256dh, auth) values ($1,$2,$3,'BP-key-0123456789','auth-0123456789')`, [demoAdmin.id, demoAdmin.shop_id, EP(77)])
await db.query(`insert into agency_reminders(agency_id, shop_id, days, remind_time) select id, shop_id, array[$1::smallint], (now() at time zone 'UTC')::time - interval '10 minutes' from agencies where shop_id=$2 limit 1`, [today, demoAdmin.shop_id])
await db.query(`delete from reminder_log`)
await sub(m.token, 1)
due = await claim()
ok(due.length === 1 && due[0].shop_id === SHOP1 && due[0].subscriptions.every(s => s.endpoint !== EP(77)), 'a shop only notifies its own phones, and the demo shop never sends')

console.log('\n[006] sender-only functions & tables')
for (const [fn, role] of [['claim_due_reminders()', 'anon'], ['claim_due_reminders()', 'authenticated'], ['prune_push_subscriptions(text[])', 'anon'], ['prune_push_subscriptions(text[])', 'authenticated']])
  ok((await one(`select has_function_privilege($1, $2, 'execute') x`, [role, `public.${fn}`])).x === false, `${role} cannot call ${fn}`)
ok((await one(`select has_function_privilege('service_role', 'public.claim_due_reminders()', 'execute') x`)).x === true, 'service_role can call claim_due_reminders')
ok((await one(`select count(*)::int c from information_schema.role_table_grants where grantee in ('anon','authenticated') and table_schema='public'`)).c === 0, 'no direct table access for anon / authenticated')
await sub(m.token, 3)
const pruned = (await one(`select prune_push_subscriptions(array[$1,$2]) n`, [EP(3), 'https://gone.example.com/none-0123456789'])).n
ok(pruned === 1 && (await all(`select * from push_subscriptions where endpoint=$1`, [EP(3)])).length === 0, 'dead phones are pruned')

console.log('\n[006] keys in the vault')
await db.exec(`create schema vault; create table vault.decrypted_secrets(name text unique, decrypted_secret text);
  create function vault.create_secret(s text, n text, d text) returns uuid language sql as 'insert into vault.decrypted_secrets values (n, s); select gen_random_uuid()';`)
ok((await one(`select get_push_public_key($1) k`, [m.token])).k === null, 'no public key before the sender has run')
ok((await one(`select check_reminder_secret('x') x`)).x === false, 'no job password stored: nothing is accepted')
await db.query(`insert into vault.decrypted_secrets values ('stock_portal_reminder_job','right-password')`)
ok((await one(`select check_reminder_secret('right-password') x`)).x === true && (await one(`select check_reminder_secret('wrong') x`)).x === false && (await one(`select check_reminder_secret(null) x`)).x === false, 'only the right job password is accepted')
await db.query(`select init_push_keys('pub1','priv1')`)
ok((await one(`select init_push_keys('pub2','priv2') k`)).k.public === 'pub1', 'the key pair is never overwritten')
ok((await one(`select get_push_public_key($1) k`, [m.token])).k === 'pub1', 'admins get the public key')
ok(/permission/.test(await err(`select get_push_public_key($1)`, [r.token])), 'staff cannot')
for (const fn of ['check_reminder_secret(text)', 'get_push_keys()', 'init_push_keys(text,text)']) for (const role of ['anon', 'authenticated'])
  ok((await one(`select has_function_privilege($1, $2, 'execute') x`, [role, `public.${fn}`])).x === false, `${role} cannot call ${fn}`)

console.log('\n[006] cascade')
await db.query(`delete from agencies where id=$1`, [PARLE])
ok((await all(`select * from agency_reminders where agency_id=$1`, [PARLE])).length === 0, 'deleting a supplier removes its reminder')

console.log(`\n==== ${pass} passed, ${fail} failed ====`)
process.exit(fail ? 1 : 0)
