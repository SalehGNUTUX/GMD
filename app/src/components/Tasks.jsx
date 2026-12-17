import React, { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Activity, XCircle, Trash2, Loader2, CheckCircle, PauseCircle, Layers } from 'lucide-react'
import { JobList } from './JobCard'
import { countJobs, groupOf } from '../hooks'

const GROUPS = [
  { id: 'all', icon: Layers },
  { id: 'running', icon: Loader2 },
  { id: 'done', icon: CheckCircle },
  { id: 'stopped', icon: PauseCircle },
]

/** كلُّ المهامِّ: الجاريةُ والمنجزةُ والمتوقّفة، ومنها تُعادُ نافذةُ أيِّ تنزيلٍ أُغلِقت. */
export default function Tasks({ jobs, setCurrentView }) {
  const { t } = useTranslation()
  const [only, setOnly] = useState('all')
  const n = { all: jobs.length, ...countJobs(jobs) }
  const shown = GROUPS.filter(g => g.id !== 'all' && n[g.id] > 0 && (only === 'all' || only === g.id))
  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-rose-600 to-orange-500 flex items-center justify-center">
          <Activity className="w-5 h-5 text-white" />
        </div>
        <h2 className="text-2xl font-bold flex-1">{t('menu.tasks')}</h2>
        {n.running > 1 && <button onClick={() => window.electronAPI.cancelCommand()} className="btn-secondary py-2 px-3 text-sm flex items-center gap-2"><XCircle className="w-4 h-4" />{t('job.stopAll')}</button>}
        {n.done + n.stopped > 0 && <button onClick={() => window.electronAPI.jobsClear()} title={t('job.clearTip')} className="btn-secondary py-2 px-3 text-sm flex items-center gap-2"><Trash2 className="w-4 h-4" />{t('job.clear')}</button>}
      </div>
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
      {!shown.length && (
        <div className="glass-panel p-10 text-center space-y-4">
          <p className="text-dark-300">{t(only === 'all' ? 'job.none' : 'job.noneHere')}</p>
          {only === 'all' && <button onClick={() => setCurrentView('menu')} className="btn-secondary">{t('common.back')}</button>}
        </div>
      )}
      {shown.map(g => (
        <section key={g.id} className="space-y-3">
          <h3 className="text-sm text-dark-300">{t(`job.${g.id}`)}</h3>
          <JobList full jobs={jobs.filter(j => groupOf(j) === g.id)} />
        </section>
      ))}
    </div>
  )
}
