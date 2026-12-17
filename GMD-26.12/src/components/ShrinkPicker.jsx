import React from 'react'
import { useTranslation } from 'react-i18next'

export const LEVELS = ['light', 'medium', 'strong', 'size']

/** اختيارُ المستخدمِ كما تفهمُه عمليّةُ main، أو `null` بلا تقليص. */
export function shrinkOf({ level, sizeMB, hevc }) {
  if (!level) return null
  const codec = hevc ? { codec: 'hevc' } : {}
  return level === 'size' ? (+sizeMB > 0 ? { sizeMB: +sizeMB, ...codec } : null) : { level, ...codec }
}
export const shrinkValid = v => v.level !== 'size' || +v.sizeMB > 0

/** [value] ‏`{ level, sizeMB, hevc }`. و[optional] يُضيفُ «بلا تقليص». */
export default function ShrinkPicker({ value, onChange, optional = false, audio = false }) {
  const { t } = useTranslation()
  const set = p => onChange({ ...value, ...p })
  const list = optional ? ['', ...LEVELS] : LEVELS
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {list.map(id => (
          <button key={id || 'none'} onClick={() => set({ level: id })}
            title={id ? t(`shrink.${id}${audio ? 'Audio' : ''}Tip`) : undefined}
            className={`px-4 py-2 rounded-xl border text-sm transition-all ${
              (value.level || '') === id ? 'border-gmd-500 bg-gmd-900/30 text-gmd-200' : 'border-dark-600 bg-dark-800/50 hover:border-dark-500'}`}>
            {t(`shrink.${id || 'none'}`)}
          </button>
        ))}
      </div>
      {value.level && value.level !== 'size' && (
        <p className="text-xs text-dark-400">{t(`shrink.${value.level}${audio ? 'Audio' : ''}Tip`)}</p>
      )}
      {value.level === 'size' && (
        <label className="flex items-center gap-2 text-sm text-dark-300">
          {t('shrink.target')}
          <input dir="ltr" type="number" min="1" value={value.sizeMB || ''} onChange={e => set({ sizeMB: e.target.value })}
            className="input-field py-2 w-28" /> <span dir="ltr">MB</span>
        </label>
      )}
      {value.level && !audio && (
        <label className="flex items-start gap-2 text-sm text-dark-300 cursor-pointer">
          <input type="checkbox" checked={!!value.hevc} onChange={e => set({ hevc: e.target.checked })} className="mt-1 accent-[#a82828]" />
          <span>{t('shrink.hevc')}<span className="block text-xs text-dark-400">{t('shrink.hevcTip')}</span></span>
        </label>
      )}
    </div>
  )
}
