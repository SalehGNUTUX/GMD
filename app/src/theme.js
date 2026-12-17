import { readSettings } from './settings'

/** داكنٌ أصلاً، وفاتحٌ، وتابعٌ للنظام. والألوانُ كلُّها في `index.css` متغيّراتٌ تتبدّلُ بـ`data-theme`. */
export const THEMES = ['dark', 'light', 'auto']
const system = window.matchMedia('(prefers-color-scheme: light)')

export const readTheme = () => (THEMES.includes(readSettings().theme) ? readSettings().theme : 'dark')

function apply() {
  const theme = readTheme()
  document.documentElement.setAttribute('data-theme', theme === 'auto' ? (system.matches ? 'light' : 'dark') : theme)
}

export function setTheme(theme) {
  localStorage.setItem('gmd-settings', JSON.stringify({ ...readSettings(), theme }))
  apply()
}

/** ويتبعُها ما فُتِحَ من نوافذَ مصغَّرة: التخزينُ واحدٌ ويُعلِمُ غيرَ من كتب. */
export function startTheme() {
  apply()
  system.addEventListener('change', apply)
  window.addEventListener('storage', e => { if (e.key === 'gmd-settings') apply() })
}
