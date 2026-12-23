import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getMorning, setMorning } from '../services/reminderService'

// Personal switch for the daily good-morning quote. Saves as soon as it is changed.
export default function MorningCard({ phoneOn, isDemo }) {
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => { getMorning().then(setData).catch(() => {}) }, [])
  if (!data) return null

  const save = async (next) => {
    const before = data
    setData({ ...data, ...next }); setError('')
    try { await setMorning(next.time ?? data.time, next.enabled ?? data.enabled) }
    catch (e) { setData(before); setError(e.message) }
  }

  return (
    <div className="rounded-2xl p-4 shadow-sm border border-amber-100 bg-gradient-to-br from-amber-50 to-orange-100" data-testid="morning-card">
      <div className="flex items-center gap-3">
        <span className="text-2xl" aria-hidden="true">🌅</span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-slate-900">Good morning quote</p>
          <p className="text-xs text-slate-600 mt-0.5">A motivating thought to start your day</p>
        </div>
        <button role="switch" aria-checked={data.enabled} aria-label="Good morning quote" onClick={() => save({ enabled: !data.enabled })}
          className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${data.enabled ? 'bg-orange-500' : 'bg-slate-300'}`}>
          <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${data.enabled ? 'translate-x-5' : ''}`} />
        </button>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        {data.enabled ? (
          <label className="flex items-center gap-2 text-xs text-slate-600">
            Every day at
            <input type="time" value={data.time} onChange={e => e.target.value && save({ time: e.target.value })}
              className="px-2.5 py-1.5 rounded-lg border border-amber-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-400" />
          </label>
        ) : <span />}
        <button onClick={() => navigate('/admin/morning')} className="text-xs font-semibold text-orange-800 py-1.5">See today's quote</button>
      </div>
      {data.enabled && !phoneOn && !isDemo && <p className="text-xs text-orange-900 mt-2">Turn on notifications on this phone to receive it.</p>}
      {error && <p className="text-xs text-red-700 mt-2">{error}</p>}
    </div>
  )
}
