import { useEffect, useState } from 'react'
import { getMorning } from '../services/reminderService'
import { greeting, cheer } from '../utils/greeting'

// Top of the admin and super admin dashboards: greeting + quote of the day.
export default function QuoteHero({ name }) {
  const [quote, setQuote] = useState(null)
  const [failed, setFailed] = useState(false)
  const [tamil] = greeting()

  useEffect(() => { getMorning().then(d => setQuote(d.quote)).catch(() => setFailed(true)) }, [])

  return (
    <section data-testid="quote-hero" aria-label="Quote of the day"
      className="relative overflow-hidden rounded-3xl shadow-lg px-5 pt-5 pb-6 mb-6 text-white"
      style={{ background: 'linear-gradient(165deg,#3B1D5E 0%,#7A2A5C 52%,#B8433F 100%)' }}>
      <div className="absolute -right-24 -bottom-28 w-64 h-64 rounded-full sp-hero-sun" aria-hidden="true"
        style={{ background: 'radial-gradient(circle,rgba(255,196,92,.6) 0%,rgba(255,160,70,.28) 45%,rgba(255,160,70,0) 70%)' }} />
      <div className="relative">
        <p className="text-xs text-white/75">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <p className="text-xl font-bold mt-1 leading-snug">{tamil}, {name}!</p>

        {!failed && (
          <div className="mt-4 min-h-[132px]">
            {quote && (
              <div className="sp-hero-in">
                {quote.verse && <p lang="ta" className="text-[15px] font-medium text-amber-200 leading-loose whitespace-pre-line mb-2">{quote.verse}</p>}
                <p className="text-lg font-semibold leading-snug">{quote.meaning}</p>
                <p className="text-xs text-white/75 mt-2">{quote.source}</p>
              </div>
            )}
          </div>
        )}
        <p className="text-sm font-medium text-amber-100 mt-4">💛 {cheer()}</p>
      </div>
    </section>
  )
}
