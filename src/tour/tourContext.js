import { createContext, useContext } from 'react'

// Guided demo tour state. Only ever active inside the public demo shop.
export const TourContext = createContext({ active: false, tour: null, setTour: () => {}, start: () => {}, stop: () => {} })
export const useTour = () => useContext(TourContext)

// Remembered on this device once someone exits or explores, so /demo stops opening the guide by itself.
const SEEN_KEY = 'stock_portal_demo_guide_seen'
export const hasSeenGuide = () => { try { return localStorage.getItem(SEEN_KEY) === '1' } catch { return false } }
export const markGuideSeen = () => { try { localStorage.setItem(SEEN_KEY, '1') } catch { /* private mode */ } }

// Which chapter fits the role someone is exploring as (used by the "Show me how" button).
export const chapterForRole = role => (role === 'super_admin' ? 'setup' : role === 'admin' ? 'owner' : 'staff')
