import React, { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Puzzle, Copy, Download, FolderOpen, CheckCircle, Check, ChevronDown, RefreshCw } from 'lucide-react'
import { MiniFrame } from './MiniJob'

function CopyLine({ text, children }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  const copy = async () => { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2500) }
  return (
    <div className="flex gap-2 items-center mt-1">
      <code dir="ltr" className="flex-1 bg-dark-900 border border-dark-700 rounded-lg px-3 py-2 text-xs break-all select-text text-start">{text}</code>
      <button onClick={copy} title={t('common.copy')} aria-label={t('common.copy')} className="btn-secondary p-2">{copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}</button>
      {children}
    </div>
  )
}

/**
 * تثبيتُ الإضافةِ في متصفّحٍ بعينِه. تُفتَحُ حينَ يُفتَحُ متصفّحٌ ليست فيه.
 * الأصلُ نقرةٌ واحدة، والطريقةُ اليدويّةُ لمن لم تنفعْه — وهي وحدَها في فايرفوكس قبلَ توقيعِ موزيلا.
 */
export default function BrowserSetup({ id }) {
  const { t } = useTranslation()
  const [b, setB] = useState(null)
  const [done, setDone] = useState(false)
  const [how, setHow] = useState('')
  const [manual, setManual] = useState(false)
  useEffect(() => {
    window.electronAPI.browserInfo(id).then(x => {
      setB(x); setDone(!!x?.installed)
      const easy = x && (x.oneClick || x.store || x.file.signed)
      // سُجِّلت وأُعيدَ فتحُ المتصفّحِ ولم تظهر: تُعرَضُ الطريقةُ اليدويّةُ من تلقائِها
      setManual(!easy || !!x.registered)
    })
    return window.electronAPI.onBrowserConnected(() => setDone(true))
  }, [id])
  if (!b) return <MiniFrame title="GMD" />
  const easy = b.oneClick || b.store || b.file.signed
  const install = async () => {
    const r = await window.electronAPI.browserInstall(id)
    setHow(r.how || 'failed')
    setManual(!r.how)
  }
  const fox = b.family === 'firefox'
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

          {how && (
            <div data-how={how} className={`flex gap-3 items-start rounded-xl border p-3 ${how === 'failed' ? 'border-amber-700/60 text-amber-200' : 'border-emerald-700/60 text-emerald-200'}`}>
              <RefreshCw className="w-5 h-5 flex-shrink-0 mt-0.5" /><p>{t(`browser.how_${how}`, { name: b.name })}</p>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {easy && how !== 'registered' && (
              <button onClick={install} data-install className="btn-primary py-2 px-4 flex items-center gap-2"><Download className="w-4 h-4" />{t('browser.installIn', { name: b.name })}</button>
            )}
            <button onClick={() => window.electronAPI.close()} className="btn-secondary py-2 px-4">{t(how === 'registered' ? 'common.done' : 'browser.later')}</button>
            {!how && <button onClick={async () => { await window.electronAPI.browserIgnore(id, true); window.electronAPI.close() }} className="px-3 py-2 text-dark-400 hover:text-white">{t('browser.never')}</button>}
          </div>

          <div className="border-t border-dark-700 pt-3">
            {easy && (
              <button onClick={() => setManual(v => !v)} aria-expanded={manual} className="flex items-center gap-1 text-dark-300 hover:text-white">
                <ChevronDown className={`w-4 h-4 transition-transform ${manual ? 'rotate-180' : ''}`} />{t('browser.manual')}
              </button>
            )}
            {manual && (
              <ol className="mt-2 space-y-2 list-decimal ps-5 text-dark-100">
                {/* الموقَّعةُ تُثبَّتُ من صفحةِ الإضافاتِ فتبقى، وغيرُها مؤقّتةٌ من صفحةِ التصحيح */}
                <li>{t('browser.goTo')}<CopyLine text={fox && b.file.signed ? 'about:addons' : b.page} /></li>
                {(fox ? [b.file.signed ? 'fxs2' : 'fx2'] : ['cr2', 'cr3']).map(s => <li key={s}>{t(`browser.${s}`)}</li>)}
                <li>{t(fox ? 'browser.fx3' : 'browser.cr4')}
                  <CopyLine text={b.file.path}>
                    <button onClick={() => window.electronAPI.extensionFolder()} title={t('common.openFolder')} aria-label={t('common.openFolder')} className="btn-secondary p-2"><FolderOpen className="w-4 h-4" /></button>
                  </CopyLine>
                </li>
              </ol>
            )}
            {fox && !easy && <p className="text-amber-300 mt-3">{t('browser.fxNote')}</p>}
          </div>
        </div>
      )}
    </MiniFrame>
  )
}
