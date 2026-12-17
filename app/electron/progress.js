/**
 * التقدُّمُ أرقاماً لا نصوصاً.
 *
 * كانت الواجهةُ تقرأُ ما يطبعُه yt-dlp للعين: نسبةٌ تبلغُ 100٪ للصورةِ ثمّ تعودُ إلى
 * الصفرِ للصوت، وسرعةٌ لحظيّةٌ ترتجف. وهنا يُطلَبُ من الأداتَينِ سطرٌ لا يقرؤُه إلّا
 * البرنامج، فتُجمَعُ الصورةُ والصوتُ في نسبةٍ واحدةٍ بالبايت، ولا ترجعُ النسبةُ إلى
 * الوراء، ويُحسَبُ الباقي من سرعةٍ مُنعَّمة.
 */
const num = s => { const n = parseFloat(s); return Number.isFinite(n) ? n : null }

/** ما يُضافُ إلى كلِّ نداءِ yt-dlp. و`--print` يُسكِتُ الأداةَ ويُحاكي، فيُلغى ذلك صراحةً. */
const YTDLP_ARGS = [
  '--newline', '--progress', '--no-quiet', '--no-simulate',
  '--print', 'before_dl:GMDI|%(requested_formats.:.{filesize,filesize_approx,vcodec})j|%(filesize,filesize_approx)s|%(title)s',
  '--print', 'after_move:GMDF|%(filepath)s',
  '--progress-template', 'download:GMDP|%(progress.status)s|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(progress.fragment_index)s|%(progress.fragment_count)s',
  '--progress-template', 'postprocess:GMDQ|%(progress.status)s|%(progress.postprocessor)s',
]

/** سرعةٌ مُنعَّمةٌ بمتوسّطٍ أُسّيّ، تُقاسُ من البايتاتِ نفسِها فتصحُّ مهما كانَ المصدر. */
class Rate {
  constructor() { this.last = null; this.value = 0 }
  push(bytes, now = Date.now()) {
    if (!this.last || bytes < this.last.bytes) { this.last = { bytes, now }; return this.value }
    const dt = (now - this.last.now) / 1000
    if (dt < 0.5) return this.value
    const inst = (bytes - this.last.bytes) / dt
    this.value = this.value ? this.value * 0.75 + inst * 0.25 : inst
    this.last = { bytes, now }
    return this.value
  }
}

const POST = { Merger: 'merging', ExtractAudio: 'converting', VideoConvertor: 'converting', VideoRemuxer: 'finalizing' }

class YtDlpProgress {
  constructor() { this.reset(); this.item = 0; this.itemCount = 0; this.rate = new Rate() }
  reset() { this.sizes = []; this.index = 0; this.before = 0; this.best = 0; this.title = this.title || '' }

  /** يُعيدُ رقعةً للحالة، أو `null` إن كانَ السطرُ للعين. و`file` ملفٌّ اكتمل. */
  feed(line) {
    const item = /Downloading (?:item|video) (\d+) of (\d+)/.exec(line)
    if (item) { this.item = +item[1]; this.itemCount = +item[2]; this.reset(); return { item: this.item, itemCount: this.itemCount, percent: null, phase: 'preparing' } }
    if (line.startsWith('GMDF|')) return { file: line.slice(5) }
    if (line.startsWith('GMDI|')) {
      const m = /^GMDI\|(.*?)\|([^|]*)\|(.*)$/.exec(line)
      this.reset()
      let list = null
      try { list = JSON.parse(m[1]) } catch {}
      this.sizes = Array.isArray(list) && list.length
        ? list.map(f => num(f.filesize) || num(f.filesize_approx) || 0) : [num(m?.[2]) || 0]
      this.title = m?.[3] || ''
      return { title: this.title, phase: 'downloading', percent: 0 }
    }
    if (line.startsWith('GMDP|')) {
      const [, status, d, t, est, , fi, fc] = line.split('|')
      const done = num(d) || 0
      const exact = num(t)
      const frac = num(fc) > 0 ? num(fi) / num(fc) : null
      const size = exact || this.sizes[this.index] || num(est) || 0
      if (exact) this.sizes[this.index] = exact
      const known = this.sizes.length ? this.sizes.reduce((s, x) => s + x, 0) : 0
      const total = Math.max(known || size, this.before + done)
      const bytes = this.before + done
      let percent = total ? bytes / total * 100 : null
      // تيّارٌ وحيدٌ بلا حجمٍ معلومٍ (بثٌّ مجزَّأ): عددُ الأجزاءِ أصدقُ من حجمٍ مُقدَّر
      if (!exact && !this.sizes[this.index] && frac !== null && this.sizes.length <= 1) percent = frac * 100
      if (percent !== null) { this.best = Math.max(this.best, Math.min(percent, 100)); percent = this.best }
      const speed = this.rate.push(bytes)
      if (status === 'finished') { this.before += done; this.sizes[this.index] = done; this.index++; this.rate.last = null }
      return { phase: 'downloading', percent, done: bytes, total, speed, eta: speed > 0 ? Math.max(0, total - bytes) / speed : null }
    }
    if (line.startsWith('GMDQ|')) {
      const [, status, pp] = line.split('|')
      return status === 'started' && POST[pp] ? { phase: POST[pp], percent: null, speed: null, eta: null } : {}
    }
    return null
  }
}

const clock = s => { const p = String(s).split(':').map(Number); return p.reduce((a, x) => a * 60 + x, 0) }

/** ‏`-progress pipe:1` من ffmpeg: مفتاحٌ وقيمة، وينتهي كلُّ تحديثٍ بـ`progress=`. */
class FfmpegProgress {
  constructor(duration = 0, args = []) {
    this.duration = duration
    // المدّةُ المطلوبةُ لا مدّةُ الأصل: القصُّ كانَ يقفُ عندَ 3٪ ثمّ ينتهي
    const val = k => { const i = args.indexOf(k); return i >= 0 ? clock(args[i + 1]) : null }
    this.from = val('-ss') || 0
    this.to = val('-to')
    this.len = val('-t')
    this.cur = {}
  }
  span() {
    if (this.len) return this.len
    if (this.to) return this.to - this.from
    return this.duration ? this.duration - this.from : 0
  }
  header(text) {
    const d = !this.duration && /Duration:\s*(\d+:\d+:[\d.]+)/.exec(text)
    if (d) this.duration = clock(d[1])
  }
  feed(line) {
    const i = line.indexOf('=')
    if (i < 0) return null
    const k = line.slice(0, i).trim(), v = line.slice(i + 1).trim()
    this.cur[k] = v
    if (k !== 'progress') return null
    const at = (num(this.cur.out_time_us) || 0) / 1e6
    const x = num(this.cur.speed)
    const span = this.span()
    return {
      percent: span > 0 ? Math.min(v === 'end' ? 100 : 99.9, Math.max(0, at / span * 100)) : null,
      rate: x, written: num(this.cur.total_size) || 0,
      eta: span > 0 && x > 0 ? Math.max(0, span - at) / x : null,
    }
  }
}

/** ‏wget بنقاطِ «mega»، ويبقى لروابطِ ftp ومن خلفَ وسيط. */
class WgetProgress {
  constructor() { this.total = 0 }
  feed(line) {
    const len = /^(?:Length|[^\d:]{3,20}):\s*(\d{3,})\b/.exec(line)
    if (len) { this.total = +len[1]; return null }
    const m = /^\s*(\d+)K[\s.,]+(\d+)%\s+([\d.]+)([KMG]?)/.exec(line)
    if (!m) return null
    const speed = +m[3] * ({ K: 1024, M: 1048576, G: 1073741824 }[m[4]] || 1)
    return { phase: 'downloading', percent: +m[2], done: this.total * m[2] / 100, total: this.total, speed,
      eta: this.total && speed ? this.total * (1 - m[2] / 100) / speed : null }
  }
}

module.exports = { YTDLP_ARGS, YtDlpProgress, FfmpegProgress, WgetProgress, Rate }
