/**
 * إعداداتُ البرنامجِ من `localStorage` (مفتاحُ `gmd-settings`).
 *
 * كانَ كلُّ موضعٍ يقرؤها بـ`JSON.parse` مباشرة، وأربعةٌ وعشرونَ موضعاً لا يحمي أحدٌ
 * منها نفسَه: قيمةٌ تالفةٌ — كتابةٌ انقطعت أو تعديلٌ يدويّ — ترمي داخلَ أثرٍ أو
 * معالِجٍ فتبيضُّ النافذةُ كلُّها. والإعداداتُ راحةٌ تُستعادُ لا بياناتٌ تُبكى،
 * فالتالفُ يُقرأُ كائناً فارغاً.
 */
export function readSettings() {
  try {
    const v = JSON.parse(localStorage.getItem('gmd-settings') || '{}')
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch {
    return {}
  }
}
