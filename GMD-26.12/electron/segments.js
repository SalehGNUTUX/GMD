/**
 * تنزيلٌ مقسَّم.
 *
 * يُطلَبُ الملفُّ أجزاءً بترويسةِ `Range` على اتّصالاتٍ متوازية، وكلُّ جزءٍ يُكتَبُ في
 * موضعِه من ملفٍّ واحدٍ حُجِزَ حجمُه سلفاً — فالتجميعُ يقعُ أثناءَ الكتابةِ ولا نسخَ
 * بعدَه يُضاعفُ القرصَ والزمن. وحينَ يفرغُ اتّصالٌ من جزئِه يقتسمُ مع أبطأِ جزءٍ باقٍ،
 * فلا ينتظرُ الملفُّ كلُّه آخرَ اتّصالٍ بطيء.
 *
 * والخادمُ الذي لا يدعمُ المدى يُنزَّلُ منه باتّصالٍ واحد. وما انقطعَ يُستأنَفُ: مواضعُ
 * الأجزاءِ محفوظةٌ بجانبِ الملفّ، ولا تُقبَلُ إلّا إن بقيَ الملفُّ في الخادمِ كما كان
 * (الحجمُ و`ETag`).
 */
const fs = require('fs')
const path = require('path')
const http = require('http')
const https = require('https')

const MIN_PART = 1024 * 1024        // جزءٌ دونَ هذا لا يستحقُّ اتّصالاً
const STALL_MS = 30000
const MAX_TRIES = 6
const UA = 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0'

class FetchError extends Error {
  constructor(code, detail = '') { super(detail ? `${code}: ${detail}` : code); this.code = code }
}

/** ملفّاتُ تعريفِ الارتباطِ التي تخصُّ هذا المضيفَ وحدَه؛ التحويلُ إلى مضيفٍ آخرَ لا يحملُها. */
function cookieHeader(cookies, url) {
  const u = new URL(url)
  return (cookies || []).filter(c => {
    if (!c || !c.name) return false
    const d = String(c.domain || '').replace(/^\./, '').toLowerCase()
    const hostOk = c.hostOnly ? u.hostname === d : (u.hostname === d || u.hostname.endsWith('.' + d))
    if (!d || !hostOk || (c.secure && u.protocol !== 'https:')) return false
    const p = c.path || '/'
    return u.pathname === p || u.pathname.startsWith(p.endsWith('/') ? p : p + '/')
  }).map(c => `${c.name}=${c.value}`).join('; ').replace(/[\r\n]/g, '')
}

/** يطلبُ ويتبعُ التحويلَ بيدِه: http(s) وحدَهما، وعشرُ مرّاتٍ على الأكثر. */
function open(url, { headers = {}, cookies = [], signal }, hops = 0) {
  return new Promise((resolve, reject) => {
    let u
    try { u = new URL(url) } catch { return reject(new FetchError('bad-url')) }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return reject(new FetchError('bad-url'))
    const h = { 'User-Agent': UA, Accept: '*/*', 'Accept-Encoding': 'identity', ...headers }
    const ck = cookieHeader(cookies, url)
    if (ck) h.Cookie = ck
    let req
    try {
      req = (u.protocol === 'https:' ? https : http).get(u, { headers: h, agent: false, signal }, res => {
        const { statusCode: code } = res
        if (code >= 300 && code < 400 && res.headers.location) {
          res.resume()
          if (hops >= 10) return reject(new FetchError('too-many-redirects'))
          let next
          try { next = new URL(res.headers.location, url).toString() } catch { return reject(new FetchError('bad-url')) }
          return resolve(open(next, { headers, cookies, signal }, hops + 1))
        }
        res.finalUrl = url
        resolve(res)
      })
    } catch (e) { return reject(new FetchError('bad-url', e.message)) }
    req.setTimeout(STALL_MS, () => req.destroy(new FetchError('timeout')))
    req.on('error', reject)
  })
}

const MIME_EXT = {
  'application/pdf': 'pdf', 'application/zip': 'zip', 'application/x-7z-compressed': '7z',
  'application/gzip': 'gz', 'application/x-rar-compressed': 'rar', 'application/vnd.rar': 'rar',
  'application/json': 'json', 'application/epub+zip': 'epub', 'text/html': 'html', 'text/plain': 'txt',
  'application/vnd.android.package-archive': 'apk', 'application/vnd.debian.binary-package': 'deb',
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg',
  'video/mp4': 'mp4', 'video/webm': 'webm', 'video/x-matroska': 'mkv', 'video/quicktime': 'mov',
  'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg', 'audio/flac': 'flac', 'audio/wav': 'wav',
}

/** اسمٌ لا يخرجُ من مجلَّدِه ولا يختفي فيه ولا يتجاوزُ حدَّ نظامِ الملفّات. */
function sanitizeName(raw) {
  let name = String(raw || '').replace(/[\u0000-\u001f\u007f/\\]/g, '_').replace(/[:*?"<>|]/g, '_')
    .replace(/^[.\s]+/, '').replace(/[.\s]+$/, '')
  if (!name) return ''
  const ext = path.extname(name).slice(0, 20)
  let stem = name.slice(0, name.length - path.extname(name).length)
  while (Buffer.byteLength(stem + ext) > 200) stem = stem.slice(0, -1)
  return stem + ext
}

function nameFrom(res, url) {
  const cd = String(res.headers['content-disposition'] || '')
  let name = ''
  const star = /filename\*\s*=\s*(?:UTF-8|utf-8)?'[^']*'([^;]+)/.exec(cd)
  if (star) { try { name = decodeURIComponent(star[1].trim().replace(/^"|"$/g, '')) } catch {} }
  if (!name) {
    const plain = /filename\s*=\s*("(?:[^"\\]|\\.)*"|[^;]+)/i.exec(cd)
    if (plain) {
      name = plain[1].trim().replace(/^"|"$/g, '').replace(/\\(.)/g, '$1')
      // Node يقرأُ الترويساتِ latin1، وكثيرٌ من الخوادمِ ترسلُ الاسمَ UTF-8 خاماً
      const utf = Buffer.from(name, 'latin1').toString('utf8')
      if (!utf.includes('\ufffd')) name = utf
      if (/%[0-9a-f]{2}/i.test(name)) { try { name = decodeURIComponent(name) } catch {} }
    }
  }
  if (!name) {
    const last = new URL(url).pathname.split('/').pop() || ''
    try { name = decodeURIComponent(last) } catch { name = last }
  }
  name = sanitizeName(name) || 'download'
  if (!path.extname(name)) {
    const ext = MIME_EXT[String(res.headers['content-type'] || '').split(';')[0].trim().toLowerCase()]
    if (ext) name += '.' + ext
  }
  return name
}

const wait = (ms, signal) => new Promise((resolve, reject) => {
  const t = setTimeout(resolve, ms)
  signal?.addEventListener('abort', () => { clearTimeout(t); reject(new FetchError('cancelled')) }, { once: true })
})

/**
 * يُنزِّلُ [url] إلى [dir] ويُعيدُ `{ path, size, parts }`.
 * [onProgress]`({ done, total, connections })` — و`total` صفرٌ إن لم يُعلنْه الخادم.
 */
async function fetchFile({ url, dir, headers = {}, cookies = [], segments = 8, name, onProgress = () => {}, signal }) {
  const opts = { headers, cookies, signal }
  const stateFile = path.join(dir, 'gmd-parts.json')
  fs.mkdirSync(dir, { recursive: true })

  // السؤالُ الأوّلُ طلبُ بايتٍ واحد: به يُعرَفُ الحجمُ ودعمُ المدى والاسم
  let probe
  for (let i = 1; ; i++) {
    try { probe = await open(url, { ...opts, headers: { ...headers, Range: 'bytes=0-0' } }); break }
    catch (e) {
      if (signal?.aborted) throw new FetchError('cancelled')
      if (e.code === 'bad-url' || e.code === 'ENOTFOUND' || i >= 3) throw e
      await wait(1000 * i, signal)
    }
  }
  const finalUrl = probe.finalUrl
  const range = /^bytes 0-0\/(\d+)$/.exec(probe.headers['content-range'] || '')
  const ranged = probe.statusCode === 206 && range
  probe.destroy()
  probe.on('error', () => {})
  if (!ranged && probe.statusCode !== 200 && probe.statusCode !== 416) {
    throw new FetchError('http', String(probe.statusCode))
  }
  const fileName = sanitizeName(name) || nameFrom(probe, finalUrl)
  const target = path.join(dir, fileName)
  const part = path.join(dir, 'gmd-data.part')
  const total = ranged ? +range[1] : 0
  const tag = String(probe.headers.etag || probe.headers['last-modified'] || '')

  if (total) {
    const st = fs.statfsSync(dir)
    const have = fs.existsSync(part) ? fs.statSync(part).blocks * 512 : 0
    if (st.bavail * st.bsize + have < total + 8 * 1024 * 1024) throw new FetchError('no-space')
  }

  // ── بلا مدى: اتّصالٌ واحدٌ من أوّلِه ───────────────────────────────────────
  if (!ranged || total === 0) {
    let last
    for (let i = 1; i <= 3; i++) {
      try {
        const res = await open(url, opts)
        if (res.statusCode !== 200) { res.destroy(); throw new FetchError('http', String(res.statusCode)) }
        const size = +res.headers['content-length'] || 0
        let done = 0
        const out = fs.createWriteStream(part)
        await new Promise((resolve, reject) => {
          res.on('data', c => { done += c.length; onProgress({ done, total: size, connections: 1 }) })
          res.on('error', reject); out.on('error', reject)
          res.on('aborted', () => reject(new FetchError('incomplete')))
          out.on('finish', resolve)
          res.pipe(out)
        })
        if (size && done !== size) throw new FetchError('incomplete')
        fs.renameSync(part, target)
        return { path: target, size: done, parts: 1 }
      } catch (e) {
        if (signal?.aborted) throw new FetchError('cancelled')
        last = e
        if (e.code === 'http' || e.code === 'ENOSPC') break
        await wait(1500 * i, signal)
      }
    }
    throw last
  }

  // ── مقسَّم ─────────────────────────────────────────────────────────────────
  const want = Math.max(1, Math.min(32, segments | 0 || 8))
  let parts = null
  try {
    const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'))
    if (saved.total === total && saved.tag === tag && saved.tag && fs.statSync(part).size === total &&
        Array.isArray(saved.parts) && saved.parts.reduce((s, p) => s + p.end - p.start + 1, 0) === total) {
      parts = saved.parts
    }
  } catch {}
  if (!parts) {
    const n = Math.max(1, Math.min(want, Math.floor(total / MIN_PART) || 1))
    const size = Math.floor(total / n)
    parts = Array.from({ length: n }, (_, i) => {
      const start = i * size
      return { start, pos: start, end: i === n - 1 ? total - 1 : start + size - 1 }
    })
    fs.writeFileSync(part, '')
    fs.truncateSync(part, total)
  }
  const fd = await fs.promises.open(part, 'r+')
  const save = () => { try { fs.writeFileSync(stateFile, JSON.stringify({ total, tag, parts: parts.map(({ start, pos, end }) => ({ start, pos, end })) })) } catch {} }
  const doneBytes = () => parts.reduce((s, p) => s + p.pos - p.start, 0)
  let active = 0
  let limit = want
  let fatal = null
  const inner = new AbortController()
  const stop = () => inner.abort()
  signal?.addEventListener('abort', stop, { once: true })
  const report = () => onProgress({ done: doneBytes(), total, connections: active })

  const pull = async p => {
    const res = await open(url, {
      headers: { ...headers, Range: `bytes=${p.pos}-${p.end}`, ...(/^"/.test(tag) ? { 'If-Range': tag } : {}) },
      cookies, signal: inner.signal,
    })
    if (res.statusCode !== 206) {
      res.on('error', () => {}); res.destroy()
      throw new FetchError(res.statusCode === 200 ? 'changed' : 'http', String(res.statusCode))
    }
    // الخادمُ قد يُجيبُ بمدىً غيرِ المطلوب؛ كتابتُه في موضعِنا تُفسِدُ الملفَّ صامتةً
    const at = /^bytes (\d+)-/.exec(res.headers['content-range'] || '')
    if (!at || +at[1] !== p.pos) { res.on('error', () => {}); res.destroy(); throw new FetchError('http', 'range') }
    for await (const chunk of res) {
      // النهايةُ قد تتقدّمُ أثناءَ القراءةِ إن اقتسمَ اتّصالٌ آخرُ بقيّةَ الجزء
      const room = p.end - p.pos + 1
      if (room <= 0) break
      const buf = chunk.length > room ? chunk.subarray(0, room) : chunk
      await fd.write(buf, 0, buf.length, p.pos)
      p.pos += buf.length
      report()
    }
    if (p.pos <= p.end) throw new FetchError('incomplete')
  }

  const take = () => {
    const idle = parts.find(p => !p.busy && p.pos <= p.end)
    if (idle) return idle
    const slow = parts.filter(p => p.busy).sort((a, b) => (b.end - b.pos) - (a.end - a.pos))[0]
    if (!slow || slow.end - slow.pos < MIN_PART * 2) return null
    const mid = slow.pos + Math.floor((slow.end - slow.pos) / 2)
    const extra = { start: mid + 1, pos: mid + 1, end: slow.end }
    slow.end = mid
    parts.push(extra)
    return extra
  }

  const worker = async index => {
    let tries = 0
    while (!fatal && !inner.signal.aborted) {
      // خادمٌ يرفضُ كثرةَ الاتّصالاتِ (429/503) يُخفَّفُ عنه ولا يُفشَلُ التنزيل
      if (index >= limit) return
      const p = take()
      if (!p) return
      p.busy = true
      active++
      const before = p.pos
      try { await pull(p); tries = 0 }
      catch (e) {
        if (inner.signal.aborted) return
        if (p.pos > before) tries = 0
        tries++
        const status = e.code === 'http' ? +e.message.split(': ')[1] : 0
        if (['ENOSPC', 'EIO', 'changed'].includes(e.code) || [401, 403, 404, 410].includes(status) && index === 0 && tries > 1) {
          fatal = e; stop(); return
        }
        if (status && index > 0) { limit = Math.max(1, Math.min(limit, index)); return }
        if (tries >= MAX_TRIES) { fatal = e; stop(); return }
        try { await wait(Math.min(500 * 2 ** tries, 15000), inner.signal) } catch { return }
      } finally { p.busy = false; active-- }
    }
  }

  const saver = setInterval(save, 2000)
  try { await Promise.all(Array.from({ length: want }, (_, i) => worker(i))) }
  finally {
    clearInterval(saver)
    signal?.removeEventListener('abort', stop)
    await fd.close()
    save()
  }
  if (signal?.aborted) throw new FetchError('cancelled')
  if (fatal) {
    if (fatal.code === 'changed') { try { fs.unlinkSync(stateFile); fs.unlinkSync(part) } catch {} }
    throw fatal
  }
  if (parts.some(p => p.pos <= p.end)) throw new FetchError('incomplete')
  fs.renameSync(part, target)
  try { fs.unlinkSync(stateFile) } catch {}
  return { path: target, size: total, parts: parts.length }
}

module.exports = { fetchFile, sanitizeName, cookieHeader, FetchError }
