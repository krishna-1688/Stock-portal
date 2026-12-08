import { createContext, useContext } from 'react'

// Guided demo tour state. Only ever active inside the public demo shop.
export const TourContext = createContext({ active: false, tour: null, setTour: () => {}, start: () => {}, stop: () => {} })
export const useTour = () => useContext(TourContext)

// Which chapter fits the role someone is exploring as (used by the "Show me how" button).
export const chapterForRole = role => (role === 'super_admin' ? 'setup' : role === 'admin' ? 'owner' : 'staff')
