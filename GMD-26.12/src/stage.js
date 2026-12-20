import { createContext } from 'react'

/** مشغّلُ الصوتِ الباقي في أسفلِ البرنامج: `{ play, toggle, path, playing }`. ولا وجودَ له في النافذةِ المصغَّرة. */
export const PlayerContext = createContext(null)

/**
 * ما تُرِكَ مفتوحاً من الفيديو حينَ خرجَ صاحبُه من القسم: يتوقّفُ، ويجدُه في مكانِه إذا عاد.
 * في ذاكرةِ الواجهةِ وحدَها؛ وما بعدَ إغلاقِ البرنامجِ يكفيه موضعُ المشاهدةِ المحفوظ.
 */
export const stage = {
  jobs: new Map(),        // jobId ← الملفُّ المعروض
  gallery: null,          // { file, files }
  galleryAt: null,        // أينَ كانَ في المعرض
  times: new Map(),       // ملفّ ← ثانيتُه بالضبط
}
