import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { TourContext, markGuideSeen } from './tourContext'

// The guide's screens are loaded only when someone starts it, so real shops never download them.
const TourRunner = lazy(() => import('./TourRunner.jsx'))
const KEY = 'stock_portal_demo_tour'

const load = () => { try { return JSON.parse(sessionStorage.getItem(KEY)) } catch { return null } }

export default function TourProvider({ children }) {
  const [tour, setTour] = useState(load)

  // Keep progress for this tab, so a refresh picks up where the visitor left off.
  useEffect(() => {
    try { if (tour) sessionStorage.setItem(KEY, JSON.stringify(tour)); else sessionStorage.removeItem(KEY) } catch { /* private mode */ }
  }, [tour])

  // welcome: show the "See how it works" card first (the default when /demo opens).
  // skipIntro: go straight to the first step after switching phone.
  const start = useCallback((chapter = 'staff', ctx = {}, { welcome = false, skipIntro = false } = {}) =>
    setTour({ chapter, idx: 0, phase: welcome ? 'welcome' : 'boot', skipIntro, ctx }), [])
  const stop = useCallback(() => { markGuideSeen(); setTour(null) }, [])
  const value = useMemo(() => ({ active: !!tour, tour, setTour, start, stop }), [tour, start, stop])

  return (
    <TourContext.Provider value={value}>
      {children}
      {tour && <Suspense fallback={null}><TourRunner /></Suspense>}
    </TourContext.Provider>
  )
}
