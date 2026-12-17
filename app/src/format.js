/** أرقامٌ للعين: الأرقامُ المغربيّةُ دائماً، ووحدةٌ لاتينيّةٌ بجانبِها. */
export function bytes(n) {
  if (!n || n < 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++ }
  return `${n.toFixed(i === 0 ? 0 : n < 10 ? 2 : 1)} ${units[i]}`
}

export function clock(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return ''
  const s = Math.max(0, Math.round(seconds))
  const p = n => String(n).padStart(2, '0')
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60)
  return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`
}

export const percentText = p => (p >= 100 ? '100%' : `${(Math.floor(p * 10) / 10).toFixed(1)}%`)

/** تاريخٌ ووقتٌ برقمٍ مغربيّ: 2026-12-17 10:05 */
export function stamp(ms) {
  if (!ms) return ''
  const d = new Date(ms), p = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}
