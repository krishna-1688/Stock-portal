// Web push helpers for restock reminders.
import { savePushSubscription, removePushSubscription, getPushPublicKey } from '../services/reminderService'

let publicKey = null
async function loadPublicKey() {
  publicKey ??= await getPushPublicKey()
  return publicKey
}

export function pushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

export function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

// True when opened from the Home Screen icon (iPhones only allow push there).
export function isInstalled() {
  return window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true
}

function keyToBytes(base64Url) {
  const pad = '='.repeat((4 - (base64Url.length % 4)) % 4)
  const raw = atob((base64Url + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

function sameKey(buffer, bytes) {
  if (!buffer) return false
  const a = new Uint8Array(buffer)
  return a.length === bytes.length && a.every((v, i) => v === bytes[i])
}

// The service worker only exists in production builds, so never wait for it forever.
async function readyRegistration() {
  const reg = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise((resolve) => setTimeout(() => resolve(null), 5000)),
  ])
  if (!reg) throw new Error('The app is still starting. Please try again in a moment.')
  return reg
}

async function currentSubscription() {
  try {
    const reg = await readyRegistration()
    return { reg, sub: await reg.pushManager.getSubscription() }
  } catch {
    return { reg: null, sub: null }
  }
}

// 'unsupported' | 'needs-install' | 'not-configured' | 'blocked' | 'off' | 'on'
export async function getPushState() {
  if (!pushSupported()) return isIos() && !isInstalled() ? 'needs-install' : 'unsupported'
  if (isIos() && !isInstalled()) return 'needs-install'
  if (!(await loadPublicKey().catch(() => null))) return 'not-configured'
  if (Notification.permission === 'denied') return 'blocked'
  if (Notification.permission !== 'granted') return 'off'
  const { sub } = await currentSubscription()
  return sub ? 'on' : 'off'
}

export async function enablePush() {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') {
    throw new Error('Notifications were not allowed. Allow them for this app in your phone or browser settings, then try again.')
  }
  const reg = await readyRegistration()
  const publicKeyText = await loadPublicKey()
  if (!publicKeyText) throw new Error('Notifications are not set up on the server yet.')
  const key = keyToBytes(publicKeyText)
  let sub = await reg.pushManager.getSubscription()
  // a phone subscribed under an older server key must be re-created
  if (sub && !sameKey(sub.options?.applicationServerKey, key)) {
    await sub.unsubscribe()
    sub = null
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  await savePushSubscription(sub)
}

export async function disablePush() {
  const { sub } = await currentSubscription()
  if (!sub) return
  await removePushSubscription(sub.endpoint).catch(() => {})
  await sub.unsubscribe()
}

// Re-save this phone for whoever is logged in now (a phone can change hands, and
// push services sometimes rotate endpoints). Quietly does nothing when not enabled.
export async function refreshPushSubscription() {
  if (!pushSupported() || Notification.permission !== 'granted') return
  const { sub } = await currentSubscription()
  if (sub) await savePushSubscription(sub).catch(() => {})
}

// On logout: this phone must stop getting the shop's reminders. Never blocks logout.
export async function forgetPushOnLogout() {
  try {
    if (!pushSupported() || Notification.permission !== 'granted') return
    const reg = await navigator.serviceWorker.getRegistration()
    const sub = await reg?.pushManager.getSubscription()
    if (!sub) return
    await removePushSubscription(sub.endpoint).catch(() => {})
    await sub.unsubscribe()
  } catch { /* logging out matters more */ }
}

export async function showTestNotification() {
  const reg = await readyRegistration()
  await reg.showNotification('Restock reminders are on', {
    body: 'This is how a reminder will look on this phone.',
    icon: '/icons/icon-192.png',
    tag: 'stock-portal-test',
    data: { url: '/admin/reminders' },
  })
}
