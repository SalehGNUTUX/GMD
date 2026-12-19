/**
 * مشغّلُ المهامّ.
 *
 * حالةُ كلِّ مهمّةٍ هنا في عمليّةِ main لا في الواجهة: تقرؤها النافذةُ الكبيرةُ والنوافذُ
 * المصغَّرةُ وأيقونةُ الشريطِ معاً، فإغلاقُ أيٍّ منها لا يمسُّ التنزيل.
 *
 * وكلُّ تنزيلٍ يعملُ في مجلَّدٍ خاصٍّ به داخلَ مجلَّدِ الحفظ (`.gmd-‹بصمة›`) ثمّ يُنقَلُ ما
 * اكتملَ باسمٍ لا يدهسُ غيرَه. فلا يتصادمُ تنزيلانِ لمقطعٍ واحدٍ بجودتَين، ولا يظهرُ ملفٌّ
 * ناقصٌ في المعرض، ولا يُعادُ ترميزُ ملفٍّ كانَ للمستخدمِ من قبل. والبصمةُ من الطلبِ
 * نفسِه، فإعادةُ محاولةِ ما فشلَ تجدُ ما نزلَ منه وتُكمِلُه.
 */
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { spawn } = require('child_process')
const { fetchFile, sanitizeName } = require('./segments')
const media = require('./media')
const { YTDLP_ARGS, YtDlpProgress, FfmpegProgress, WgetProgress, Rate } = require('./progress')
const { typeOf } = require('./dirs')

const MAX_OUTPUT = 200000
const KEEP_FINISHED = 60

class Slots {
  constructor(limit) { this.limit = limit; this.used = 0; this.queue = [] }
  setLimit(n) { this.limit = n; this.drain() }
  drain() {
    while (this.used < this.limit && this.queue.length) { this.used++; this.queue.shift().resolve() }
  }
  /** يُعيدُ دالّةَ إفراج. والإلغاءُ أثناءَ الانتظارِ يُخرِجُ صاحبَه من الصفّ. */
  async take(signal) {
    await new Promise((resolve, reject) => {
      const entry = { resolve }
      const abort = () => { const i = this.queue.indexOf(entry); if (i >= 0) { this.queue.splice(i, 1); reject(new Error('cancelled')) } }
      if (signal.aborted) return reject(new Error('cancelled'))
      signal.addEventListener('abort', abort, { once: true })
      entry.resolve = () => { signal.removeEventListener('abort', abort); resolve() }
      this.queue.push(entry)
      this.drain()
    })
    let released = false
    return () => { if (!released) { released = true; this.used--; this.drain() } }
  }
}

function createRunner({ ytdlp, allowed, settings, dirs, emit, log = () => {}, onFiles = () => {}, canRead = () => false, workDb, tasksDb }) {
  const jobs = new Map()          // الجاريةُ والمنتظِرة، ثمّ ما انتهى حديثاً
  const busyDirs = new Set()
  const net = new Slots(settings().parallel)
  const cpu = new Slots(1)        // ترميزانِ معاً على معالجٍ واحدٍ أبطأُ من أحدِهما بعدَ الآخر
  let quitting = false
  let dismissed = null            // آخرُ ما أُزيلَ من القائمة

  const view = j => j.state
  const live = j => j.state.status === 'running' || j.state.status === 'waiting'

  function patch(job, p, now = false) {
    Object.assign(job.state, p)
    const { phase } = job.state
    if (p.phase && !job.state.stages.includes(phase) && !['preparing', 'waiting'].includes(phase)) {
      job.state.stages = [...job.state.stages, phase]
    }
    const push = () => { job.timer = null; job.sent = Date.now(); emit('job-state', job.state) }
    if (now || p.phase || p.status) { clearTimeout(job.timer); push() }
    else if (!job.timer) job.timer = setTimeout(push, Math.max(0, 250 - (Date.now() - (job.sent || 0))))
  }

  function say(job, text, type = 'stdout') {
    job.output = (job.output + text).slice(-MAX_OUTPUT)
    emit('command-output', { jobId: job.state.jobId, title: job.state.title, data: text, type,
      jobIndex: job.state.jobIndex, jobCount: job.state.jobCount })
  }

  // ── سجلُّ مجلَّداتِ العمل: ما تركَه فشلٌ لم يُعَد يُمحى بعدَ أسبوع ─────────────
  const loadWork = () => { try { const v = JSON.parse(fs.readFileSync(workDb, 'utf8')); return Array.isArray(v) ? v : [] } catch { return [] } }
  const saveWork = v => { try { fs.mkdirSync(path.dirname(workDb), { recursive: true }); fs.writeFileSync(workDb, JSON.stringify(v.slice(-500))) } catch (e) { log(`work db: ${e.message}`) } }
  const isWork = d => path.basename(String(d)).startsWith('.gmd-')
  function dropWork(dir) {
    if (!isWork(dir)) return
    try { fs.rmSync(dir, { recursive: true, force: true }) } catch (e) { log(`work dir: ${e.message}`) }
    saveWork(loadWork().filter(e => e.dir !== dir))
  }
  function sweep(maxAge = 7 * 86400e3) {
    for (const e of loadWork()) if (e && isWork(e.dir) && !busyDirs.has(e.dir) && Date.now() - e.at > maxAge) dropWork(e.dir)
  }
  // ما نُقِلَ من قائمةٍ إلى مجلَّدِها، سطراً لكلِّ عنصر. ولا يُكتَبُ إلّا بعدَ النقل، بخلافِ أرشيفِ
  // yt-dlp الذي يُثبِتُ العنصرَ قبلَ توافقِه ونقلِه فيُتخطّى عندَ الإعادةِ وقد ضاع.
  const PLACED = 'gmd-placed.txt'
  function placedIn(work) {
    let text = ''
    try { text = fs.readFileSync(path.join(work, PLACED), 'utf8') } catch { return [] }
    return text.split('\n').flatMap(l => { try { const e = JSON.parse(l); return e.key && fs.existsSync(e.file) ? [e] : [] } catch { return [] } })
  }
  /** قائمةٌ أُلغيَت أو نقصَت: يُمحى الناقصُ ويبقى السجلّ، فلا تُنزَّلُ عندَ الإعادةِ نسخةٌ ثانيةٌ ممّا اكتمل. */
  function trimWork(dir) {
    if (!isWork(dir)) return
    if (!placedIn(dir).length) return dropWork(dir)
    try { for (const n of fs.readdirSync(dir)) if (n !== PLACED) fs.rmSync(path.join(dir, n), { recursive: true, force: true }) } catch (e) { log(`work dir: ${e.message}`) }
  }
  function openWork(base, key) {
    const dir = path.join(base, '.gmd-' + crypto.createHash('sha1').update(key).digest('hex').slice(0, 12))
    if (busyDirs.has(dir)) throw Object.assign(new Error('[gmd] duplicate'), { code: 'duplicate' })
    fs.mkdirSync(dir, { recursive: true })
    busyDirs.add(dir)
    saveWork([...loadWork().filter(e => e.dir !== dir), { dir, at: Date.now() }])
    return dir
  }

  // ── قائمةُ المهامِّ بعدَ إغلاقِ البرنامج ─────────────────────────────────────────
  //
  // تُكتَبُ عندَ كلِّ تبدُّلٍ في الحالةِ لا عندَ الخروجِ وحدَه: انقطاعُ الكهرباءِ لا يستأذن.
  // وما كانَ يعملُ يعودُ «متوقّفاً» بخطواتِه، ومجلَّدُ عملِه باقٍ فيُكمَلُ من حيثُ وقف.
  const keepHeaders = h => Object.fromEntries(Object.entries(h || {}).filter(([k]) => /^(referer|user-agent)$/i.test(k)))
  /** الخطواتُ بلا كوكيزِ المتصفّحِ ولا ترويساتِ الدخول: لا تُكتَبُ على القرص. */
  const safeSteps = steps => steps.map(({ cookies, headers, ...s }) => ({ ...s, ...(headers ? { headers: keepHeaders(headers) } : {}) }))
  function persist() {
    if (!tasksDb || quitting) return
    const list = [...jobs.values()].map(j => ({ state: j.state, request: j.request, output: j.state.status === 'failed' ? j.output.slice(-4000) : '' }))
    try {
      fs.mkdirSync(path.dirname(tasksDb), { recursive: true })
      fs.writeFileSync(tasksDb + '.tmp', JSON.stringify(list), { mode: 0o600 })
      fs.renameSync(tasksDb + '.tmp', tasksDb)
    } catch (e) { log(`tasks db: ${e.message}`) }
  }
  /** يُعيدُ ملفّاتِ ما اكتملَ وما طُلِبَ، ليعرفَها main فيُعاينَها ويُعيدَها. */
  function restore() {
    let list = []
    try { list = JSON.parse(fs.readFileSync(tasksDb, 'utf8')) } catch { return [] }
    const files = []
    for (const e of Array.isArray(list) ? list : []) {
      const s = e?.state
      if (!s?.jobId || jobs.has(s.jobId) || !Array.isArray(s.files) || !Array.isArray(s.stages)) continue
      if (s.status === 'done' && s.files.length && !s.files.some(f => fs.existsSync(f))) continue
      const job = { abort: new AbortController(), child: null, timer: null, output: String(e.output || ''), request: e.request || null, state: { ...s, speed: null, rate: null, eta: null } }
      if (live(job)) Object.assign(job.state, { status: 'cancelled', phase: 'interrupted', note: 'interrupted', endedAt: Date.now() })
      jobs.set(s.jobId, job)
      files.push(...s.files, ...(job.request?.jobs || []).map(x => x.file).filter(Boolean))
    }
    persist()
    return files.filter(f => fs.existsSync(f))
  }

  function uniquePath(wanted) {
    const ext = path.extname(wanted)
    const stem = wanted.slice(0, wanted.length - ext.length)
    let p = wanted
    for (let i = 1; fs.existsSync(p) && i < 10000; i++) p = `${stem} (${i})${ext}`
    return p
  }
  /** نقلٌ إلى الاسمِ النهائيّ. الفحصُ والنقلُ في دورةٍ واحدةٍ فلا تسبقُ مهمّةٌ أختَها بينهما. */
  async function place(file, wanted) {
    fs.mkdirSync(path.dirname(wanted), { recursive: true })
    const to = uniquePath(wanted)
    try { fs.renameSync(file, to); return to } catch (e) { if (e.code !== 'EXDEV') throw e }
    fs.closeSync(fs.openSync(to, 'wx'))
    try { await fs.promises.copyFile(file, to) } catch (e) { try { fs.unlinkSync(to) } catch {} ; throw e }
    await fs.promises.unlink(file)
    return to
  }

  // ── تشغيلُ عمليّة ──────────────────────────────────────────────────────────
  function exec(job, bin, argv, { onLine, quiet } = {}) {
    return new Promise(resolve => {
      if (job.abort.signal.aborted) return resolve(null)
      log(`Running ${job.state.jobId}: ${bin} ${JSON.stringify(argv)}`)
      let child
      // `detached` يجعلُها رأسَ مجموعةٍ فيُقتَلُ معها ما تُطلِقُه — انظر `kill`
      try { child = spawn(bin, argv, { detached: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }) }
      catch (e) { say(job, `[gmd] ${e.message}\n`, 'stderr'); return resolve(127) }
      job.child = child
      let settled = false
      const finish = code => { if (!settled) { settled = true; job.child = null; resolve(code) } }
      const reader = type => {
        let rest = ''
        const take = line => {
          const eaten = onLine ? onLine(line, type) : false
          if (!eaten && line && !quiet) say(job, line + '\n', type)
        }
        return { data: d => { const parts = (rest + d).split(/\r\n|\n|\r/); rest = parts.pop(); parts.forEach(take) },
                 end: () => { if (rest) take(rest); rest = '' } }
      }
      for (const type of ['stdout', 'stderr']) {
        const r = reader(type)
        child[type].setEncoding('utf8')
        child[type].on('data', r.data)
        child[type].on('end', r.end)
      }
      child.on('error', e => { say(job, `[gmd] ${e.message}\n`, 'stderr'); finish(127) })
      child.on('close', code => finish(code))
    })
  }

  async function withSlot(job, slots, fn) {
    if (slots.used >= slots.limit) patch(job, { status: 'waiting', phase: 'waiting', percent: null, speed: null, eta: null })
    const release = await slots.take(job.abort.signal)
    patch(job, { status: 'running' })
    try { return await fn() } finally { release() }
  }

  async function ffmpeg(job, args, { duration = 0, phase, base = 0, share = 1 } = {}) {
    const prog = new FfmpegProgress(duration, duration ? [] : args)
    if (phase) patch(job, { phase, percent: base || null, speed: null, eta: null, done: 0, total: 0, rate: null })
    return exec(job, 'ffmpeg', ['-hide_banner', '-nostdin', '-nostats', '-progress', 'pipe:1', ...args], {
      onLine: (line, type) => {
        if (type !== 'stdout') { prog.header(line); return false }
        const s = prog.feed(line)
        if (s) patch(job, { percent: s.percent === null ? null : base + s.percent * share, rate: s.rate, eta: s.eta, done: s.written })
        return true
      },
    })
  }

  /** توافقٌ أو تقليصٌ أو تحويلٌ لملفٍّ في مجلَّدِ العمل. يُعيدُ مسارَه بعدَها، ولا يُضيّعُه إن فشل. */
  async function finish(job, file, want, { keep = false, outName } = {}) {
    if (!want) return file
    const info = await media.probe(file)
    const dir = path.dirname(outName || file)
    const tag = crypto.randomBytes(4).toString('hex')
    const passlog = path.join(dir, `gmd-pass-${tag}`)
    const p = media.plan(file, info, want, passlog)
    if (!p) return file
    if (p.error || p.skip) {
      job.state.note = p.error || p.skip
      if (want.shrink && !keep) return finish(job, file, { ...want, shrink: null })
      return keep ? null : file
    }
    const tmp = path.join(dir, `gmd-finish-${tag}.${p.ext}`)
    const before = fs.statSync(file).size
    const run = async () => {
      for (let i = 0; i < p.passes.length; i++) {
        const last = i === p.passes.length - 1
        const code = await ffmpeg(job, [...p.passes[i], '-y', last ? tmp : '/dev/null'],
          { duration: p.duration, phase: p.kind, base: i * 100 / p.passes.length, share: 1 / p.passes.length })
        if (code !== 0) return code
      }
      return 0
    }
    let code
    try { code = p.encodes ? await withSlot(job, cpu, run) : await run() }
    finally {
      for (const n of fs.readdirSync(dir)) if (n.startsWith(`gmd-pass-${tag}`)) { try { fs.unlinkSync(path.join(dir, n)) } catch {} }
    }
    if (job.abort.signal.aborted || code !== 0 || !fs.existsSync(tmp) || !fs.statSync(tmp).size) {
      try { fs.unlinkSync(tmp) } catch {}
      if (job.abort.signal.aborted) throw new Error('cancelled')
      job.state.note = 'convert-failed'
      return keep ? null : file
    }
    const after = fs.statSync(tmp).size
    if (p.guard && after >= before * 0.97) {
      fs.unlinkSync(tmp)
      job.state.note = 'not-smaller'
      return keep ? null : finish(job, file, { ...want, shrink: null })
    }
    if (want.shrink) job.state.saved = { before: (job.state.saved?.before || 0) + before, after: (job.state.saved?.after || 0) + after }
    if (keep) return place(tmp, outName.replace(/\.[^./]+$/, '') + '.' + p.ext)
    const stem = file.slice(0, file.length - path.extname(file).length)
    fs.unlinkSync(file)
    const final = `${stem}.${p.ext}`
    fs.renameSync(tmp, final)
    return final
  }

  function cookieFile(dir, cookies) {
    const file = path.join(dir, 'gmd-cookies.txt')
    const clean = s => String(s ?? '').replace(/[\t\r\n]/g, '')
    const lines = cookies.map(c => [
      (c.httpOnly ? '#HttpOnly_' : '') + (c.hostOnly ? '' : '.') + clean(c.domain).replace(/^\./, ''),
      c.hostOnly ? 'FALSE' : 'TRUE', clean(c.path) || '/', c.secure ? 'TRUE' : 'FALSE',
      Math.floor(c.expirationDate || 0), clean(c.name), clean(c.value)].join('\t'))
    fs.writeFileSync(file, '# Netscape HTTP Cookie File\n' + lines.join('\n') + '\n', { mode: 0o600 })
    return file
  }

  // ── yt-dlp في مجلَّدِ عمل ───────────────────────────────────────────────────
  async function runSite(job, step) {
    const { args = [], url, dest, out, want, playlist, clip } = step
    const work = openWork(dest, JSON.stringify([url, args, out, want, clip, playlist]))
    // في إعادةِ محاولةٍ: ما نزلَ من القائمةِ من قبلُ محسوبٌ منها
    const files = playlist ? placedIn(work).map(e => e.file) : []
    let keepWork = false, begun = false, madeDir = ''
    if (files.length) { onFiles(files, { url, job: job.state }); patch(job, { ready: files.length, folder: path.dirname(files[0]) }) }
    try {
      const attempt = async (section, plain = false) => {
        let key = ''
        let chain = Promise.resolve()
        let failure = null
        const prog = new YtDlpProgress()
        const wants = section || !clip ? want : { ...(want || {}), trim: clip }
        const argv = [...YTDLP_ARGS]
        if (section) argv.push('--download-sections', `*${clip.from}-${clip.to}`)
        // `dashy` يعرضُ روابطَ يوتيوب مجزَّأةً فيعملُ عليها التقسيم؛ وبلا ذلك رابطٌ واحدٌ باتّصالٍ واحد
        else if (settings().segments > 1) {
          argv.push('-N', String(settings().segments))
          if (!plain) argv.push('--extractor-args', 'youtube:formats=dashy')
        }
        if (playlist) {
          const archive = path.join(work, 'gmd-archive.txt')
          fs.writeFileSync(archive, placedIn(work).map(e => e.key + '\n').join(''))
          argv.unshift('--print', 'before_dl:GMDN|%(filename)s', '--print', 'after_move:GMDK|%(extractor_key)s|%(id)s')
          argv.push('--ignore-errors', '--download-archive', archive)
        }
        else argv.push('--no-playlist')
        for (const [k, v] of Object.entries(step.headers || {})) argv.push('--add-headers', `${k}:${v}`)
        if (step.cookies?.length) argv.push('--cookies', cookieFile(work, step.cookies))
        argv.push('-P', work, '-o', out || '%(title).180B.%(ext)s', ...args, '--', url)

        // الصورةُ ثمّ الصوتُ يُقتَصّانِ متتابعَين وعدّادُ كلٍّ من الصفر، فلا تُعرَضُ إلّا أعلى نسبة
        let clipBest = 0
        const code = await withSlot(job, net, () => exec(job, ytdlp, argv, {
          onLine: line => {
            if (section) {
              const m = /time=(\d+):(\d+):([\d.]+)/.exec(line)
              if (m) {
                clipBest = Math.max(clipBest, Math.min(99, (m[1] * 3600 + m[2] * 60 + +m[3]) / (clip.to - clip.from) * 100))
                patch(job, { phase: 'downloading', percent: clipBest })
                return true
              }
            }
            if (line.startsWith('GMDK|')) {
              // صيغةُ سطرِ الأرشيفِ عندَ yt-dlp: اسمُ المستخرِجِ بحروفٍ صغيرةٍ ثمّ المعرِّف
              const [, site, ...rest] = line.split('|')
              key = `${site.toLowerCase()} ${rest.join('|')}`
              return true
            }
            if (line.startsWith('GMDN|')) {
              // مجلَّدُ القائمةِ يُنشَأُ مع أوّلِ عنصرٍ لا بعدَ اكتمالِه، فيُفتَحُ ويُرى ما يصلُ إليه
              const rel = path.relative(work, path.dirname(line.slice(5)))
              if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
                const folder = path.join(dest, rel)
                try { if (fs.mkdirSync(folder, { recursive: true })) madeDir = folder } catch (e) { log(`playlist folder: ${e.message}`) }
                patch(job, { folder })
              }
              return true
            }
            const s = prog.feed(line)
            if (!s) return false
            if (line.startsWith('GMDI|')) begun = true
            if (s.file) {
              const id = key
              key = ''
              const rel = path.relative(work, s.file)
              if (!rel.startsWith('..')) {
                chain = chain.then(async () => {
                  const done = await finish(job, s.file, wants)
                  const to = await place(done, path.join(dest, path.relative(work, done)))
                  files.push(to)
                  if (playlist) {
                    if (id) fs.appendFileSync(path.join(work, PLACED), JSON.stringify({ key: id, file: to }) + '\n')
                    patch(job, { ready: files.length })
                  }
                  onFiles([to], { url, job: job.state })
                }).catch(e => { failure = failure || e })
              }
              return true
            }
            const { title, ...rest } = s
            if (title && !playlist) rest.title = title
            if (rest.title) job.state.title = rest.title
            delete rest.title
            if (Object.keys(rest).length) patch(job, rest)
            return !/Downloading (?:item|video) \d+ of/.test(line)
          },
        }))
        await chain
        if (failure) throw failure
        return code
      }

      patch(job, { phase: 'preparing' })
      let code = await attempt(!!clip)
      if (clip && code !== 0 && !job.abort.signal.aborted && !files.length) {
        // بعضُ المواقعِ ترفضُ الطلبَ الجزئيّ: تُنزَّلُ المادّةُ كاملةً ثمّ تُقتَصُّ في الجهاز
        say(job, '[gmd] partial download refused — downloading in full, then trimming\n')
        code = await attempt(false)
      }
      // ما تعذّرَ يُعادُ مرّةً من تلقائِه بالطريقةِ العاديّةِ لا المجزَّأة، وما اكتملَ يُتخطّى
      if (code !== 0 && code !== null && begun && !clip && !job.abort.signal.aborted) {
        say(job, '[gmd] some downloads failed — trying them once more\n')
        patch(job, { phase: 'preparing', percent: null, speed: null, eta: null })
        code = await attempt(false, true)
      }
      // عنصرٌ محجوبٌ في قائمةٍ يُخرِجُ الأداةَ بغيرِ صفرٍ وقد نزلَ ما سواه
      const ok = code === 0 ? (files.length > 0 || playlist) : (playlist && files.length > 0)
      if (code !== 0 && ok) job.state.note = 'partial'
      keepWork = code !== 0
      return { code: ok ? 0 : (code || 1), files }
    } catch (e) { keepWork = true; throw e }
    finally {
      busyDirs.delete(work)
      try { fs.unlinkSync(path.join(work, 'gmd-cookies.txt')) } catch {}
      if (!keepWork) dropWork(work)
      else if (job.abort.signal.aborted && !quitting) trimWork(work)
      // لم يصلْ إليه شيء: لا يُترَكُ مجلَّدٌ فارغ. و`rmdir` لا يمحو ما فيه ملفّ
      if (madeDir && !files.length) { try { fs.rmdirSync(madeDir) } catch {} ; patch(job, { folder: '' }) }
    }
  }

  // ── رابطٌ مباشر ────────────────────────────────────────────────────────────
  async function runFetch(job, step) {
    const { url, headers, cookies, dest, want } = step
    const base = dest || dirs.base
    const work = openWork(base, JSON.stringify(['fetch', url]))
    let keepWork = true
    try {
      patch(job, { phase: 'preparing' })
      const rate = new Rate()
      const proxied = ['http_proxy', 'https_proxy', 'all_proxy'].some(k => process.env[k] || process.env[k.toUpperCase()])
      const got = await withSlot(job, net, async () => {
        patch(job, { phase: 'downloading' })
        if (/^ftps?:/i.test(url) || proxied) {
          const bar = new WgetProgress()
          const extra = Object.entries(headers || {}).flatMap(([k, v]) => ['--header', `${k}: ${v}`])
          if (cookies?.length) extra.push('--load-cookies', cookieFile(work, cookies))
          const code = await exec(job, 'wget', ['--progress=dot:mega', '--content-disposition', ...extra, '-P', work, '--', url], {
            onLine: line => { const s = bar.feed(line); if (s) patch(job, s); return !!s },
          })
          if (code !== 0) return null
          const name = fs.readdirSync(work).find(n => !n.startsWith('gmd-'))
          return name ? { path: path.join(work, name) } : null
        }
        return fetchFile({
          url, dir: work, headers, cookies, name: step.name, segments: settings().segments, signal: job.abort.signal,
          onProgress: ({ done, total, connections }) => {
            const speed = rate.push(done)
            patch(job, { done, total, connections, speed, percent: total ? done / total * 100 : null,
              eta: total && speed ? (total - done) / speed : null })
          },
        })
      })
      if (!got) return { code: 1, files: [] }
      const file = await finish(job, got.path, want)
      const name = sanitizeName(path.basename(file)) || 'download'
      const to = await place(file, path.join(dest || dirs.get(typeOf(name)), name))
      keepWork = false
      job.state.savePath = path.dirname(to)
      onFiles([to], { url, direct: true, job: job.state })
      return { code: 0, files: [to] }
    } finally {
      busyDirs.delete(work)
      try { fs.unlinkSync(path.join(work, 'gmd-cookies.txt')) } catch {}
      if (!keepWork || (job.abort.signal.aborted && !quitting)) dropWork(work)
    }
  }

  // ── تقليصُ ملفٍّ محلّيّ أو جعلُه متوافقاً ─────────────────────────────────────
  async function runFinish(job, step) {
    const file = path.resolve(String(step.file || ''))
    if (!canRead(file)) { say(job, `[gmd] refused: ${file}\n`, 'stderr'); return { code: 1, files: [] } }
    fs.mkdirSync(step.dest, { recursive: true })
    patch(job, { phase: 'preparing' })
    const stem = path.basename(file, path.extname(file))
    const out = await finish(job, file, step.want, { keep: true, outName: path.join(step.dest, `${stem}${step.suffix || ''}.tmp`) })
    if (!out || out === file) {
      // لا شيءَ يُصنَع: الملفُّ متوافقٌ أو صغيرٌ أصلاً. وليس ذلك فشلاً
      if (job.state.note === 'convert-failed' || job.state.note === 'target-too-small') return { code: 1, files: [] }
      job.state.note = job.state.note || 'already-ok'
      return { code: 0, files: [] }
    }
    onFiles([out], { job: job.state })
    return { code: 0, files: [out] }
  }

  async function runBin(job, step) {
    const argv = Array.isArray(step.args) ? step.args.map(String) : []
    if (step.bin === 'ffmpeg') {
      const copy = argv.some((a, i) => a === '-c' && argv[i + 1] === 'copy')
      const go = () => ffmpeg(job, argv, { phase: copy ? 'finalizing' : 'converting' })
      return { code: copy ? await go() : await withSlot(job, cpu, go), files: step.outFile ? [step.outFile] : [] }
    }
    if (step.bin === ytdlp) {
      const prog = new YtDlpProgress()
      patch(job, { phase: 'preparing' })
      return { files: [], code: await withSlot(job, net, () => exec(job, ytdlp, [...YTDLP_ARGS, '-N', String(settings().segments), ...argv], {
        onLine: line => {
          const s = prog.feed(line)
          if (!s) return false
          const { title, file, ...rest } = s
          if (Object.keys(rest).length) patch(job, rest)
          return !/Downloading (?:item|video) \d+ of/.test(line)
        },
      })) }
    }
    return { code: await exec(job, step.bin, argv), files: [] }
  }

  /** ما يُعرَضُ عن الناتجِ في «متابعة المهامّ»: حجمُه كلُّه، ودقّةُ أوّلِه ومدّتُه وترميزُه. */
  async function describe(files) {
    if (!files.length) return null
    const size = files.reduce((n, f) => { try { return n + fs.statSync(f).size } catch { return n } }, 0)
    const p = ['video', 'audio'].includes(typeOf(files[0])) ? await media.probe(files[0]) : null
    return { size, duration: p?.duration || 0, width: p?.video?.width || 0, height: p?.video?.height || 0, fps: p?.video?.fps || 0,
      vcodec: p?.video?.codec || '', acodec: p?.audio?.codec || '', abitrate: p?.audio?.bitrate || 0 }
  }

  // ── نداءُ التشغيل ──────────────────────────────────────────────────────────
  async function run({ jobs: steps0, title, jobId, kind, url, savePath, mini, meta }) {
    const steps = Array.isArray(steps0) ? steps0.filter(s => s && (s.bin || s.op)) : []
    const id = String(jobId || `job-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`)
    const refuse = output => ({ success: false, output, code: null, cancelled: false, jobId: id, files: [] })
    if (!steps.length) return refuse('')
    if (jobs.has(id) && live(jobs.get(id))) return refuse('[gmd] a job with this id is already running\n')

    const first = steps[0]
    const job = {
      abort: new AbortController(), child: null, output: '', timer: null,
      request: { jobs: safeSteps(steps), title, savePath, meta: meta || {} },
      state: {
        jobId: id, kind: String(kind || 'local'), title: String(title || ''), url: String(url || ''), savePath: savePath || '',
        status: 'running', phase: 'preparing', percent: null, done: 0, total: 0, speed: null, rate: null, eta: null,
        item: 0, itemCount: 0, ready: 0, folder: '', jobIndex: 1, jobCount: steps.length, connections: 0, files: [], note: null, saved: null, about: null,
        error: null, startedAt: Date.now(), endedAt: 0,
        stages: first.op === 'fetch' || first.bin === ytdlp ? ['downloading'] : [],
      },
    }
    jobs.set(id, job)
    persist()
    emit('job-state', job.state)
    if (mini) emit('job-opened', job.state)

    let code = 0, failed = false, failure = ''
    try {
      for (let i = 0; i < steps.length; i++) {
        if (job.abort.signal.aborted) break
        const step = steps[i]
        job.state.jobIndex = i + 1
        // المُصيِّرُ لا يُشغِّلُ إلّا أدواتِنا: نداءٌ يقبلُ أيَّ برنامجٍ بابٌ مفتوحٌ لكلِّ
        // من وصلَ إلى الصفحة — صفحةٌ سُحِبت إلى النافذةِ أو ثغرةٌ في محرِّكِ العرض.
        if (step.bin && !allowed.has(step.bin)) {
          say(job, `[gmd] refused to run: ${step.bin}\n`, 'stderr'); failed = true; break
        }
        const r = step.op === 'fetch' ? await runFetch(job, step)
          : step.op === 'finish' ? await runFinish(job, step)
          : step.bin === ytdlp && step.dest ? await runSite(job, step)
          : await runBin(job, step)
        code = r.code
        // null و130 و143: أُوقِفَ ولم يفشل
        if (code === null || code === 130 || code === 143) { job.abort.abort(); break }
        if (code !== 0) { failed = true; break }
        if (step.outFile && !fs.existsSync(step.outFile)) {
          say(job, `[gmd] expected output file was not created: ${step.outFile}\n`, 'stderr'); failed = true; break
        }
        if (step.outFile) onFiles([step.outFile], { job: job.state })
        job.state.files = [...job.state.files, ...r.files]
      }
    } catch (e) {
      if (!job.abort.signal.aborted) {
        failed = true
        failure = e.code || ''
        say(job, `ERROR: [gmd] ${e.message}\n`, 'stderr')
        log(`job ${id}: ${e.stack || e.message}`)
      }
    }

    const cancelled = job.abort.signal.aborted
    if (!cancelled && (failed || job.state.note === 'partial')) {
      const why = job.output.split('\n').filter(l => /^ERROR/.test(l)).slice(-20).map(l => l.slice(0, 400))
      log(`job ${id} ${failed ? 'failed' : 'partial'} (code ${code})${why.length ? '\n  ' + why.join('\n  ') : ''}`)
    }
    const success = !cancelled && !failed
    if (success) job.state.about = await describe(job.state.files).catch(() => null)
    clearTimeout(job.timer)
    patch(job, {
      status: cancelled ? 'cancelled' : success ? 'done' : 'failed', phase: cancelled ? 'cancelled' : success ? 'done' : 'failed',
      percent: success ? 100 : job.state.percent, speed: null, eta: null, rate: null, endedAt: Date.now(),
      error: success || cancelled ? null : (failure || 'failed'),
    }, true)
    job.state.stages = job.state.stages.filter(s => !['done', 'failed', 'cancelled'].includes(s))
    emit('job-state', job.state)
    const result = { jobId: id, title: job.state.title, success, output: job.output, cancelled, code: cancelled ? null : code,
      files: job.state.files, note: job.state.note, saved: job.state.saved, savePath: job.state.savePath, error: job.state.error }
    emit('command-done', result)
    const ended = [...jobs.values()].filter(j => !live(j))
    ended.slice(0, Math.max(0, ended.length - KEEP_FINISHED)).forEach(j => jobs.delete(j.state.jobId))
    persist()
    return result
  }

  function kill(id) {
    const job = jobs.get(String(id))
    if (!job || !live(job)) return false
    job.abort.abort()
    const child = job.child
    if (child) {
      // الإشارةُ لمجموعةِ العمليّةِ كلِّها: yt-dlp يُطلِقُ ffmpeg، وقتلُ الأبِ وحدَه يتركُه يتيماً
      const signal = sig => { try { process.kill(-child.pid, sig) } catch { try { child.kill(sig) } catch {} } }
      signal('SIGTERM')
      setTimeout(() => signal('SIGKILL'), 2000).unref?.()
    }
    return true
  }
  const active = () => [...jobs.values()].filter(live)

  return {
    run, kill, sweep, restore, uniquePath,
    request: id => jobs.get(String(id))?.request || null,
    killAll: (quit = false) => { if (quit) { persist(); quitting = true } const l = active(); l.forEach(j => kill(j.state.jobId)); return l.length > 0 },
    active: () => active().map(view),
    list: () => [...jobs.values()].map(view),
    get: id => jobs.get(String(id))?.state || null,
    output: id => jobs.get(String(id))?.output || '',
    clear: id => { for (const j of [...jobs.values()]) if (!live(j) && (!id || j.state.jobId === id)) jobs.delete(j.state.jobId); persist() },
    /** يُزيلُ من القائمةِ ويحفظُ ما أزال، فيُرجَعُ بـ`putBack` في مهلةِ التراجع. وبلا [ids] كلُّ ما انتهى. */
    dismiss: ids => {
      const gone = [...jobs.values()].filter(j => !live(j) && (!ids || ids.includes(j.state.jobId)))
      gone.forEach(j => jobs.delete(j.state.jobId))
      if (gone.length) dismissed = { token: crypto.randomBytes(6).toString('hex'), jobs: gone }
      persist()
      return gone.length ? { token: dismissed.token, ids: gone.map(j => j.state.jobId) } : null
    },
    lastDismissed: () => (dismissed ? { token: dismissed.token, count: dismissed.jobs.length } : null),
    putBack: token => {
      if (!dismissed || dismissed.token !== token) return []
      const back = dismissed.jobs.filter(j => !jobs.has(j.state.jobId))
      back.forEach(j => jobs.set(j.state.jobId, j))
      dismissed = null
      persist()
      return back.map(view)
    },
    setParallel: n => net.setLimit(n),
  }
}

module.exports = { createRunner, Slots }
