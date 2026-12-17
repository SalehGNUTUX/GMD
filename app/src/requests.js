/**
 * يبني خطواتِ التنزيلِ لعمليّةِ main من اختياراتِ المستخدم.
 *
 * موضعٌ واحدٌ للشاشاتِ وإضافةِ المتصفّحِ معاً، فلا يختلفُ ناتجُ خيارٍ بينَ بابٍ وباب.
 */
import { videoFormatArgs } from './quality'

const SINGLE = '%(title).180B.%(ext)s'
// ولكلِّ قائمةٍ مجلَّدُها، ويكتبُ yt-dlp اسمَها بنفسِه فلا نبنيه نصّاً هنا
const LIST = '%(playlist_title,playlist_id|playlist).120B/%(playlist_index)02d - %(title).160B.%(ext)s'

/** ما يلزمُ الملفَّ بعدَ نزولِه — انظر `plan` في `electron/media.js`. */
export function videoWant(container, shrink) {
  const want = container === 'mp4' ? { compat: true } : container && container !== 'best' ? { container } : {}
  if (shrink) want.shrink = shrink
  return Object.keys(want).length ? want : null
}

const AUDIO_PICK = { m4a: 'ba[acodec^=mp4a]/ba/b', opus: 'ba[acodec=opus]/ba/b', ogg: 'ba[acodec=vorbis]/ba/b' }

function site(url, dest, args, want, { items, whole, clip, headers, cookies, out } = {}) {
  const playlist = !!(items?.length || whole)
  return {
    bin: 'yt-dlp', url, dest, want, headers, cookies, playlist,
    out: out || (playlist ? LIST : SINGLE),
    clip: playlist ? null : clip || null,
    args: [...args, ...(items?.length ? ['--playlist-items', items.join(',')] : [])],
  }
}

export const videoStep = ({ url, dest, quality, container, shrink, ...more }) =>
  site(url, dest, videoFormatArgs(quality, container), videoWant(container, shrink), more)

export const audioStep = ({ url, dest, format, shrink, ...more }) =>
  site(url, dest, ['-f', AUDIO_PICK[format] || 'ba/b'], { audio: format, ...(shrink ? { shrink } : {}) }, more)

/** رابطٌ مباشر: بلا [dest] يُختارُ المجلَّدُ بنوعِ الملفِّ حينَ يُسمّيه الخادم. */
export const fileStep = ({ url, dest, want, headers, cookies, name }) =>
  ({ op: 'fetch', url, dest: dest || null, want: want || null, headers, cookies, name: name || undefined })

/** طلبٌ من إضافةِ المتصفّح (نظّفَه `cleanRequest` في main). */
export function browserStep(r, dirs, folder) {
  const shrink = r.shrink ? { level: r.shrink } : null
  const common = { url: r.url, headers: r.headers, cookies: r.cookies }
  if (r.kind === 'file') return fileStep({ ...common, dest: folder, name: r.name })
  const dest = folder || dirs[r.kind].path
  if (r.direct) {
    const want = r.kind === 'audio' ? { audio: r.format, ...(shrink ? { shrink } : {}) } : videoWant(r.container, shrink)
    return fileStep({ ...common, dest, want, name: r.name })
  }
  return r.kind === 'audio'
    ? audioStep({ ...common, dest, format: r.format, shrink })
    : videoStep({ ...common, dest, quality: r.quality, container: r.container, shrink })
}

/** اسمٌ يُعرَضُ ريثما يُعرَفُ العنوان. */
export function nameFromUrl(url) {
  try {
    const u = new URL(url)
    const last = u.pathname.split('/').filter(Boolean).pop() || ''
    try { return decodeURIComponent(last) || u.hostname } catch { return last || u.hostname }
  } catch { return url }
}
