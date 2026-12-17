/* GMD — إضافةُ المتصفّح: تكشفُ المقاطعَ وتُرسِلُ ما يختارُه المستخدمُ إلى البرنامجِ على الجهازِ نفسِه. */
const api = globalThis.browser ?? globalThis.chrome
const action = api.action ?? api.browserAction
const session = api.storage.session ?? api.storage.local
const PORTS = [47815, 47816, 47817]
const t = (k, ...a) => api.i18n.getMessage(k, a) || k

// ── الاتّصالُ بالبرنامج ──────────────────────────────────────────────────────
let port = 0
async function post(p, path, body, ms) {
  const r = await fetch(`http://127.0.0.1:${p}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}), signal: AbortSignal.timeout(ms),
  })
  return r.ok ? r.json() : null
}
async function hello() {
  for (const p of [...new Set([port, ...PORTS])].filter(Boolean)) {
    try { const r = await post(p, '/hello', {}, 2500); if (r?.app === 'gmd') { port = p; return r } } catch {}
  }
  port = 0
  return null
}
async function call(path, body, ms = 8000) {
  if (!port && !(await hello())) return null
  try { return await post(port, path, body, ms) } catch {
    if (path === '/info' || !(await hello())) return null
    try { return await post(port, path, body, ms) } catch { return null }
  }
}

// ── ما كُشِفَ في كلِّ لسان ────────────────────────────────────────────────────
// في `storage.session`: عاملُ الخلفيّةِ في كروم يُوقَفُ بعدَ ثوانٍ فتضيعُ متغيّراتُه
const MEDIA_EXT = /\.(mp4|m4v|webm|mkv|mov|avi|flv|wmv|mpg|mpeg|ogv|3gp|mp3|m4a|aac|ogg|oga|opus|flac|wav|m3u8|mpd)$/i
const SEGMENT = /\.(ts|m4s|cmfv|cmfa|vtt)$/i
// مواقعُ تبثُّ أجزاءً لا معنى لها مفردةً، ويتولّاها yt-dlp من عنوانِ الصفحة
const PAGE_ONLY = /(^|\.)(googlevideo\.com|youtube\.com|fbcdn\.net|cdninstagram\.com|tiktokcdn[\w-]*\.com|nflxvideo\.net)$/i
let queue = Promise.resolve()
const key = id => 'tab' + id
const listOf = async id => (await session.get(key(id)))[key(id)] || []
const change = (id, fn) => (queue = queue.then(async () => {
  const next = fn(await listOf(id))
  if (next) { await session.set({ [key(id)]: next }); badge(id, next.length) }
}).catch(() => {}))

function badge(id, n) {
  const quiet = p => p?.catch?.(() => {})
  quiet(action.setBadgeText({ tabId: id, text: n ? String(n) : '' }))
  quiet(action.setBadgeBackgroundColor({ tabId: id, color: '#a82828' }))
}

function inspect(d) {
  if (d.tabId < 0 || d.statusCode >= 400) return
  let u
  try { u = new URL(d.url) } catch { return }
  if (!/^https?:$/.test(u.protocol) || PAGE_ONLY.test(u.hostname) || SEGMENT.test(u.pathname)) return
  const h = {}
  for (const x of d.responseHeaders || []) h[x.name.toLowerCase()] = x.value || ''
  const type = (h['content-type'] || '').split(';')[0].trim().toLowerCase()
  const manifest = /mpegurl|dash\+xml/.test(type) || /\.(m3u8|mpd)$/i.test(u.pathname)
  const media = /^(video|audio)\//.test(type) && type !== 'video/mp2t'
  if (!manifest && !media && !(MEDIA_EXT.test(u.pathname) && /octet-stream|^$/.test(type))) return
  const size = +(/\/(\d+)$/.exec(h['content-range'] || '')?.[1] || h['content-length'] || 0)
  if (!manifest && size && size < 200 * 1024) return        // أصواتُ الواجهةِ ومعايناتُها
  const base = u.origin + u.pathname
  change(d.tabId, list => {
    const same = list.find(x => x.base === base)
    if (same) { if (size > same.size) { same.size = size; return list } return null }
    // قوائمُ الجودةِ الفرعيّةُ تتبعُ القائمةَ الأمّ: الأولى تكفي
    if (manifest && list.some(x => x.manifest && x.host === u.hostname && d.timeStamp - x.at < 15000)) return null
    return [...list, { url: d.url, base, host: u.hostname, type, size, manifest, audio: type.startsWith('audio/'),
      name: decodeSafe(u.pathname.split('/').pop()), at: d.timeStamp }].slice(-60)
  })
}
const decodeSafe = s => { try { return decodeURIComponent(s || '') } catch { return s || '' } }

api.webRequest.onHeadersReceived.addListener(inspect,
  { urls: ['http://*/*', 'https://*/*'], types: ['media', 'xmlhttprequest', 'object', 'other', 'main_frame', 'sub_frame'] }, ['responseHeaders'])
api.webNavigation.onCommitted.addListener(d => {
  if (d.frameId === 0) change(d.tabId, list => (list.length ? list.filter(x => x.at > d.timeStamp - 500) : null))
})
api.tabs.onRemoved.addListener(id => { session.remove(key(id)) })

// ── الإرسال ──────────────────────────────────────────────────────────────────
async function cookiesFor(url, storeId) {
  try {
    return (await api.cookies.getAll({ url, ...(storeId ? { storeId } : {}) })).map(c => ({
      name: c.name, value: c.value, domain: c.domain, path: c.path, secure: c.secure,
      httpOnly: c.httpOnly, hostOnly: c.hostOnly, expirationDate: c.expirationDate }))
  } catch { return [] }
}
/** [item.page] عنوانُ صفحةٍ يستخرجُ منها yt-dlp، فلا تُرسَلُ معه ملفّاتُ تعريفِ ارتباط. */
async function send(item, tab) {
  const body = { ...item }
  if (!item.page) {
    body.headers = { 'User-Agent': navigator.userAgent, ...(/^https?:/.test(tab?.url || item.referer || '') ? { Referer: tab?.url || item.referer } : {}) }
    body.cookies = await cookiesFor(item.url, tab?.cookieStoreId)
  }
  return !!(await call('/add', body))?.ok
}
const notify = key => api.notifications.create({ type: 'basic', iconUrl: api.runtime.getURL('icons/128.png'), title: 'GMD', message: t(key) })

// ── القائمةُ بالزرِّ الأيمن ───────────────────────────────────────────────────
function menus() {
  api.contextMenus.removeAll(() => {
    const add = (id, contexts) => api.contextMenus.create({ id, title: t(id), contexts })
    add('menuLink', ['link']); add('menuMedia', ['video', 'audio', 'image'])
    add('menuPageVideo', ['page']); add('menuPageAudio', ['page'])
  })
}
api.contextMenus.onClicked.addListener(async (info, tab) => {
  const media = /^(http|ftp)/.test(info.srcUrl || '')
  const item = info.menuItemId === 'menuLink' ? { url: info.linkUrl, kind: 'file' }
    : info.menuItemId === 'menuMedia' && media ? { url: info.srcUrl, kind: 'file' }
    : { url: info.pageUrl, kind: info.menuItemId === 'menuPageAudio' ? 'audio' : 'video', page: true, title: tab?.title }
  if (!(await send(item, tab))) notify('offline')
})

// ── تولّي تنزيلاتِ المتصفّح (بطلبِ المستخدم) ──────────────────────────────────
api.downloads?.onCreated.addListener(async d => {
  if (!(await api.storage.local.get('capture')).capture) return
  const url = d.finalUrl || d.url
  if (!/^https?:/.test(url) || d.byExtensionId || (d.state && d.state !== 'in_progress')) return
  // لا يُلغى تنزيلُ المتصفّحِ إلّا بعدَ أن يجيبَ البرنامج، وإلّا ضاعَ الملفُّ من الاثنَين
  if (!(await hello())) return
  try { await api.downloads.cancel(d.id); await api.downloads.erase({ id: d.id }) } catch { return }
  if (!(await send({ url, kind: 'file', referer: d.referrer }, null))) notify('offline')
})

api.runtime.onMessage.addListener((m, sender, reply) => {
  (async () => {
    if (m.op === 'state') return { online: !!(await hello()), media: await listOf(m.tab.id), capture: !!(await api.storage.local.get('capture')).capture }
    if (m.op === 'add') return send(m.item, m.tab)
    if (m.op === 'info') return (await call('/info', { url: m.url }, 50000))?.info || null
    if (m.op === 'show') return !!(await call('/show'))
    if (m.op === 'capture') { await api.storage.local.set({ capture: !!m.on }); return true }
  })().then(reply, () => reply(null))
  return true
})

api.runtime.onInstalled.addListener(() => { menus(); hello() })
api.runtime.onStartup.addListener(() => { menus(); hello() })
api.alarms.create('hello', { periodInMinutes: 1 })
api.alarms.onAlarm.addListener(hello)
hello()
