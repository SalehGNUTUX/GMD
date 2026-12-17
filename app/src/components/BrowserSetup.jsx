import React, { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Puzzle, Copy, ExternalLink, FolderOpen, CheckCircle, Check } from 'lucide-react'
import { MiniFrame } from './MiniJob'

/** خطواتُ تثبيتِ الإضافةِ في متصفّحٍ بعينِه. تُفتَحُ حينَ يُفتَحُ متصفّحٌ ليست فيه. */
export default function BrowserSetup({ id }) {
  const { t } = useTranslation()
  const [b, setB] = useState(null)
  const [done, setDone] = useState(false)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    window.electronAPI.browserInfo(id).then(x => { setB(x); setDone(!!x?.installed) })
    return window.electronAPI.onBrowserConnected(() => setDone(true))
  }, [id])
  if (!b) return <MiniFrame title="GMD" />
  const copy = async () => { await navigator.clipboard.writeText(b.file.path); setCopied(true); setTimeout(() => setCopied(false), 2500) }
  const steps = b.file.signed ? ['signed1', 'signed2'] : b.family === 'firefox' ? ['fx1', 'fx2', 'fx3'] : ['cr1', 'cr2', 'cr3', 'cr4']
  return (
    <MiniFrame title={t('browser.setupTitle')}>
      {done ? (
        <div className="text-center py-12 space-y-4">
          <CheckCircle className="w-14 h-14 text-emerald-400 mx-auto" />
          <p className="text-lg font-bold">{t('browser.ready', { name: b.name })}</p>
          <button onClick={() => window.electronAPI.close()} className="btn-primary">{t('common.done')}</button>
        </div>
      ) : (
        <div className="space-y-4 text-sm">
          <div className="flex gap-3 items-start">
            <Puzzle className="w-8 h-8 text-gmd-300 flex-shrink-0" />
            <div><p className="font-bold text-base">{t('browser.missing', { name: b.name })}</p><p className="text-dark-300">{t('browser.why')}</p></div>
          </div>
          <ol className="space-y-2 list-decimal ps-5 text-dark-100">{steps.map(s => <li key={s}>{t(`browser.${s}`)}</li>)}</ol>
          {!b.file.signed && (
            <div className="flex gap-2 items-center">
              <code dir="ltr" className="flex-1 bg-dark-900 border border-dark-700 rounded-lg px-3 py-2 text-xs break-all select-text">{b.file.path}</code>
              <button onClick={copy} title={t('common.copy')} className="btn-secondary p-2">{copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}</button>
              <button onClick={() => window.electronAPI.extensionFolder()} title={t('common.openFolder')} className="btn-secondary p-2"><FolderOpen className="w-4 h-4" /></button>
            </div>
          )}
          {b.family === 'firefox' && !b.file.signed && <p className="text-amber-300">{t('browser.fxNote')}</p>}
          <div className="flex flex-wrap gap-2">
            <button onClick={() => window.electronAPI.browserOpen(id, 'install')} className="btn-primary py-2 px-4 flex items-center gap-2">
              <ExternalLink className="w-4 h-4" />{t(b.file.signed ? 'browser.install' : 'browser.openPage')}
            </button>
            <button onClick={() => window.electronAPI.close()} className="btn-secondary py-2 px-4">{t('browser.later')}</button>
            <button onClick={async () => { await window.electronAPI.browserIgnore(id, true); window.electronAPI.close() }} className="px-3 py-2 text-dark-400 hover:text-white">{t('browser.never')}</button>
          </div>
        </div>
      )}
    </MiniFrame>
  )
}
