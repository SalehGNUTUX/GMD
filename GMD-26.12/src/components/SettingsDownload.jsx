import React, { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCircle, FolderOpen, Puzzle, RotateCcw, ToggleLeft, ToggleRight } from 'lucide-react'
import { CATEGORIES } from '../fileKinds'
import { useDirs } from '../hooks'

export function Toggle({ on, label, tip, onChange }) {
  const Icon = on ? ToggleRight : ToggleLeft
  return (
    <button onClick={() => onChange(!on)} title={tip} role="switch" aria-checked={on}
      className="flex items-center gap-3 w-full p-3 rounded-xl border border-dark-600 bg-dark-800/50 hover:border-gmd-400 text-start">
      <Icon className={`w-7 h-7 flex-shrink-0 ${on ? 'text-gmd-300' : 'text-dark-400'}`} />
      <span className="flex-1"><span className="font-medium">{label}</span>{tip && <span className="block text-xs text-dark-400">{tip}</span>}</span>
    </button>
  )
}

function Slider({ label, tip, value, min, max, onChange }) {
  return (
    <label className="block p-3 rounded-xl border border-dark-600 bg-dark-800/50" title={tip}>
      <span className="flex justify-between"><span className="font-medium">{label}</span><span dir="ltr" className="font-mono text-gmd-100">{value}</span></span>
      <span className="block text-xs text-dark-400 mb-2">{tip}</span>
      <input dir="ltr" type="range" min={min} max={max} value={value} onChange={e => onChange(+e.target.value)} className="w-full accent-[#d64040]" />
    </label>
  )
}

export function DownloadSettings({ prefs, setPrefs }) {
  const { t } = useTranslation()
  const toggle = key => <Toggle key={key} on={prefs[key]} label={t(`prefs.${key}`)} tip={t(`prefs.${key}Tip`)} onChange={v => setPrefs({ [key]: v })} />
  return (
    <div className="mt-3 space-y-3">
      <Slider label={t('prefs.segments')} tip={t('prefs.segmentsTip')} value={prefs.segments} min={1} max={32} onChange={v => setPrefs({ segments: v })} />
      <Slider label={t('prefs.parallel')} tip={t('prefs.parallelTip')} value={prefs.parallel} min={1} max={10} onChange={v => setPrefs({ parallel: v })} />
      {['mini', 'raiseOnDone', 'closeToTray', 'autostart'].map(toggle)}
    </div>
  )
}

/** مجلَّدُ كلِّ نوع، وزرٌّ يُعيدُه إلى أصلِه داخلَ `GMD`. */
export function FolderSettings() {
  const { t } = useTranslation()
  const dirs = useDirs()
  const choose = async type => {
    const dir = await window.electronAPI.selectFolder(dirs[type].path)
    if (dir) window.electronAPI.setDir(type, dir)
  }
  return (
    <div className="mt-3 space-y-2">
      <p className="text-xs text-dark-400">{t('settings.defaultPathsDesc')}</p>
      {dirs && CATEGORIES.map(type => (
        <div key={type} className="flex items-center gap-2 p-2.5 rounded-xl border border-dark-600 bg-dark-800/50">
          <span className="w-28 flex-shrink-0 text-sm">{t(`files.cat_${type}`)}</span>
          <span dir="ltr" className="flex-1 text-xs text-dark-200 break-all text-start">{dirs[type].path}</span>
          {!dirs[type].builtin && <button onClick={() => window.electronAPI.setDir(type, null)} title={t('folder.builtin')} className="p-2 rounded-lg text-dark-300 hover:text-white hover:bg-dark-700"><RotateCcw className="w-4 h-4" /></button>}
          <button onClick={() => choose(type)} title={t('common.chooseFolder')} className="p-2 rounded-lg text-dark-300 hover:text-white hover:bg-dark-700"><FolderOpen className="w-4 h-4" /></button>
        </div>
      ))}
    </div>
  )
}

export function BrowserSettings({ prefs, setPrefs }) {
  const { t } = useTranslation()
  const [list, setList] = useState([])
  useEffect(() => {
    const load = () => window.electronAPI.browsersList().then(setList)
    load()
    const timer = setInterval(load, 5000), off = window.electronAPI.onBrowsersChanged(load)
    return () => { clearInterval(timer); off() }
  }, [])
  return (
    <div className="mt-3 space-y-3">
      <Toggle on={prefs.browserWatch} label={t('prefs.browserWatch')} tip={t('prefs.browserWatchTip')} onChange={v => setPrefs({ browserWatch: v, browserIgnore: [] })} />
      {list.map(b => (
        <div key={b.key} className="flex items-center gap-3 p-3 rounded-xl border border-dark-600 bg-dark-800/50">
          <Puzzle className={`w-5 h-5 ${b.installed ? 'text-emerald-400' : 'text-dark-400'}`} />
          <span className="flex-1">{b.name}<span className="block text-xs text-dark-400">{t(b.installed ? 'browser.has' : b.registered ? 'browser.pending' : 'browser.hasNot')}</span></span>
          {b.registered && <button onClick={() => window.electronAPI.browserRemove(b.key)} title={t('browser.removeTip')} className="text-sm py-2 px-3 text-dark-400 hover:text-white">{t('browser.remove')}</button>}
          {b.installed ? <CheckCircle className="w-5 h-5 text-emerald-400" />
            : <button onClick={() => window.electronAPI.browserSetup(b.key)} className="btn-secondary text-sm py-2 px-3">{t('browser.install')}</button>}
        </div>
      ))}
      {!list.length && <p className="text-sm text-dark-300">{t('browser.none')}</p>}
    </div>
  )
}
