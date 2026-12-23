// [Tamil, English] greeting for the time of day.
export function greeting(date = new Date()) {
  const h = date.getHours()
  if (h < 12) return ['காலை வணக்கம்', 'Good morning']
  if (h < 16) return ['மதிய வணக்கம்', 'Good afternoon']
  return ['மாலை வணக்கம்', 'Good evening']
}

// One line of encouragement per weekday, Sunday first.
const CHEERS = [
  'Smile. You make this place better.',
  'A fresh week. You are ready for it.',
  'You have handled harder days than this.',
  'Trust yourself. You know this work.',
  'Your effort is building something good.',
  'Finish strong. You have earned it.',
  'The people you love are proud of you.',
]
export const cheer = (date = new Date()) => CHEERS[date.getDay()]
