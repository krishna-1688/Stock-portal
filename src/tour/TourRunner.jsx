import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/authContext'
import { useTour } from './tourContext'
import { CHAPTERS, SALES_WHATSAPP, salesLink } from './chapters'

const Z = 9000          // above the app's own sheets and modals (z-50/60)
const PAD = 8           // space between the element and the highlighted box
const DEMO_PASSWORD = 'demo1234'

const resolve = (v, ...args) => (typeof v === 'function' ? v(...args) : v)
const isVisible = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 }

function findTarget(step, ctx) {
  const selectors = [resolve(step.target, ctx)].flat().filter(Boolean)
  for (const s of selectors) {
    const el = [...document.querySelectorAll(s)].find(isVisible)
    if (el) return el
  }
  return null
}

function scrollIntoViewIfNeeded(el) {
  const r = el.getBoundingClientRect()
  const vh = window.innerHeight
  // leave room for the instruction card at the top or bottom
  if (r.top < 90 || r.bottom > vh - 220) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
}

export default function TourRunner() {
  const { tour, setTour, stop } = useTour()
  const { user, login, logout } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()

  const chapter = CHAPTERS[tour.chapter] ?? CHAPTERS.staff
  const ctx = tour.ctx ?? {}
  const step = tour.phase === 'step' ? chapter.steps[tour.idx] : null

  const [el, setEl] = useState(null)
  const [rect, setRect] = useState(null)
  const [missing, setMissing] = useState(false)
  const [done, setDone] = useState(false)
  const [shake, setShake] = useState({ key: null, n: 0 })
  const completing = useRef(false)
  const booting = useRef(null)

  const patchCtx = useCallback(patch => {
    if (patch) setTour(t => (t ? { ...t, ctx: { ...t.ctx, ...patch } } : t))
  }, [setTour])

  // ── switching phone (role) and opening the chapter's first page ──────────────
  useEffect(() => {
    if (tour.phase !== 'boot') { booting.current = null; return }
    const key = `${tour.chapter}`
    if (booting.current === key) return
    booting.current = key
    ;(async () => {
      try {
        if (user?.username !== chapter.user) {
          if (user) await logout()
          await login(chapter.user, DEMO_PASSWORD)
        }
        navigate(chapter.start)
        // only move on from 'boot' once, even if this effect ran twice
        setTour(t => (t?.phase === 'boot' ? { ...t, phase: t.skipIntro ? 'step' : 'intro', skipIntro: false } : t))
      } catch (e) {
        setTour(t => (t?.phase === 'boot' ? { ...t, phase: 'error', error: e.message } : t))
      }
    })()
  }, [tour.phase, tour.chapter, chapter, user, login, logout, navigate, setTour])

  // ── finishing a step ──────────────────────────────────────────────────────────
  const complete = useCallback((patch, delay) => {
    if (completing.current) return
    completing.current = true
    setDone(true)
    setTimeout(() => {
      setDone(false)
      completing.current = false
      setTour(t => {
        if (!t) return t
        const ch = CHAPTERS[t.chapter]
        const next = t.idx + 1
        const nextCtx = { ...t.ctx, ...(patch || {}) }
        return next < ch.steps.length ? { ...t, idx: next, ctx: nextCtx } : { ...t, phase: 'outro', ctx: nextCtx }
      })
    }, delay ?? step?.after ?? 600)
  }, [setTour, step])

  const stepKey = step ? `${tour.chapter}:${tour.idx}` : null
  const onPage = !!step && (step.at.test(pathname) || (step.wait.type === 'route' && step.wait.test.test(pathname)))

  // ── each new screen starts at the top (the app keeps the old scroll position otherwise) ──
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])

  // ── find the element to highlight (it may appear a moment after the page opens) ──
  useEffect(() => {
    setEl(null); setRect(null); setMissing(false)
    if (!step || step.hidden || !step.at.test(pathname)) return
    let current = null
    let scrolled = false
    const t0 = Date.now()
    const iv = setInterval(() => {
      const found = findTarget(step, ctx)
      if (found !== current) {
        current = found
        setEl(found)
        if (found && !scrolled) { scrolled = true; scrollIntoViewIfNeeded(found) }
      }
      setMissing(!found && Date.now() - t0 > 5000)
    }, 150)
    return () => clearInterval(iv)
    // ctx is read once per step on purpose
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey, pathname])

  // ── follow the element as the page scrolls or animates ──────────────────────
  useEffect(() => {
    if (!el) return
    let raf
    let last = ''
    const loop = () => {
      const r = el.getBoundingClientRect()
      const key = [r.left, r.top, r.width, r.height].map(Math.round).join()
      if (key !== last) { last = key; setRect({ x: r.left, y: r.top, w: r.width, h: r.height }) }
      raf = requestAnimationFrame(loop)
    }
    loop()
    return () => cancelAnimationFrame(raf)
  }, [el])

  // ── waiting for the visitor to do the real thing ─────────────────────────────
  useEffect(() => {
    if (!step || !el) return
    const onClick = ev => {
      if (!el.contains(ev.target)) return
      const patch = step.capture?.(el)
      if (step.wait.type === 'click') complete(patch)
      else patchCtx(patch)
    }
    window.addEventListener('click', onClick, true)
    return () => window.removeEventListener('click', onClick, true)
  }, [step, el, complete, patchCtx])

  // A 'route' step is done when the visitor moves from the step's own screen to the next one.
  // (Arming on the step's screen first stops Back from bouncing straight forward again.)
  const armed = useRef(null)
  useEffect(() => { armed.current = null }, [stepKey]) // every visit to a step starts unarmed
  useEffect(() => {
    if (step?.wait.type !== 'route') return
    if (step.at.test(pathname)) armed.current = stepKey
    else if (armed.current === stepKey && step.wait.test.test(pathname)) complete()
  }, [step, stepKey, pathname, complete])

  const changeStart = useRef({})
  useEffect(() => {
    if (step?.wait.type !== 'change' || !el) return
    if (!(stepKey in changeStart.current)) changeStart.current = { [stepKey]: step.wait.read() }
    const start = changeStart.current[stepKey]
    let last = step.wait.read()
    let changedAt = last !== start ? Date.now() : 0
    const iv = setInterval(() => {
      const v = step.wait.read()
      if (v !== last) { last = v; changedAt = Date.now() }
      if (v !== start && Number(v) > 0 && changedAt && Date.now() - changedAt > step.wait.debounce) {
        clearInterval(iv)
        complete()
      }
    }, 150)
    return () => clearInterval(iv)
  }, [step, el, stepKey, complete])

  useEffect(() => {
    if (step?.wait.type !== 'event') return
    const onDone = ev => complete(step.captureEvent?.(ev), 0)
    const onBack = () => setTour(t => (t ? { ...t, idx: Math.max(0, t.idx - 1) } : t))
    step.wait.names.forEach(n => window.addEventListener(n, onDone))
    if (step.wait.back) window.addEventListener(step.wait.back, onBack)
    return () => {
      step.wait.names.forEach(n => window.removeEventListener(n, onDone))
      if (step.wait.back) window.removeEventListener(step.wait.back, onBack)
    }
  }, [step, complete, setTour])

  // ── buttons ──────────────────────────────────────────────────────────────────
  const goChapter = id => setTour(t => ({ chapter: id, idx: 0, phase: 'boot', ctx: t?.ctx ?? {} }))
  const explore = () => { stop(); navigate('/demo?explore=1') }
  const runAction = action => {
    if (action === 'exit') return stop()
    if (action === 'explore') return explore()
    if (action === 'sales') { window.open(salesLink(), '_blank', 'noopener'); return }
    if (action.startsWith('chapter:')) goChapter(action.slice(8))
  }
  const back = () => {
    const prev = chapter.steps[tour.idx - 1]
    if (!prev) return
    if (!prev.at.test(pathname) && prev.go) navigate(resolve(prev.go, ctx))
    setTour(t => ({ ...t, idx: t.idx - 1 }))
  }
  const next = () => {
    if (step?.wait.then) navigate(step.wait.then)
    complete(null, 150)
  }
  const nudge = () => setShake(s => ({ key: stepKey, n: s.key === stepKey ? s.n + 1 : 1 }))
  const shaking = shake.key === stepKey ? shake.n : 0

  // ── drawing ──────────────────────────────────────────────────────────────────
  if (tour.phase === 'welcome') {
    return <CenterCard icon="▶" kicker="Guided demo · about 2 minutes" title="See how Stock Portal works"
      text="First you count stock as your staff. Then you order on WhatsApp as the owner. We'll show you every tap."
      actions={[
        { label: 'Start the guide', primary: true, onClick: () => setTour(t => ({ ...t, phase: 'boot', skipIntro: true })) },
        { label: 'Explore all features', onClick: explore },
        { label: 'Exit guide', onClick: stop },
      ]} />
  }
  if (tour.phase === 'boot') {
    return <CenterCard kicker={chapter.label} title={`Opening the ${chapter.id === 'staff' ? "staff's" : "owner's"} phone…`} busy />
  }
  if (tour.phase === 'error') {
    return <CenterCard icon="!" title="The demo is busy" text={`Please try again in a moment. (${tour.error})`}
      actions={[{ label: 'Try again', primary: true, onClick: () => goChapter(tour.chapter) }, { label: 'Close', onClick: stop }]} />
  }
  if (tour.phase === 'intro') {
    const i = chapter.intro
    return <CenterCard icon={chapter.id === 'staff' ? '1' : chapter.id === 'owner' ? '2' : '⚙'} kicker={i.kicker} title={i.title} text={resolve(i.text, ctx)}
      actions={[
        { label: i.button, primary: true, onClick: () => setTour(t => ({ ...t, phase: 'step', idx: 0 })) },
        { label: 'Explore all features', onClick: explore },
        { label: 'Exit guide', onClick: stop },
      ]} />
  }
  if (tour.phase === 'outro') {
    const o = chapter.outro
    const actions = o.actions.filter(a => a.go !== 'sales' || SALES_WHATSAPP)
      .map((a, i) => ({ label: a.label, primary: i === 0, onClick: () => runAction(a.go) }))
    return <CenterCard icon={o.icon} kicker={`${chapter.label} · done`} title={o.title} text={resolve(o.text, ctx)} actions={actions} celebrate />
  }
  if (!step || step.hidden) return null

  const vw = window.innerWidth
  const vh = window.innerHeight
  const hole = rect && onPage && step.at.test(pathname)
    ? { x: rect.x - PAD, y: rect.y - PAD, w: rect.w + PAD * 2, h: rect.h + PAD * 2 }
    : null
  const cardOnTop = hole ? hole.y + hole.h / 2 > vh * 0.5 : false
  const total = chapter.steps.filter(s => !s.hidden).length
  const title = resolve(step.title, ctx, el)
  const text = resolve(step.text, ctx, el)

  return (
    <>
      {/* dimmed page with a window cut out around the element */}
      <svg className="fixed inset-0 w-full h-full pointer-events-none" style={{ zIndex: Z }} aria-hidden="true">
        <defs>
          <mask id="sp-tour-hole">
            <rect width="100%" height="100%" fill="white" />
            {hole && <rect x={hole.x} y={hole.y} width={hole.w} height={hole.h} rx="14" fill="black" />}
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgba(2,6,23,0.66)" mask="url(#sp-tour-hole)" />
      </svg>

      {/* taps outside the highlighted element are held back, so nobody gets lost */}
      {hole ? (
        <>
          <Blocker style={{ left: 0, top: 0, width: vw, height: Math.max(0, hole.y) }} onTap={nudge} />
          <Blocker style={{ left: 0, top: hole.y + hole.h, width: vw, height: Math.max(0, vh - hole.y - hole.h) }} onTap={nudge} />
          <Blocker style={{ left: 0, top: hole.y, width: Math.max(0, hole.x), height: hole.h }} onTap={nudge} />
          <Blocker style={{ left: hole.x + hole.w, top: hole.y, width: Math.max(0, vw - hole.x - hole.w), height: hole.h }} onTap={nudge} />
          <div className="fixed pointer-events-none rounded-[14px] sp-tour-ring" aria-hidden="true"
            style={{ zIndex: Z + 1, left: hole.x, top: hole.y, width: hole.w, height: hole.h, border: `3px solid ${done ? '#22c55e' : '#bef264'}` }} />
          {!done && step.wait.type !== 'next' && <Arrow hole={hole} up={!cardOnTop} />}
        </>
      ) : (
        <Blocker style={{ inset: 0 }} onTap={nudge} />
      )}

      {/* the instruction card */}
      <div className={`fixed left-0 right-0 px-3 ${cardOnTop ? 'top-0 pt-3' : 'bottom-0'}`}
        style={{ zIndex: Z + 3, paddingBottom: cardOnTop ? undefined : 'max(12px, env(safe-area-inset-bottom))' }}>
        <div key={`${stepKey}-${shaking}`} role="dialog" aria-live="polite" aria-label="Guide"
          className={`max-w-md mx-auto bg-white rounded-3xl shadow-2xl ring-1 ring-black/5 p-4 ${shaking ? 'sp-tour-shake' : 'sp-tour-in'}`}>
          <div className="flex items-center gap-2 mb-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-brand-700 bg-brand-50 border border-brand-100 px-2 py-0.5 rounded-full">
              {chapter.label} · Step {Math.min(tour.idx + 1, total)} of {total}
            </span>
            <div className="flex gap-1">
              {Array.from({ length: total }).map((_, i) => (
                <span key={i} className={`h-1.5 rounded-full transition-all ${i < tour.idx ? 'w-1.5 bg-brand-500' : i === tour.idx ? 'w-4 bg-brand-600' : 'w-1.5 bg-slate-200'}`} />
              ))}
            </div>
            <button onClick={stop}
              className="ml-auto -mr-1 shrink-0 text-xs font-semibold text-slate-500 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-full px-3 py-1.5">
              Exit guide
            </button>
          </div>

          {!onPage ? (
            <>
              <p className="text-lg font-semibold text-slate-900 leading-snug">Let's go back to the guide</p>
              <p className="text-[15px] text-slate-600 mt-1">You moved to another screen. Tap Continue to pick up where you left off.</p>
            </>
          ) : done ? (
            <p className="text-lg font-semibold text-brand-600 leading-snug flex items-center gap-2 py-1">
              <span className="w-7 h-7 rounded-full bg-brand-600 text-white flex items-center justify-center text-sm">✓</span> Done!
            </p>
          ) : (
            <>
              <p className="text-lg font-semibold text-slate-900 leading-snug">{title}</p>
              <p className="text-[15px] text-slate-600 mt-1 leading-relaxed">
                {missing ? "This screen looks different right now (other people use this demo too). Tap Skip step to carry on." : text}
              </p>
            </>
          )}

          <div className="flex items-center gap-1 mt-3 -ml-2">
            {tour.idx > 0 && !step.noBack && onPage && !done && (
              <button onClick={back} className="text-sm font-medium text-slate-500 hover:text-slate-700 px-2 py-2">← Back</button>
            )}
            {!done && (
              <button onClick={explore} className="text-sm font-medium text-brand-600 hover:text-brand-700 px-2 py-2">Explore all features</button>
            )}
            <div className="ml-auto flex gap-2">
              {!onPage && (
                <button onClick={() => navigate(resolve(step.go, ctx) ?? chapter.start)}
                  className="px-5 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-semibold">Continue</button>
              )}
              {onPage && missing && !done && (
                <button onClick={next} className="px-5 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-sm font-semibold">Skip step</button>
              )}
              {onPage && step.wait.type === 'next' && !done && (
                <button onClick={next} className="px-5 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-semibold">{step.wait.label ?? 'Next'}</button>
              )}
              {onPage && step.wait.type !== 'next' && !missing && !done && (
                <span className="text-xs font-medium text-slate-400 flex items-center gap-1.5 py-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-lime-400 sp-tour-blink" /> Your turn
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

function Blocker({ style, onTap }) {
  return <div className="fixed" style={{ zIndex: Z + 2, ...style }} onClick={onTap} aria-hidden="true" />
}

// A big bouncing arrow pointing at the highlighted element.
function Arrow({ hole, up }) {
  const size = 46
  const vw = window.innerWidth
  const left = Math.min(vw - size - 8, Math.max(8, hole.x + hole.w / 2 - size / 2))
  const top = up ? hole.y + hole.h + 6 : hole.y - size - 6
  return (
    <div className="fixed pointer-events-none" style={{ zIndex: Z + 2, left, top, width: size, height: size }} aria-hidden="true">
      <div className={up ? 'sp-tour-bob-up' : 'sp-tour-bob-down'}>
        <svg viewBox="0 0 48 48" width={size} height={size} style={{ transform: up ? 'rotate(180deg)' : undefined, filter: 'drop-shadow(0 4px 10px rgba(0,0,0,0.45))' }}>
          <path d="M18 4h12v22h10L24 44 8 26h10z" fill="#bef264" stroke="#0f172a" strokeWidth="2.5" strokeLinejoin="round" />
        </svg>
      </div>
    </div>
  )
}

// Full-screen card for the start and end of each chapter.
function CenterCard({ icon, kicker, title, text, actions = [], busy, celebrate }) {
  return (
    <div className="fixed inset-0 flex items-center justify-center p-5" style={{ zIndex: Z + 3, background: 'rgba(2,6,23,0.72)' }}>
      <div role="dialog" aria-live="polite" className="w-full max-w-sm bg-white rounded-3xl shadow-2xl p-6 text-center sp-tour-pop">
        {busy ? (
          <div className="w-12 h-12 mx-auto mb-4 border-4 border-brand-600 border-t-transparent rounded-full animate-spin" />
        ) : icon && (
          <div className={`w-14 h-14 mx-auto mb-4 rounded-2xl bg-brand-600 text-white text-2xl font-bold flex items-center justify-center ${celebrate ? 'sp-tour-pop' : ''}`}>{icon}</div>
        )}
        {kicker && <p className="text-[11px] font-semibold uppercase tracking-widest text-brand-600">{kicker}</p>}
        <p className="text-xl font-semibold text-slate-900 mt-1 leading-snug">{title}</p>
        {text && <p className="text-[15px] text-slate-600 mt-2 leading-relaxed">{text}</p>}
        {actions.length > 0 && (
          <div className="mt-5 flex flex-col gap-2">
            {actions.map(a => (
              <button key={a.label} onClick={a.onClick}
                className={a.primary
                  ? 'w-full py-3.5 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white font-semibold text-[15px] active:scale-[0.98] transition-all'
                  : 'w-full py-2.5 rounded-2xl text-slate-500 hover:text-slate-700 hover:bg-slate-50 font-medium text-sm'}>
                {a.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
