import React, { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Minus, Square, X, AppWindow } from 'lucide-react'
import JobCard from './JobCard'
import { isLive, useJobs } from '../hooks'
import { percentText } from '../format'

const drag = { WebkitAppRegion: 'drag' }, still = { WebkitAppRegion: 'no-drag' }

/** إطارُ النوافذِ المصغَّرة: بلا إطارِ النظامِ كالنافذةِ الكبيرة. */
export function MiniFrame({ title, children }) {
  const { t } = useTranslation()
  const Btn = ({ icon: Icon, label, onClick, danger }) => (
    <button onClick={onClick} title={label} aria-label={label}
      className={`p-1.5 rounded-lg text-dark-300 hover:text-white ${danger ? 'hover:bg-red-600' : 'hover:bg-dark-700'}`}><Icon className="w-3.5 h-3.5" /></button>
  )
  return (
    <div className="h-screen flex flex-col bg-dark-950 border border-dark-700 select-none">
      <header style={drag} className="h-10 flex items-center gap-2 px-3 bg-dark-900 border-b border-dark-700">
        <img src="./gmd-icon.png" alt="" className="w-5 h-5 rounded" />
        <span dir="auto" className="flex-1 truncate text-sm text-dark-100 text-start">{title}</span>
        <div style={still} className="flex">
          <Btn icon={AppWindow} label={t('job.main')} onClick={() => window.electronAPI.showMain('tasks')} />
          <Btn icon={Minus} label={t('job.min')} onClick={() => window.electronAPI.minimize()} />
          <Btn icon={Square} label={t('job.max')} onClick={() => window.electronAPI.maximize()} />
          <Btn icon={X} label={t('job.closeKeeps')} onClick={() => window.electronAPI.close()} danger />
        </div>
      </header>
      <main className="flex-1 overflow-y-auto p-4">{children}</main>
    </div>
  )
}

export default function MiniJob({ id }) {
  const { t } = useTranslation()
  const job = useJobs(id)[0]
  const head = !job ? 'GMD' : isLive(job) && job.percent !== null ? `${percentText(job.percent)} — ${job.title}` : `${t(`phase.${job.phase}`)} — ${job.title}`
  // عنوانُ النافذةِ يُقرأُ في شريطِ المهامِّ وهي مصغَّرة
  useEffect(() => { document.title = head }, [head])
  return (
    <MiniFrame title={head}>
      {job && <JobCard job={job} mini onPreview={open => { if (open && window.innerHeight < 480) window.resizeTo(Math.max(window.outerWidth, 520), 560) }} />}
    </MiniFrame>
  )
}
