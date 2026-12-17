import React from 'react'
import { useTranslation } from 'react-i18next'
import { Activity, XCircle, Trash2 } from 'lucide-react'
import { JobList } from './JobCard'
import { isLive } from '../hooks'

/** كلُّ ما يجري وما انتهى حديثاً، ومنها تُعادُ نافذةُ أيِّ تنزيلٍ أُغلِقت. */
export default function Tasks({ jobs, setCurrentView }) {
  const { t } = useTranslation()
  const live = jobs.filter(isLive), ended = jobs.filter(j => !isLive(j))
  return (
    <div className="space-y-6 pb-16">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-rose-600 to-orange-500 flex items-center justify-center">
          <Activity className="w-5 h-5 text-white" />
        </div>
        <h2 className="text-2xl font-bold flex-1">{t('menu.tasks')}</h2>
        {live.length > 1 && <button onClick={() => window.electronAPI.cancelCommand()} className="btn-secondary py-2 px-3 text-sm flex items-center gap-2"><XCircle className="w-4 h-4" />{t('job.stopAll')}</button>}
        {ended.length > 0 && <button onClick={() => window.electronAPI.jobsClear()} className="btn-secondary py-2 px-3 text-sm flex items-center gap-2"><Trash2 className="w-4 h-4" />{t('job.clear')}</button>}
      </div>
      {!jobs.length && (
        <div className="glass-panel p-10 text-center space-y-4">
          <p className="text-dark-300">{t('job.none')}</p>
          <button onClick={() => setCurrentView('menu')} className="btn-secondary">{t('common.back')}</button>
        </div>
      )}
      {live.length > 0 && <section className="space-y-3"><h3 className="text-sm text-dark-300">{t('job.running')}</h3><JobList jobs={live} /></section>}
      {ended.length > 0 && <section className="space-y-3"><h3 className="text-sm text-dark-300">{t('job.ended')}</h3><JobList jobs={ended} /></section>}
    </div>
  )
}
