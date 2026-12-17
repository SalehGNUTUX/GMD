import { useEffect, useState } from 'react'

/** مجلَّدُ كلِّ نوعٍ كما في main، ويتحدّثُ في النوافذِ كلِّها حينَ يُثبَّتُ غيرُه. */
export function useDirs() {
  const [dirs, setDirs] = useState(null)
  useEffect(() => {
    window.electronAPI.listDirs().then(setDirs)
    return window.electronAPI.onDirsChanged(setDirs)
  }, [])
  return dirs
}

export function usePrefs() {
  const [prefs, setPrefs] = useState(null)
  useEffect(() => {
    window.electronAPI.getPrefs().then(setPrefs)
    return window.electronAPI.onPrefsChanged(setPrefs)
  }, [])
  return [prefs, patch => window.electronAPI.setPrefs(patch)]
}

/** حالةُ المهامِّ كلِّها من main: مصدرٌ واحدٌ للنافذةِ الكبيرةِ والمصغَّرات. */
export function useJobs(only) {
  const [jobs, setJobs] = useState({})
  useEffect(() => {
    const keep = j => !only || j.jobId === only
    let alive = true
    const offState = window.electronAPI.onJobState(j => { if (keep(j)) setJobs(m => ({ ...m, [j.jobId]: j })) })
    const offClear = window.electronAPI.onJobsCleared(id => setJobs(m => Object.fromEntries(
      Object.entries(m).filter(([k, j]) => isLive(j) || (id && k !== id)))))
    window.electronAPI.jobsList().then(list => {
      if (alive) setJobs(m => ({ ...Object.fromEntries(list.filter(keep).map(j => [j.jobId, j])), ...m }))
    })
    return () => { alive = false; offState(); offClear() }
  }, [only])
  return Object.values(jobs).sort((a, b) => b.startedAt - a.startedAt)
}

export const isLive = j => j.status === 'running' || j.status === 'waiting'
/** مجموعةُ المهمّةِ في «متابعة المهامّ»: جاريةٌ أو منجزةٌ أو متوقّفة (فشلت أو أُلغيت أو انقطعت). */
export const groupOf = j => (isLive(j) ? 'running' : j.status === 'done' ? 'done' : 'stopped')
export const countJobs = jobs => jobs.reduce((n, j) => ({ ...n, [groupOf(j)]: n[groupOf(j)] + 1 }), { running: 0, done: 0, stopped: 0 })
