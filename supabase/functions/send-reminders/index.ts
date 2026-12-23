// Sends the restock reminders that are due. Called every 5 minutes by pg_cron
// (see db/README.md). The database decides what is due and claims each reminder
// once per day (claim_due_reminders); this function only delivers the pushes.
//
// Secrets (supabase secrets set ...):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:you@example.com),
//   CRON_SECRET (any long random string, also put in the pg_cron job)
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
//
// Deploy with:  supabase functions deploy send-reminders --no-verify-jwt
// (it is protected by CRON_SECRET instead of a user login)

import { createClient } from '@supabase/supabase-js'
import webpush from 'web-push'

const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

type Sub = { endpoint: string; p256dh: string; auth: string }
type Due = { agency_id: string; agency_name: string; shop_id: string; local_day: number; subscriptions: Sub[] }

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET') ?? ''
  const given = req.headers.get('x-cron-secret') ?? ''
  if (!secret || !timingSafeEqual(given, secret)) {
    return new Response('Unauthorized', { status: 401 })
  }

  const pub = Deno.env.get('VAPID_PUBLIC_KEY')
  const priv = Deno.env.get('VAPID_PRIVATE_KEY')
  const subject = Deno.env.get('VAPID_SUBJECT')
  if (!pub || !priv || !subject) {
    return new Response('VAPID keys are not configured', { status: 500 })
  }
  webpush.setVapidDetails(subject, pub, priv)

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

  const { data, error } = await sb.rpc('claim_due_reminders')
  if (error) return new Response(`claim_due_reminders failed: ${error.message}`, { status: 500 })

  const due = (data ?? []) as Due[]
  const dead: string[] = []
  let sent = 0
  let failed = 0

  for (const r of due) {
    const payload = JSON.stringify({
      title: `${r.agency_name}: restock day`,
      body: `${DAYS[r.local_day] ?? 'Today'} reminder. Check the stock and send the order.`,
      url: `/admin/agencies/${r.agency_id}`,
      tag: `restock-${r.agency_id}`,
    })
    await Promise.all(r.subscriptions.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          payload,
          { TTL: 60 * 60 * 3, urgency: 'high' }, // useless after 3 hours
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

  if (dead.length) await sb.rpc('prune_push_subscriptions', { p_endpoints: dead })

  return Response.json({ reminders: due.length, sent, failed, pruned: dead.length })
})
