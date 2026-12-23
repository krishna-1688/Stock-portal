import { supabase } from '../lib/supabase'
import { getToken } from '../utils/session'

function unwrap({ data, error }) {
  if (error) throw new Error(error.message)
  return data
}

// Every active supplier with its reminder: { agency_id, agency_name, days, remind_time ('HH:MM'), is_enabled }
export const getReminders = async () =>
  unwrap(await supabase.rpc('get_reminders', { p_token: getToken() }))

// days: ISO weekdays, 1 = Monday ... 7 = Sunday. time: 'HH:MM' in the shop's timezone.
export const setReminder = async (agencyId, days, time, enabled) =>
  unwrap(await supabase.rpc('set_reminder', {
    p_token: getToken(),
    p_agency_id: agencyId,
    p_days: days,
    p_time: time,
    p_enabled: enabled,
  }))

export const savePushSubscription = async (subscription) => {
  const json = subscription.toJSON()
  return unwrap(await supabase.rpc('save_push_subscription', {
    p_token: getToken(),
    p_endpoint: json.endpoint,
    p_p256dh: json.keys?.p256dh,
    p_auth: json.keys?.auth,
    p_user_agent: navigator.userAgent,
  }))
}

export const removePushSubscription = async (endpoint) =>
  unwrap(await supabase.rpc('remove_push_subscription', {
    p_token: getToken(),
    p_endpoint: endpoint,
  }))

// Public key the browser needs to subscribe (null until the sender is set up).
export const getPushPublicKey = async () =>
  unwrap(await supabase.rpc('get_push_public_key', { p_token: getToken() }))

// { name, day, enabled, time: 'HH:MM', quote: { verse, meaning, source } }
export const getMorning = async () =>
  unwrap(await supabase.rpc('get_morning', { p_token: getToken() }))

export const setMorning = async (time, enabled) =>
  unwrap(await supabase.rpc('set_morning', { p_token: getToken(), p_time: time, p_enabled: enabled }))
