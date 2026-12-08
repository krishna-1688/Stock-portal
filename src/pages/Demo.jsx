import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/authContext'
import { useTour, hasSeenGuide } from '../tour/tourContext'
import Alert from '../components/ui/alert'

// Public demo shop "Demo Mart" (db/005). Shared by everyone, resets nightly.
const DEMO_PASSWORD = 'demo1234'

const ROLES = [
  {
    username: 'demo_staff',
    title: 'Staff',
    tag: 'Counts the shelf',
    points: ['Open an agency and count its stock', 'Saves a draft if they get interrupted', 'See their past counts'],
    color: '#2563EB',
    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />,
  },
  {
    username: 'demo_admin',
    title: 'Owner / Manager',
    tag: 'Sends orders on WhatsApp',
    points: ['See the stock your staff counted', 'Choose how much to order', 'Send the order on WhatsApp in one tap'],
    color: '#1B5E37',
    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.86 9.86 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />,
  },
  {
    username: 'demo_super',
    title: 'Shop setup',
    tag: 'Products, agencies & staff',
    points: ['Add agencies and products (bulk add too)', 'Create staff logins', 'See every WhatsApp order sent'],
    color: '#7C3AED',
    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065zM15 12a3 3 0 11-6 0 3 3 0 016 0z" />,
  },
]

const STEPS = [
  ['1', 'Staff count', 'the stock on the shelf'],
  ['2', 'You see it', 'on your phone, anywhere'],
  ['3', 'You order', 'on WhatsApp in one tap'],
]

export default function Demo() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const tour = useTour()
  const [params] = useSearchParams()
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')
  const autostarted = useRef(false)

  // The guide is the default: /demo opens it with a welcome card, unless this device has already
  // exited it. /demo?tour=1 (the link in the video) always opens it; /demo?explore=1 never does.
  const exploring = !!params.get('explore')
  useEffect(() => {
    if (autostarted.current || tour.active || exploring) return
    autostarted.current = true
    if (params.get('tour') || !hasSeenGuide()) tour.start('staff', {}, { welcome: true })
  }, [params, tour, exploring])

  // "Explore all features" lands on the list of roles and what each can do.
  useEffect(() => {
    if (exploring) setTimeout(() => document.getElementById('explore')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150)
  }, [exploring])

  const enter = async (username) => {
    setBusy(username); setError('')
    tour.stop()
    try {
      const user = await login(username, DEMO_PASSWORD)
      if (user.role === 'super_admin') navigate('/super/dashboard')
      else if (user.role === 'admin') navigate('/admin/dashboard')
      else navigate('/staff/agencies')
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <div style={{ background: 'linear-gradient(160deg, #0F1A12 0%, #1B5E37 100%)' }}>
        <div className="max-w-lg lg:max-w-4xl mx-auto px-6 pt-12 pb-24 text-center">
          <img src="/favicon.svg" alt="" className="w-14 h-14 rounded-2xl mx-auto mb-5 ring-1 ring-white/20" />
          <h1 className="text-[26px] sm:text-3xl font-semibold text-white leading-tight">See how Stock Portal works</h1>
          <p className="text-white/70 text-[15px] sm:text-base mt-3 max-w-md mx-auto leading-relaxed">
            A real demo shop with agencies and products. We'll show you every tap, on your own phone.
          </p>

          <button onClick={() => tour.start('staff', {}, { skipIntro: true })} disabled={!!busy}
            className="mt-7 w-full max-w-sm mx-auto flex items-center justify-center gap-3 bg-lime-300 hover:bg-lime-200 text-slate-900 py-4 rounded-2xl text-base font-semibold shadow-xl shadow-black/20 active:scale-[0.98] transition-all">
            <span className="w-8 h-8 rounded-full bg-slate-900 text-lime-300 flex items-center justify-center">
              <svg className="w-4 h-4 ml-0.5" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
            </span>
            Show me how it works
          </button>
          <p className="text-white/50 text-xs mt-2.5">Guided · about 2 minutes · no sign-up</p>

          <div className="mt-8 grid grid-cols-3 gap-2 max-w-md mx-auto text-left">
            {STEPS.map(([n, a, b]) => (
              <div key={n} className="bg-white/10 rounded-2xl px-3 py-3">
                <span className="w-6 h-6 rounded-full bg-lime-300 text-slate-900 text-xs font-bold flex items-center justify-center">{n}</span>
                <p className="text-white text-sm font-semibold mt-2 leading-tight">{a}</p>
                <p className="text-white/60 text-xs mt-0.5 leading-snug">{b}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-lg lg:max-w-4xl mx-auto px-4 -mt-12 pb-12">
        {error && <div className="mb-4"><Alert type="error" message={error} /></div>}
        <p id="explore" className="text-xs font-semibold text-white/80 uppercase tracking-widest mb-3 px-1 relative scroll-mt-4">Or explore all features yourself</p>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {ROLES.map((r) => (
            <div key={r.username} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 flex flex-col relative overflow-hidden">
              <div className="absolute left-0 top-0 bottom-0 w-1" style={{ background: r.color }} />
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: r.color + '15', color: r.color }}>
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>{r.icon}</svg>
                </div>
                <div>
                  <p className="text-base font-semibold text-slate-900">{r.title}</p>
                  <p className="text-xs text-slate-500">{r.tag}</p>
                </div>
              </div>
              <ul className="mt-4 flex flex-col gap-2 flex-1">
                {r.points.map((p) => (
                  <li key={p} className="flex gap-2 text-sm text-slate-600">
                    <svg className="w-4 h-4 mt-0.5 shrink-0 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                    {p}
                  </li>
                ))}
              </ul>
              <button onClick={() => enter(r.username)} disabled={!!busy}
                className="mt-5 w-full flex items-center justify-center gap-2 bg-slate-100 hover:bg-slate-200 text-slate-800 py-3 rounded-xl text-sm font-medium transition-all active:scale-[0.98] disabled:opacity-60">
                {busy === r.username
                  ? <div className="w-4 h-4 border-2 border-slate-500 border-t-transparent rounded-full animate-spin" />
                  : <>Open as {r.title} <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg></>}
              </button>
              <p className="text-[11px] text-slate-400 text-center mt-2 font-mono">{r.username} · {DEMO_PASSWORD}</p>
            </div>
          ))}
        </div>

        <div className="mt-6 bg-white rounded-2xl border border-slate-100 px-4 py-3.5 flex gap-3 items-start">
          <svg className="w-4 h-4 mt-0.5 text-amber-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          <p className="text-xs text-slate-500 leading-relaxed">
            Everyone shares this demo and it resets every night, so please don't enter real shop data.
            When you send an order, you can get it on your own WhatsApp. We never save your number.
            Works best on a phone; it can be installed like an app from the browser menu.
          </p>
        </div>

        <p className="text-center text-sm text-slate-500 mt-6">
          Have a shop account?{' '}
          <button onClick={() => navigate('/login')} className="font-medium text-brand-600 hover:underline">Sign in to your shop</button>
        </p>
      </div>
    </div>
  )
}
