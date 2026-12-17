import React, { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Copy } from 'lucide-react'

export function CopyButton({ text, label, disabled }) {
  const { t } = useTranslation()
  const [done, setDone] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(text)
    setDone(true); setTimeout(() => setDone(false), 2000)
  }
  return (
    <button onClick={copy} disabled={disabled || !text} data-copy
      className="btn-secondary text-xs py-1.5 px-3 flex items-center gap-1.5 flex-shrink-0 disabled:opacity-40">
      {done ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
      {done ? t('text.copied') : label || t('common.copy')}
    </button>
  )
}

/** عنوانُ المقطعِ ونصُّ وصفِه كما كتبَهما صاحبُه، ولكلٍّ زرُّ نسخِه. */
export default function MediaText({ title, description }) {
  const { t } = useTranslation()
  return (
    <div className="glass-panel p-5 space-y-4" data-media-text>
      <div className="space-y-2">
        <div className="flex items-center gap-3">
          <span className="text-sm text-dark-400 flex-1">{t('info.mediaTitle')}</span>
          <CopyButton text={title} />
        </div>
        <p dir="auto" className="font-medium text-white break-words select-text">{title || '—'}</p>
      </div>
      <div className="space-y-2">
        <div className="flex items-center gap-3">
          <span className="text-sm text-dark-400 flex-1">{t('text.description')}</span>
          <CopyButton text={description} />
        </div>
        {description
          ? <p dir="auto" className="max-h-80 overflow-y-auto rounded-xl bg-dark-950/60 border border-dark-700 p-3 text-sm text-dark-200 whitespace-pre-wrap break-words select-text">{description}</p>
          : <p className="text-sm text-dark-400">{t('text.none')}</p>}
      </div>
      {title && description && <CopyButton text={`${title}\n\n${description}`} label={t('text.copyAll')} />}
    </div>
  )
}
