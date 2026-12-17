/**
 * الجسرُ بينَ إضافةِ المتصفّحِ والبرنامج: خادمٌ على 127.0.0.1 وحدَه.
 *
 * ولم يُستعمَل Native Messaging: متصفّحاتُ Flatpak معزولةٌ فلا تُشغِّلُ برنامجاً من
 * خارجِ صندوقِها، والمنفذُ المحلّيُّ يصلُ إليه الجميع.
 *
 * والحمايةُ من ثلاثةِ وجوه: لا يُقبَلُ إلّا ما مصدرُه (`Origin`) إضافةٌ — ولا تستطيعُ
 * صفحةٌ أن تزوّرَه — وفي كروم إضافتُنا بعينِها (بمفتاحِنا أو من متجرٍ أعطاها معرِّفَه)؛ ولا يُقبَلُ إلّا `Host` محلّيّ فلا يمرُّ
 * عنوانٌ أُعيدَ توجيهُه إلينا؛ ولا يحملُ الطلبُ مساراً على القرصِ ولا أمراً، بل رابطاً
 * وخياراً من قائمة.
 */
const http = require('http')

const PORTS = [47815, 47816, 47817]
const MAX_BODY = 1024 * 1024

const line = (s, n = 2000) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, n)
function webUrl(raw) {
  try { const u = new URL(String(raw)); return ['http:', 'https:', 'ftp:'].includes(u.protocol) && raw.length < 16384 ? u.toString() : null }
  catch { return null }
}

/** طلبٌ نظيفٌ من الإضافةِ أو `null`. ما لا نعرفُه يُسقَطُ ولا يُمرَّر. */
function cleanRequest(b) {
  const url = webUrl(b?.url)
  if (!url) return null
  const pick = (v, list, def) => (list.includes(v) ? v : def)
  const headers = {}
  for (const k of ['Referer', 'User-Agent']) if (b.headers?.[k]) headers[k] = line(b.headers[k])
  return {
    url, headers,
    kind: pick(b.kind, ['video', 'audio', 'file'], 'file'),
    direct: !!b.direct,
    quality: pick(b.quality, ['best', '1080p', '720p', '480p'], '1080p'),
    container: pick(b.container, ['mp4', 'webm', 'mkv', 'best'], 'mp4'),
    format: pick(b.format, ['mp3', 'm4a', 'ogg', 'opus', 'flac', 'wav'], 'mp3'),
    shrink: pick(b.shrink, ['light', 'medium', 'strong'], null),
    title: line(b.title, 300), name: line(b.name, 200), ask: !!b.ask,
    cookies: (Array.isArray(b.cookies) ? b.cookies : []).slice(0, 200).map(c => ({
      name: line(c?.name, 300), value: line(c?.value, 5000), domain: line(c?.domain, 300), path: line(c?.path || '/', 500),
      secure: !!c?.secure, httpOnly: !!c?.httpOnly, hostOnly: !!c?.hostOnly, expirationDate: +c?.expirationDate || 0,
    })).filter(c => c.name && c.domain),
  }
}

function createBridge({ chromeIds, version, onAdd, onInfo, onShow, onHello, log = () => {}, ports = PORTS }) {
  const allowedOrigin = o => chromeIds.some(id => o === `chrome-extension://${id}`) || /^moz-extension:\/\/[0-9a-f-]{36}$/i.test(o || '')

  const server = http.createServer((req, res) => {
    const reply = (code, body) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(body))
    }
    const origin = req.headers.origin
    const host = String(req.headers.host || '')
    if (host !== `127.0.0.1:${server.address()?.port}` || !allowedOrigin(origin)) return reply(403, { error: 'forbidden' })
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
      res.setHeader('Access-Control-Allow-Methods', 'POST')
      res.setHeader('Access-Control-Allow-Private-Network', 'true')
      return reply(200, {})
    }
    if (req.method !== 'POST') return reply(405, { error: 'method' })
    const peer = req.socket.remotePort
    let size = 0
    const chunks = []
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { reply(413, { error: 'too-large' }); req.destroy() } else chunks.push(c) })
    req.on('end', async () => {
      if (size > MAX_BODY) return
      let body = {}
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') } catch { return reply(400, { error: 'json' }) }
      try {
        switch (req.url) {
          case '/hello': onHello?.(peer); return reply(200, { app: 'gmd', version })
          case '/show': onShow?.(); return reply(200, { ok: true })
          case '/info': {
            const url = webUrl(body.url)
            return url ? reply(200, { info: await onInfo(url) }) : reply(400, { error: 'url' })
          }
          case '/add': {
            const r = cleanRequest(body)
            if (!r) return reply(400, { error: 'url' })
            onAdd(r)
            return reply(200, { ok: true })
          }
          default: return reply(404, { error: 'not-found' })
        }
      } catch (e) { log(`bridge: ${e.message}`); reply(500, { error: 'internal' }) }
    })
    req.on('error', () => {})
  })
  server.requestTimeout = 60000

  return {
    start: () => new Promise(resolve => {
      const tryPort = i => {
        if (i >= ports.length) { log('bridge: no free port'); return resolve(0) }
        server.once('error', e => { log(`bridge: port ${ports[i]}: ${e.code}`); tryPort(i + 1) })
        server.listen(ports[i], '127.0.0.1', () => {
          server.removeAllListeners('error')
          server.on('error', e => log(`bridge: ${e.message}`))
          resolve(server.address().port)
        })
      }
      tryPort(0)
    }),
    stop: () => { server.close(); server.closeAllConnections?.() },
  }
}

module.exports = { createBridge, cleanRequest, PORTS }
