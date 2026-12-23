import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/authContext'
import { getReminders, setReminder } from '../../services/reminderService'
import {
  getPushState, enablePush, disablePush, refreshPushSubscription, showTestNotification,
} from '../../utils/push'
import Spinner from '../../components/ui/spinner'
import Alert from '../../components/ui/alert'
import MorningCard from '../../components/MorningCard'
import AdminBottomNav from '../../components/layout/AdminBottomNav'

// ISO weekdays: 1 = Monday ... 7 = Sunday
const DAYS = [
  { n: 1, short: 'Mon', full: 'Monday' }, { n: 2, short: 'Tue', full: 'Tuesday' },
  { n: 3, short: 'Wed', full: 'Wednesday' }, { n: 4, short: 'Thu', full: 'Thursday' },
  { n: 5, short: 'Fri', full: 'Friday' }, { n: 6, short: 'Sat', full: 'Saturday' },
  { n: 7, short: 'Sun', full: 'Sunday' },
]

function formatTime(hhmm) {
  const [h, m] = hhmm.split(':').map(Number)
  const suffix = h >= 12 ? 'PM' : 'AM'
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${suffix}`
}

function summary(row) {
  if (!row.enabled) return 'No reminder'
  if (row.days.length === 7) return `Every day at ${formatTime(row.time)}`
  const names = DAYS.filter(d => row.days.includes(d.n)).map(d => d.short)
  return `${names.join(', ')} at ${formatTime(row.time)}`
}

const same = (a, b) => a.enabled === b.enabled && a.time === b.time && a.days.join() === b.days.join()

function PhoneCard({ state, busy, error, onEnable, onDisable, onTest }) {
  const box = 'bg-white rounded-2xl border border-slate-100 p-4 shadow-sm'
  const iconWrap = (color) => (
    <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style={{ background: color + '18' }}>
      <svg className="w-4 h-4" style={{ color }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2a2 2 0 01-.6 1.4L4 17h5m6 0a3 3 0 11-6 0" />
      </svg>
    </div>
  )

  if (state === null) return <div className={`${box} flex justify-center py-6`}><Spinner /></div>

  const messages = {
    unsupported: 'This browser cannot show notifications. Open Stock Portal in Chrome on an Android phone, or install it to the Home Screen.',
    'needs-install': 'On iPhone, notifications only work from the Home Screen icon. Tap Share, then "Add to Home Screen". Open Stock Portal from there and come back to this page.',
    'not-configured': 'Notifications are not set up on this server yet. Please contact support.',
    blocked: 'Notifications are blocked for this app. Allow them in your phone or browser settings for this site, then reload this page.',
  }

  return (
    <div className={box}>
      <div className="flex items-start gap-3">
        {iconWrap(state === 'on' ? '#1B5E37' : '#64748B')}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-slate-900">
            {state === 'on' ? 'Reminders are on for this phone' : 'Notifications on this phone'}
          </p>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
            {state === 'on' && 'You will get a notification on the days and times set below.'}
            {state === 'off' && 'Turn this on to get the restock reminders on this phone. Do it on every phone that should be reminded.'}
            {messages[state]}
          </p>
        </div>
      </div>
      {error && <div className="mt-3"><Alert message={error} /></div>}
      {state === 'off' && (
        <button onClick={onEnable} disabled={busy}
          className="mt-3 w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium transition-all active:scale-[0.98] disabled:opacity-50">
          {busy ? 'Turning on…' : 'Turn on notifications'}
        </button>
      )}
      {state === 'on' && (
        <div className="mt-3 flex gap-2">
          <button onClick={onTest}
            className="flex-1 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium transition-all active:scale-[0.98]">
            Send a test
          </button>
          <button onClick={onDisable} disabled={busy}
            className="flex-1 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium transition-all active:scale-[0.98] disabled:opacity-50">
            {busy ? 'Turning off…' : 'Turn off'}
          </button>
        </div>
      )}
    </div>
  )
}

function SupplierCard({ row, saved, saving, error, onChange, onSave }) {
  const dirty = !same(row, saved)
  const toggleDay = (n) => {
    const days = row.days.includes(n) ? row.days.filter(d => d !== n) : [...row.days, n].sort((a, b) => a - b)
    onChange({ ...row, days })
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-100 p-4 shadow-sm" data-testid="supplier-card">
      <div className="flex items-center gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-slate-900 truncate">{row.name}</p>
          <p className={`text-xs mt-0.5 ${saved.enabled ? 'text-brand-600 font-medium' : 'text-slate-400'}`}>{summary(saved)}</p>
        </div>
        <button role="switch" aria-checked={row.enabled} aria-label={`Reminder for ${row.name}`}
          onClick={() => onChange({ ...row, enabled: !row.enabled })}
          className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${row.enabled ? 'bg-brand-600' : 'bg-slate-200'}`}>
          <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${row.enabled ? 'translate-x-5' : ''}`} />
        </button>
      </div>

      {row.enabled && (
        <div className="mt-3">
          <div className="grid grid-cols-7 gap-1.5">
            {DAYS.map(d => {
              const on = row.days.includes(d.n)
              return (
                <button key={d.n} onClick={() => toggleDay(d.n)} aria-pressed={on} aria-label={d.full}
                  className={`py-2 rounded-lg text-xs font-medium transition-all active:scale-95 ${on ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>
                  {d.short}
                </button>
              )
            })}
          </div>
          <div className="mt-3 flex items-center gap-3">
            <label className="text-xs text-slate-500" htmlFor={`time-${row.id}`}>Remind me at</label>
            <input id={`time-${row.id}`} type="time" value={row.time} required
              onChange={e => onChange({ ...row, time: e.target.value || row.time })}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600" />
          </div>
          {row.days.length === 0 && <p className="text-xs text-amber-600 mt-2">Choose at least one day.</p>}
        </div>
      )}

      {error && <div className="mt-3"><Alert message={error} /></div>}
      {dirty && (
        <button onClick={onSave} disabled={saving || (row.enabled && row.days.length === 0)}
          className="mt-3 w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium transition-all active:scale-[0.98] disabled:opacity-50">
          {saving ? 'Saving…' : 'Save'}
        </button>
      )}
    </div>
  )
}

export default function Reminders() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const isDemo = user?.shopCode === 'demo'
  const [rows, setRows] = useState([])
  const [saved, setSaved] = useState({})
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState({})
  const [errors, setErrors] = useState({})
  const [pushState, setPushState] = useState(null)
  const [pushBusy, setPushBusy] = useState(false)
  const [pushError, setPushError] = useState('')

  useEffect(() => {
    getReminders()
      .then(data => {
        const list = (data ?? []).map(r => ({
          id: r.agency_id, name: r.agency_name, days: r.days ?? [], time: r.remind_time, enabled: r.is_enabled,
        }))
        setRows(list)
        setSaved(Object.fromEntries(list.map(r => [r.id, r])))
      })
      .catch(e => setLoadError(e.message))
      .finally(() => setLoading(false))

    if (isDemo) return
    getPushState().then(setPushState).catch(() => setPushState('unsupported'))
    refreshPushSubscription()
  }, [isDemo])

  const update = (row) => setRows(rs => rs.map(r => (r.id === row.id ? row : r)))

  const save = async (row) => {
    setSaving(s => ({ ...s, [row.id]: true }))
    setErrors(e => ({ ...e, [row.id]: '' }))
    try {
      await setReminder(row.id, row.days, row.time, row.enabled)
      setSaved(s => ({ ...s, [row.id]: row }))
    } catch (e) {
      setErrors(er => ({ ...er, [row.id]: e.message }))
    } finally {
      setSaving(s => ({ ...s, [row.id]: false }))
    }
  }

  const runPush = async (fn) => {
    setPushBusy(true); setPushError('')
    try { await fn(); setPushState(await getPushState()) }
    catch (e) { setPushError(e.message) }
    finally { setPushBusy(false) }
  }

  const activeCount = Object.values(saved).filter(r => r.enabled).length

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="bg-white border-b border-slate-100 sticky top-0 z-40">
        <div className="max-w-lg mx-auto px-4 py-4 flex items-center gap-3">
          <button onClick={() => navigate(-1)} aria-label="Back"
            className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center transition-colors shrink-0">
            <svg className="w-4 h-4 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
          </button>
          <div>
            <h1 className="text-base font-semibold text-slate-900">Restock Reminders</h1>
            <p className="text-xs text-slate-400">
              {loading ? 'Loading…' : activeCount ? `${activeCount} supplier${activeCount === 1 ? '' : 's'} with a reminder` : 'Get reminded on your ordering days'}
            </p>
          </div>
        </div>
      </div>

      <div className="max-w-lg mx-auto px-4 pt-4 pb-28 flex flex-col gap-3">
        {isDemo
          ? <Alert type="info" message="Notifications are turned off in the demo, but you can try setting a schedule." />
          : <PhoneCard state={pushState} busy={pushBusy} error={pushError}
              onEnable={() => runPush(enablePush)}
              onDisable={() => runPush(disablePush)}
              onTest={() => showTestNotification().catch(e => setPushError(e.message))} />}

        <MorningCard phoneOn={pushState === 'on'} isDemo={isDemo} />

        <p className="text-xs font-medium text-slate-400 uppercase tracking-widest mt-2">Suppliers</p>
        {loading ? <div className="flex justify-center py-12"><Spinner /></div>
          : loadError ? <Alert message={loadError} />
          : rows.length === 0 ? <p className="text-slate-400 text-sm text-center py-12">No suppliers yet.</p>
          : rows.map(row => (
            <SupplierCard key={row.id} row={row} saved={saved[row.id] ?? row}
              saving={!!saving[row.id]} error={errors[row.id]}
              onChange={update} onSave={() => save(row)} />
          ))}

        {!loading && rows.length > 0 && (
          <p className="text-xs text-slate-400 px-1 leading-relaxed">
            The reminder arrives at the set time (up to a few minutes late). It is skipped for a supplier once
            you have already sent that supplier's order on the same day.
          </p>
        )}
      </div>
      <AdminBottomNav />
    </div>
  )
}
