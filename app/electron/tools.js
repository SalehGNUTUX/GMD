/**
 * تحديثُ yt-dlp من تلقائِه في الخلفيّة: عندَ كلِّ فتحٍ ثمّ كلَّ بضعِ ساعات.
 *
 * المواقعُ تتبدّلُ أسرعَ من أيِّ إصدار، ونسخةٌ قديمةٌ تفشلُ برسائلَ لا تدلُّ على سببِها. فلا
 * يُترَكُ للمستخدمِ أن يتذكّرَ زرّاً في الإعدادات.
 *
 *  - رقمُ آخرِ نسخةٍ من تحويلِ `releases/latest` لا من واجهةِ GitHub المحدودةِ بستّينَ طلباً.
 *  - يُطابَقُ ما نزلَ ببصمتِه المنشورة، ثمّ **يُجرَّبُ** قبلَ أن يحلَّ محلَّ القديم: نسخةٌ لا
 *    تعملُ ببايثونِ الجهازِ لا تُسقِطُ ما كانَ يعمل.
 *  - ولا يُبدَّلُ من تحتِ عملٍ جارٍ: yt-dlp أرشيفٌ يقرأُ منه بايثون أثناءَ عملِه. فيبقى
 *    المنزَّلُ بجانبِه حتّى يفرغَ البرنامج.
 *
 * وffmpeg من مستودعِ التوزيعةِ وبكلمةِ السرّ، فتحديثُه مع تحديثِ النظامِ لا من هنا.
 */
const { execFile } = require('child_process')
const crypto = require('crypto')
const fs = require('fs')
const https = require('https')

const BASE = 'https://github.com/yt-dlp/yt-dlp/releases'
const EVERY = 6 * 60 * 60 * 1000

/** ‏`2026.12.15` و`2026.12.15.232843` أجزاءً تُقارَنُ عدداً. */
const newer = (a, b) => {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number)
  if (!x.length || x.some(Number.isNaN) || y.some(Number.isNaN)) return false
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0)
  return false
}

function get(url, { head = false, hops = 5 } = {}) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, { method: head ? 'HEAD' : 'GET', headers: { 'User-Agent': 'GMD' } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume()
        if (head) { resolve(res.headers.location); return }
        const next = new URL(res.headers.location, url)
        if (next.protocol !== 'https:' || !hops) { reject(new Error('bad redirect')); return }
        get(next.href, { hops: hops - 1 }).then(resolve, reject); return
      }
      if (res.statusCode !== 200) { res.resume(); reject(new Error(`HTTP ${res.statusCode}`)); return }
      const chunks = []
      let size = 0
      res.on('data', c => { chunks.push(c); size += c.length; if (size > 64e6) req.destroy(new Error('too large')) })
      res.on('end', () => resolve(Buffer.concat(chunks)))
      res.on('error', reject)
    })
    req.setTimeout(60000, () => req.destroy(new Error('timeout')))
    req.on('error', reject)
    req.end()
  })
}

function createTools({ file, busy, log, onUpdated = () => {}, fetch = get }) {
  const staged = file + '.new'
  let running = null, ready = null

  const versionOf = f => new Promise(resolve =>
    execFile(f, ['--version'], { timeout: 60000 }, (e, out) => resolve(e ? null : String(out).trim())))

  /** أرشيفُ بايثون الذي يُنزِّلُه GMD. وما ربطَه صاحبُه من pip أو التوزيعةِ لا يُدهَس. */
  function ours() {
    try {
      if (!fs.lstatSync(file).isFile()) return false
      const fd = fs.openSync(file, 'r'), head = Buffer.alloc(64)
      fs.readSync(fd, head, 0, 64, 0); fs.closeSync(fd)
      const line = head.toString('latin1')
      return line.startsWith('#!') && line.slice(0, 64).includes('python') && line.includes('\nPK')
    } catch (e) { return false }
  }

  /** يضعُ المنزَّلَ مكانَ القديمِ إن فرغَ البرنامج. والفحصُ والنقلُ متتاليانِ بلا انتظارٍ بينهما. */
  function apply() {
    if (!ready || busy()) return false
    const version = ready
    ready = null
    try { fs.renameSync(staged, file) } catch (e) { log(`yt-dlp update: ${e.message}`); return false }
    log(`yt-dlp updated to ${version}`)
    onUpdated(version)
    return true
  }

  async function work() {
    if (ready) return apply() ? 'updated' : 'waiting'
    if (!ours()) return 'skipped'
    const have = await versionOf(file)
    const latest = /\/tag\/([\d.]+)$/.exec(String(await fetch(`${BASE}/latest`, { head: true })))?.[1]
    if (!latest) throw new Error('no version')
    // نسخةٌ لا تُجيبُ برقمِها معطوبةٌ فتُستبدَل
    if (have && !newer(latest, have)) return 'current'
    const [body, sums] = await Promise.all([
      fetch(`${BASE}/download/${latest}/yt-dlp`), fetch(`${BASE}/download/${latest}/SHA2-256SUMS`)])
    const want = /^([0-9a-f]{64})\s+\*?yt-dlp$/m.exec(sums.toString())?.[1]
    if (!want || crypto.createHash('sha256').update(body).digest('hex') !== want) throw new Error('checksum mismatch')
    fs.writeFileSync(staged, body, { mode: 0o755 })
    fs.chmodSync(staged, 0o755)
    if (await versionOf(staged) !== latest) {
      fs.unlinkSync(staged)
      throw new Error(`${latest} does not run on this system`)
    }
    ready = latest
    return apply() ? 'updated' : 'waiting'
  }

  /** طلبانِ معاً طلبٌ واحد. ولا يرمي: عملٌ صامتٌ لا يُزعِجُ بشبكةٍ مقطوعة. */
  function update() {
    running ||= work().catch(e => { log(`yt-dlp update failed: ${e.message}`); return 'failed' })
      .finally(() => { running = null })
    return running
  }

  function start(enabled) {
    const tick = () => { if (enabled()) update() }
    setTimeout(tick, 8000)
    setInterval(tick, EVERY)
  }
  return { update, apply, start, version: () => versionOf(file) }
}

module.exports = { createTools, _newer: newer }
