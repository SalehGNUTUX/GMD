import React, { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Undo2, X } from 'lucide-react'

const SECONDS = 10

/** بعدَ إزالةِ مهامَّ من القائمة: مهلةٌ لإرجاعِها. والملفّاتُ لا تُمَسُّ في الحالَين. */
export default function UndoDismiss({ raised }) {
  const { t } = useTranslation()
  const [gone, setGone] = useState(null)
  useEffect(() => window.electronAPI.onJobsDismissed(setGone), [])
  useEffect(() => { if (gone) { const id = setTimeout(() => setGone(null), SECONDS * 1000); return () => clearTimeout(id) } }, [gone])
  if (!gone) return null
  return (
    <div role="status" data-undo className={`fixed ${raised ? 'bottom-28' : 'bottom-6'} inset-x-0 z-50 flex justify-center pointer-events-none`}>
      <div className="pointer-events-auto flex items-center gap-3 rounded-xl border border-dark-600 bg-dark-800 shadow-xl ps-4 pe-2 py-2 text-sm">
        <span className="text-dark-100">{t('job.dismissed', { n: gone.count })}</span>
        <button onClick={() => { window.electronAPI.jobsPutBack(gone.token); setGone(null) }} className="btn-primary py-1.5 px-3 text-sm flex items-center gap-1.5"><Undo2 className="w-4 h-4" />{t('job.undo')}</button>
        <button onClick={() => setGone(null)} aria-label={t('common.close')} title={t('common.close')} className="p-1.5 rounded-lg text-dark-400 hover:text-white"><X className="w-4 h-4" /></button>
      </div>
    </div>
  )
}
