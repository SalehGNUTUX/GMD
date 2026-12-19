import React, { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Minimize2, Plus, X, Tv } from 'lucide-react'
import ShrinkPicker, { shrinkOf, shrinkValid } from './ShrinkPicker'
import SavePath from './SavePath'
import { JobList } from './JobCard'
import { baseName } from '../library'
import { useDirs } from '../hooks'
import { categoryOf, extOf } from '../fileKinds'

/** تقليصُ ملفّاتٍ موجودة، أو جعلُها تعملُ على كلِّ جهازٍ بلا تقليص. الأصلُ لا يُمَسّ. */
export default function Shrink({ setCurrentView, handleRunCommand, jobs }) {
  const { t } = useTranslation()
  const dirs = useDirs()
  const [files, setFiles] = useState([])
  const [mode, setMode] = useState('shrink')
  const [level, setLevel] = useState({ level: 'medium', sizeMB: '', hevc: false })
  const [savePath, setSavePath] = useState('')
  const audio = files.length > 0 && files.every(f => categoryOf(extOf(f)) === 'audio')

  const add = async () => {
    const list = await window.electronAPI.selectMultipleFiles()
    if (list?.length) setFiles(f => [...new Set([...f, ...list])])
  }
  const run = () => {
    const want = mode === 'tv' ? { compat: true } : { shrink: shrinkOf(level) }
    const suffix = mode === 'tv' ? '_tv' : level.level === 'size' ? `_${level.sizeMB}MB` : '_small'
    const dest = savePath || dirs[audio ? 'audio' : 'video'].path
    handleRunCommand(files.map(file => ({ op: 'finish', file, dest, want, suffix })),
      files.length === 1 ? baseName(files[0]) : t('menu.shrink'), dest, { kind: 'local-shrink' })
    setFiles([]); setSavePath('')
  }
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 mb-8">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-600 to-yellow-500 flex items-center justify-center"><Minimize2 className="w-5 h-5 text-white" /></div>
        <h2 className="text-2xl font-bold">{t('menu.shrink')}</h2>
      </div>
      <div className="glass-panel p-6 space-y-3">
        <button onClick={add} className="w-full flex items-center justify-center gap-2 p-4 rounded-xl border-2 border-dashed border-dark-600 hover:border-gmd-400 text-dark-200"><Plus className="w-5 h-5" />{t('convert.addFiles')}</button>
        {files.map(f => (
          <div key={f} className="flex items-center gap-3 p-2.5 rounded-lg bg-dark-800/60 border border-dark-700">
            <span dir="auto" className="flex-1 text-sm truncate">{baseName(f)}</span>
            <button onClick={() => setFiles(l => l.filter(x => x !== f))} aria-label={t('files.forget')} className="text-dark-400 hover:text-red-400"><X className="w-4 h-4" /></button>
          </div>
        ))}
      </div>
      <div className="glass-panel p-6 space-y-4">
        <div className="flex gap-2">
          {[['shrink', Minimize2], ['tv', Tv]].map(([id, Icon]) => (
            <button key={id} onClick={() => setMode(id)} title={t(`shrink.${id}ModeTip`)}
              className={`flex-1 py-2.5 rounded-xl border text-sm font-medium flex items-center justify-center gap-2 ${mode === id ? 'border-gmd-500 bg-gmd-900/30 text-gmd-100' : 'border-dark-600 bg-dark-800/50 text-dark-300'}`}>
              <Icon className="w-4 h-4" />{t(`shrink.${id}Mode`)}
            </button>
          ))}
        </div>
        {mode === 'shrink' ? <ShrinkPicker value={level} onChange={setLevel} audio={audio} /> : <p className="text-sm text-dark-300">{t('shrink.tvModeTip')}</p>}
      </div>
      <SavePath type={audio ? 'audio' : 'video'} value={savePath} onChange={setSavePath} />
      <div className="flex gap-3">
        <button onClick={() => setCurrentView('menu')} className="btn-secondary flex-1">{t('common.back')}</button>
        <button onClick={run} disabled={!files.length || !dirs || (mode === 'shrink' && !shrinkValid(level))} className="btn-primary flex-1">{t('common.run')}</button>
      </div>
      <JobList jobs={jobs} />
    </div>
  )
}
