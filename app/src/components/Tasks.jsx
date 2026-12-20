import React, { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Activity, XCircle, Trash2, Loader2, CheckCircle, PauseCircle, Layers, Film, Music, FileText, Archive, Image, Package, File, ListChecks, Check, X, Undo2 } from 'lucide-react'
import JobCard from './JobCard'
import ConfirmDialog from './ConfirmDialog'
import { countJobs, groupOf, isLive } from '../hooks'
import { CATEGORIES, typeOfJob } from '../fileKinds'

const GROUPS = [
  { id: 'all', icon: Layers },
  { id: 'running', icon: Loader2 },
  { id: 'done', icon: CheckCircle },
  { id: 'stopped', icon: PauseCircle },
]

const TYPE_ICONS = { all: Layers, video: Film, audio: Music, documents: FileText, archives: Archive, images: Image, packages: Package, other: File }

/** كلُّ المهامِّ: الجاريةُ والمنجزةُ والمتوقّفة، ومنها تُعادُ نافذةُ أيِّ تنزيلٍ أُغلِقت. */
export default function Tasks({ jobs: everything, setCurrentView }) {
  const { t } = useTranslation()
  const [only, setOnly] = useState('all')
  const [type, setType] = useState('all')
  /** المختارُ للحذف، و`null` خارجَ وضعِ التحديد. والجاري لا يُحذَفُ بل يُلغى. */
  const [picked, setPicked] = useState(null)
  /** آخرُ ما أُزيل: يبقى زرُّ إرجاعِه بعدَ مهلةِ التراجع، حتّى يُغلَقَ البرنامج. */
  const [gone, setGone] = useState(null)
  useEffect(() => { window.electronAPI.jobsLastDismissed().then(setGone); return window.electronAPI.onJobsDismissed(setGone) }, [])
  // التصفيتانِ معاً، وعددُ كلِّ زرٍّ ما سيظهرُ إن نُقِر: أنواعُ الحالةِ المختارة، وحالاتُ النوعِ المختار
  const jobs = everything.filter(j => type === 'all' || typeOfJob(j) === type)
  const n = { all: jobs.length, ...countJobs(jobs) }
  const total = countJobs(everything)
  const typed = everything.filter(j => only === 'all' || groupOf(j) === only)
  const shown = GROUPS.filter(g => g.id !== 'all' && n[g.id] > 0 && (only === 'all' || only === g.id))
  const visible = shown.flatMap(g => jobs.filter(j => groupOf(j) === g.id && !isLive(j))).map(j => j.jobId)
  const chosen = picked ? visible.filter(id => picked.has(id)) : []
  const pick = id => setPicked(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  /** ما يُسأَلُ عن إزالتِه: معرِّفاتٌ، ولا شيءَ يُزالُ قبلَ التأكيد. */
  const [asking, setAsking] = useState(null)
  const ended = everything.filter(j => !isLive(j)).map(j => j.jobId)
  return (
    <div className="space-y-6 pb-16">
      <ConfirmDialog open={!!asking} title={t('job.removeTitle')} message={t('job.removeConfirm', { n: asking?.length })} confirmLabel={t('job.remove')}
        onCancel={() => setAsking(null)} onConfirm={() => { window.electronAPI.jobsDismiss(asking); setAsking(null); setPicked(null) }} />
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-rose-600 to-orange-500 flex items-center justify-center">
          <Activity className="w-5 h-5 text-white" />
        </div>
        <h2 className="text-2xl font-bold flex-1">{t('menu.tasks')}</h2>
        {total.running > 1 && <button onClick={() => window.electronAPI.cancelCommand()} className="btn-secondary py-2 px-3 text-sm flex items-center gap-2"><XCircle className="w-4 h-4" />{t('job.stopAll')}</button>}
        {gone && !picked && <button onClick={() => window.electronAPI.jobsPutBack(gone.token)} data-restore title={t('job.restoreTip')} className="btn-secondary py-2 px-3 text-sm flex items-center gap-2"><Undo2 className="w-4 h-4" />{t('job.restore', { n: gone.count })}</button>}
        {total.done + total.stopped > 0 && !picked && <button onClick={() => setPicked(new Set())} data-select className="btn-secondary py-2 px-3 text-sm flex items-center gap-2"><ListChecks className="w-4 h-4" />{t('job.select')}</button>}
        {total.done + total.stopped > 0 && !picked && <button onClick={() => setAsking(ended)} data-clear title={t('job.clearTip')} className="btn-secondary py-2 px-3 text-sm flex items-center gap-2"><Trash2 className="w-4 h-4" />{t('job.clear')}</button>}
      </div>
      {picked && (
        <div className="glass-panel sticky top-0 z-20 p-3 flex flex-wrap items-center gap-2 !bg-dark-900">
          <span className="flex-1 text-sm">{t('job.selected', { n: chosen.length })}</span>
          <button onClick={() => setPicked(new Set(chosen.length === visible.length ? [] : visible))} className="btn-secondary py-1.5 px-3 text-sm">{t(chosen.length === visible.length && visible.length ? 'job.selectNone' : 'job.selectAll')}</button>
          <button onClick={() => setAsking(chosen)} disabled={!chosen.length} title={t('job.clearTip')} data-remove className="btn-primary py-1.5 px-3 text-sm flex items-center gap-2"><Trash2 className="w-4 h-4" />{t('job.removeChosen')}</button>
          <button onClick={() => setPicked(null)} aria-label={t('common.cancel')} title={t('common.cancel')} className="p-2 rounded-lg text-dark-300 hover:text-white hover:bg-dark-700"><X className="w-4 h-4" /></button>
        </div>
      )}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {GROUPS.map(({ id, icon: Icon }) => (
          <button key={id} onClick={() => setOnly(id)} aria-pressed={only === id} data-group={id}
            className={`glass-panel p-3 flex items-center gap-2 text-sm border transition-colors ${
              only === id ? 'border-gmd-500 text-white' : 'border-dark-700/50 text-dark-300 hover:border-dark-500'}`}>
            <Icon className="w-4 h-4 flex-shrink-0" />
            <span className="flex-1 text-start">{t(`job.${id}`)}</span>
            <span dir="ltr" className="font-mono font-semibold">{n[id]}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {['all', ...CATEGORIES].map(c => {
          const Icon = TYPE_ICONS[c], count = c === 'all' ? typed.length : typed.filter(j => typeOfJob(j) === c).length
          return (
            <button key={c} onClick={() => setType(c)} aria-pressed={type === c} data-type={c}
              className={`px-3 py-1.5 rounded-full border text-sm flex items-center gap-1.5 transition-colors ${
                type === c ? 'border-gmd-500 bg-gmd-600/30 text-white' : `border-dark-700 hover:border-dark-500 ${count ? 'text-dark-200' : 'text-dark-400'}`}`}>
              <Icon className="w-3.5 h-3.5" />{t(`files.cat_${c}`)} <span dir="ltr" className="font-mono text-xs">{count}</span>
            </button>
          )
        })}
      </div>
      {!shown.length && (
        <div className="glass-panel p-10 text-center space-y-4">
          <p className="text-dark-300">{t(everything.length ? 'job.noneHere' : 'job.none')}</p>
          {!everything.length && <button onClick={() => setCurrentView('menu')} className="btn-secondary">{t('common.back')}</button>}
        </div>
      )}
      {shown.map(g => (
        <section key={g.id} className="space-y-3">
          <h3 className="text-sm text-dark-300">{t(`job.${g.id}`)}</h3>
          {jobs.filter(j => groupOf(j) === g.id).map(j => picked && !isLive(j) ? (
            <div key={j.jobId} role="checkbox" aria-checked={picked.has(j.jobId)} tabIndex={0} onClick={() => pick(j.jobId)}
              onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); pick(j.jobId) } }}
              className={`relative cursor-pointer rounded-2xl ring-2 transition-shadow ${picked.has(j.jobId) ? 'ring-gmd-400' : 'ring-transparent'}`}>
              <div className="pointer-events-none"><JobCard job={j} /></div>
              <span className={`absolute top-3 end-3 w-6 h-6 rounded-md border-2 flex items-center justify-center ${picked.has(j.jobId) ? 'bg-gmd-500 border-gmd-400' : 'bg-dark-900 border-dark-500'}`}>
                {picked.has(j.jobId) && <Check className="w-4 h-4 text-white" />}
              </span>
            </div>
          ) : <JobCard key={j.jobId} job={j} full />)}
        </section>
      ))}
    </div>
  )
}
