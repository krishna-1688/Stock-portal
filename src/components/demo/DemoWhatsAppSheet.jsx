import { useState } from 'react'
import { cleanNumber } from '../../utils/phone'

// Demo shop only: instead of the agency's dummy number, send the order to the visitor's own WhatsApp,
// so they see exactly what an agency receives. The number stays in this component's state: it is
// never saved, logged or sent to our server (WhatsApp opens straight from the phone).

export default function DemoWhatsAppSheet({ open, onSend, onSkip, onClose }) {
  const [code, setCode] = useState('91')
  const [number, setNumber] = useState('')
  const [touched, setTouched] = useState(false)
  if (!open) return null

  const full = cleanNumber(code, number)
  const showError = touched && number.length > 0 && !full

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-slate-900/60" onClick={onClose} />
      <div className="relative bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-lg p-6 shadow-xl" role="dialog" aria-labelledby="demo-wa-title">
        <div className="flex items-start gap-3 mb-4">
          <div className="w-11 h-11 rounded-2xl bg-[#25D366] flex items-center justify-center shrink-0">
            <svg viewBox="0 0 24 24" className="w-6 h-6 fill-white"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 004.74 1.21h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0012.04 2z" /></svg>
          </div>
          <div className="flex-1">
            <h2 id="demo-wa-title" className="text-lg font-semibold text-slate-900 leading-snug">Get this order on your WhatsApp</h2>
            <p className="text-sm text-slate-500 mt-1 leading-relaxed">WhatsApp opens with the order ready. Tap send and it lands in your own chat, just as your agency would get it.</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="w-8 h-8 rounded-xl bg-slate-100 flex items-center justify-center text-slate-500 shrink-0">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5" htmlFor="demo-wa-number">Your WhatsApp number</label>
        <div className={`flex items-center rounded-2xl border-2 bg-white overflow-hidden ${showError ? 'border-red-300' : 'border-slate-200 focus-within:border-[#25D366]'}`}>
          <span className="pl-4 text-slate-400 text-lg">+</span>
          <input aria-label="Country code" inputMode="numeric" value={code} maxLength={3}
            onChange={e => setCode(e.target.value.replace(/\D/g, ''))}
            className="w-11 py-3.5 text-lg font-semibold text-slate-900 focus:outline-none" />
          <span className="w-px h-7 bg-slate-200" />
          <input id="demo-wa-number" type="tel" inputMode="numeric" autoComplete="tel-national" autoFocus
            placeholder="98765 43210" value={number} maxLength={16}
            onChange={e => setNumber(e.target.value.replace(/[^\d ]/g, ''))} onBlur={() => setTouched(true)}
            className="flex-1 min-w-0 px-3 py-3.5 text-lg font-semibold text-slate-900 placeholder-slate-300 focus:outline-none tracking-wide" />
        </div>
        <p className={`text-xs mt-2 ${showError ? 'text-red-500' : 'text-slate-400'}`}>
          {showError ? (code === '91' ? 'Enter your 10-digit mobile number.' : 'Check the number and country code.') : '🔒 We never save your number. It is only used to open WhatsApp on this phone.'}
        </p>

        <button disabled={!full} onClick={() => full && onSend(full)}
          className="mt-5 w-full py-4 rounded-2xl bg-[#25D366] hover:bg-[#20bd5a] disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold text-[15px] flex items-center justify-center gap-2 active:scale-[0.98] transition-all">
          Send to my WhatsApp
        </button>
        <button onClick={onSkip} className="mt-2 w-full py-2.5 rounded-2xl text-sm font-medium text-slate-500 hover:bg-slate-50">
          Skip, finish the demo
        </button>
      </div>
    </div>
  )
}
