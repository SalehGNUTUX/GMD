import React from 'react'
import { useTranslation } from 'react-i18next'
import { Folder, Pin, RotateCcw } from 'lucide-react'
import { useDirs } from '../hooks'

/**
 * مجلَّدُ الحفظِ لنوعٍ من الملفّات.
 *
 * [value] اختيارٌ لهذه المرّةِ وحدَها، وفارغٌ يعني الافتراضيّ: بعدَ كلِّ تنزيلٍ يعودُ إلى
 * مجلَّدِ نوعِه، إلّا إن ثبّتَه المستخدمُ بالزرّ.
 */
export function FolderField({ type, value, onChange, placeholder, fallback = '' }) {
  const { t } = useTranslation()
  const dirs = useDirs()
  const def = type ? dirs?.[type]?.path : fallback
  const custom = !!value && value !== def

  const choose = async () => {
    const folder = await window.electronAPI.selectFolder(value || def)
    if (folder) onChange(folder === def ? '' : folder)
  }
  return (
    <div className="space-y-3">
      <div className="flex gap-3">
        <div className="relative flex-1">
          <Folder className="absolute start-4 top-1/2 -translate-y-1/2 w-5 h-5 text-dark-500 pointer-events-none z-10" />
          <input dir="ltr" type="text" value={value || def || ''} readOnly
            placeholder={placeholder || t('common.chooseFolder')} className="input-field px-12" data-role="folder" />
        </div>
        <button onClick={choose} className="btn-secondary whitespace-nowrap">{t('common.chooseFolder')}</button>
      </div>
      {custom && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-dark-400 flex-1 min-w-[10rem]">{t('folder.once')}</span>
          {type && (
            <button onClick={async () => { await window.electronAPI.setDir(type, value); onChange('') }} title={t('folder.pinTip')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gmd-700 bg-gmd-900/30 text-gmd-100 hover:border-gmd-400">
              <Pin className="w-4 h-4" /> {t('folder.pin', { type: t(`files.cat_${type}`) })}
            </button>
          )}
          <button onClick={() => onChange('')} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dark-600 text-dark-300 hover:text-white">
            <RotateCcw className="w-4 h-4" /> {t('folder.reset')}
          </button>
        </div>
      )}
    </div>
  )
}

export default function SavePath(props) {
  const { t } = useTranslation()
  return (
    <div className="glass-panel p-6 space-y-4">
      <label className="block text-sm font-medium text-dark-300">{t('common.savePath')}</label>
      <FolderField {...props} />
    </div>
  )
}
