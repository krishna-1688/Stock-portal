import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/authContext'
import { getMorning } from '../../services/reminderService'

function greeting() {
  const h = new Date().getHours()
  if (h < 12) return ['காலை வணக்கம்', 'Good morning']
  if (h < 16) return ['மதிய வணக்கம்', 'Good afternoon']
  return ['மாலை வணக்கம்', 'Good evening']
}

// Opened from the good-morning notification.
export default function Morning() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [quote, setQuote] = useState(null)
  const [error, setError] = useState('')
  const [tamil, english] = greeting()

  useEffect(() => { getMorning().then(d => setQuote(d.quote)).catch(e => setError(e.message)) }, [])

  const home = user?.role === 'super_admin' ? '/super/dashboard' : '/admin/dashboard'

  return (
    <div className="min-h-screen relative overflow-hidden flex flex-col"
      style={{ background: 'linear-gradient(180deg,#3B1D5E 0%,#A23B5C 34%,#F0803C 66%,#FFD27A 100%)' }}>
      <div className="absolute left-1/2 -translate-x-1/2 bottom-[-150px] w-[420px] h-[420px] rounded-full sp-sunrise" aria-hidden="true"
        style={{ background: 'radial-gradient(circle,#FFF6D6 0%,#FFE08A 38%,rgba(255,214,122,0) 70%)' }} />
      <div className="relative max-w-lg w-full mx-auto px-6 pt-14 pb-8 flex-1 flex flex-col">
        <p className="text-white/80 text-sm">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1 className="text-white text-3xl font-bold leading-snug mt-1">{tamil},<br />{user?.name}!</h1>
        <p className="text-white/90 text-base mt-1">{english}. This day is yours.</p>

        <div className="flex-1 flex items-center py-8">
          <div className="w-full rounded-3xl bg-white/95 shadow-xl px-6 py-7 min-h-[180px]">
            {error ? <p className="text-sm text-red-700">{error}</p> : quote && (
              <>
                {quote.verse && <p className="text-lg font-semibold text-[#6B1F3F] leading-loose whitespace-pre-line mb-4" lang="ta">{quote.verse}</p>}
                <p className={`text-slate-800 leading-relaxed ${quote.verse ? 'text-base' : 'text-xl font-semibold'}`}>{quote.meaning}</p>
                <p className="text-sm text-slate-500 mt-4">{quote.source}</p>
              </>
            )}
          </div>
        </div>

        <button onClick={() => navigate(home)}
          className="w-full py-3.5 rounded-2xl bg-[#3B1D5E] text-white font-semibold active:scale-[0.98] transition-transform">
          Start the day
        </button>
      </div>
    </div>
  )
}
