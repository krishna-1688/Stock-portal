// Sends the restock reminders and good-morning quotes that are due. Called every 5 minutes by pg_cron
// (see db/README.md). The database decides what is due and claims each reminder
// once per day (claim_due_reminders); this function only delivers the pushes.
//
// No secrets to configure: the job password and the notification key pair are kept
// encrypted in Supabase Vault (006). The key pair is created on the first run.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
//
// Deploy without JWT verification: it is protected by the job password instead.

import { createClient } from '@supabase/supabase-js'
import webpush from 'web-push'

const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

type Sub = { endpoint: string; p256dh: string; auth: string }
type Morning = { user_name: string; quote: { verse: string | null; meaning: string; source: string }; subscriptions: Sub[] }
type Due = { agency_id: string; agency_name: string; shop_id: string; local_day: number; subscriptions: Sub[] }

// Contact address the push services see (VAPID requires one).
const SUBJECT = 'https://stock-portal-kappa.vercel.app'

Deno.serve(async (req) => {
  const given = req.headers.get('x-cron-secret') ?? ''
  if (req.method !== 'POST' || given.length < 32 || given.length > 200) {
    return new Response('Unauthorized', { status: 401 })
  }

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

  const { data: allowed, error: authError } = await sb.rpc('check_reminder_secret', { p_secret: given })
  if (authError) {
    console.error('check_reminder_secret failed', authError.message)
    return new Response('Server error', { status: 500 })
  }
  if (allowed !== true) return new Response('Unauthorized', { status: 401 })

  // Keys first: a reminder must not be claimed if it can't be sent.
  let { data: keys, error: keyError } = await sb.rpc('get_push_keys')
  if (!keyError && !keys) {
    const fresh = webpush.generateVAPIDKeys()
    ;({ data: keys, error: keyError } = await sb.rpc('init_push_keys', {
      p_public: fresh.publicKey, p_private: fresh.privateKey,
    }))
  }
  if (keyError || !keys) {
    console.error('push keys unavailable', keyError?.message)
    return new Response('Server error', { status: 500 })
  }
  webpush.setVapidDetails(SUBJECT, keys.public, keys.private)

  const { data, error } = await sb.rpc('claim_due_reminders')
  if (error) {
    console.error('claim_due_reminders failed', error.message)
    return new Response('Server error', { status: 500 })
  }

  const due = (data ?? []) as Due[]
  const dead: string[] = []
  let sent = 0
  let failed = 0

  async function deliver(subs: Sub[], message: Record<string, string>) {
    const payload = JSON.stringify(message)
    await Promise.all(subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          payload,
          { TTL: 60 * 60 * 3, urgency: 'high', timeout: 10000 }, // useless after 3 hours
        )
        sent++
      } catch (e) {
        failed++
        const code = (e as { statusCode?: number }).statusCode
        if (code === 404 || code === 410) dead.push(s.endpoint) // phone unsubscribed / app removed
        else console.error('push failed', code, (e as Error).message)
      }
    }))
  }

  for (const r of due) {
    await deliver(r.subscriptions, {
      title: `${r.agency_name}: restock day`,
      body: `${DAYS[r.local_day] ?? 'Today'} reminder. Check the stock and send the order.`,
      url: `/admin/agencies/${r.agency_id}`,
      tag: `restock-${r.agency_id}`,
    })
  }

  // A problem with the quotes must never stop the restock reminders above.
  const { data: mornings, error: morningError } = await sb.rpc('claim_morning_quotes')
  if (morningError) console.error('claim_morning_quotes failed', morningError.message)
  for (const m of (mornings ?? []) as Morning[]) {
    const { verse, meaning, source } = m.quote
    await deliver(m.subscriptions, {
      title: `🌅 காலை வணக்கம், ${m.user_name}!`,
      body: `${verse ? verse + '\n\n' : ''}${meaning}\n— ${source}`,
      url: '/admin/morning',
      tag: 'good-morning',
    })
  }

  if (dead.length) await sb.rpc('prune_push_subscriptions', { p_endpoints: dead })

  return Response.json({ reminders: due.length, mornings: mornings?.length ?? 0, sent, failed, pruned: dead.length })
})
