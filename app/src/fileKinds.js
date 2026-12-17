/**
 * تصنيفُ الملفّاتِ بامتدادِها لقسمِ الملفّات.
 *
 * الفئةُ للتجميعِ والامتدادُ للتبويب: من نزّلَ عشرينَ ملفّاً يريدُ أن يرى
 * «الأرشيفاتِ» معاً أوّلاً، ثمّ يضيّقَ إلى `zip` وحدَه. والجدولُ نفسُه في نسخةِ
 * الهاتف (`FileKinds.kt`) فلا يختلفُ تصنيفُ ملفٍّ بينَ النسختَين. وعمليّةُ main تقرؤُه
 * لتختارَ مجلَّدَ الحفظِ (`electron/dirs.js`)، ولذلك هو ملفُّ JSON تقرؤُه العمليّتان.
 */

import TABLE from '../electron/fileKinds.json'

export const CATEGORIES = ['video', 'audio', 'documents', 'archives', 'images', 'packages', 'other']

const BY_EXT = new Map()
for (const [cat, exts] of Object.entries(TABLE)) for (const e of exts) BY_EXT.set(e, cat)

/** امتدادُ الاسمِ بحروفٍ صغيرة، والمركَّبُ منه (`tar.gz`) امتدادٌ واحد. وبلا امتدادٍ: ''. */
export function extOf(name) {
  const lower = String(name || '').toLowerCase()
  const compound = lower.match(/\.(tar\.(?:gz|xz|bz2|zst|lz4|lz))$/)
  if (compound) return compound[1]
  const dot = lower.lastIndexOf('.')
  // نقطةٌ في أوّلِ الاسمِ ملفٌّ مخفيٌّ لا امتداد
  if (dot <= 0 || dot === lower.length - 1) return ''
  const ext = lower.slice(dot + 1)
  // ما طالَ أو حوى فراغاً جزءٌ من الاسمِ لا امتداد: «تقرير v2.final version»
  return ext.length > 11 || /\s/.test(ext) ? '' : ext
}

export function categoryOf(ext) {
  return BY_EXT.get(ext) || 'other'
}

/** ترتيبُ القائمة: [key] تاريخٌ أو حجمٌ أو اسم، و[asc] تصاعديّ. */
export function sortFiles(list, key, asc) {
  const dir = asc ? 1 : -1
  const cmp = {
    date: (a, b) => (a.at || a.mtime) - (b.at || b.mtime),
    size: (a, b) => a.size - b.size,
    name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
  }[key] || (() => 0)
  return [...list].sort((a, b) => dir * cmp(a, b))
}
