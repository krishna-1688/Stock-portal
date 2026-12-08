// Turns a country code and a typed phone number into WhatsApp's format (digits only, with country
// code), or null when it doesn't look like a real mobile number.
export function cleanNumber(code, number) {
  const cc = String(code).replace(/\D/g, '')
  const n = String(number).replace(/\D/g, '').replace(/^0+/, '')
  if (!cc) return null
  if (cc === '91') return /^[6-9]\d{9}$/.test(n) ? cc + n : null
  return n.length >= 6 && n.length <= 14 ? cc + n : null
}
