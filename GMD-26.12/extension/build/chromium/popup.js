const api = globalThis.browser ?? globalThis.chrome
const t = (k, ...a) => api.i18n.getMessage(k, a) || k
const $ = id => document.getElementById(id)
const ask = msg => new Promise(r => { const p = api.runtime.sendMessage(msg, x => { void api.runtime.lastError; r(x) }); p?.then?.(r, () => r(null)) })
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e }

document.documentElement.lang = api.i18n.getUILanguage()
document.documentElement.dir = t('dir')
document.querySelectorAll('[data-t]').forEach(e => { e.textContent = t(e.dataset.t) })
document.querySelectorAll('[data-tip]').forEach(e => { e.title = t(e.dataset.tip) })
$('find').placeholder = t('find')

const size = n => { if (!n) return ''; const u = ['B', 'KB', 'MB', 'GB']; let i = 0; while (n >= 1024 && i < 3) { n /= 1024; i++ } return n.toFixed(i > 1 ? 1 : 0) + ' ' + u[i] }
const select = (opts, value) => { const s = el('select'); for (const [v, label] of opts) s.append(el('option', { value: v, textContent: label, selected: v === value })); return s }

let tab
/** بطاقةُ مقطع: النوعُ ثمّ خياراتُه، وهي خياراتُ البرنامجِ نفسُها. */
function card({ url, name, meta, page, manifest, audio }) {
  const modes = [...(page || manifest ? [] : [['file', t('asIs')]]), ...(audio ? [] : [['video', t('video')]]), ['audio', t('audio')]]
  let mode = modes[0][0]
  const quality = select([['1080p', '1080p'], ['720p', '720p'], ['480p', '480p'], ['best', t('best')]], '1080p')
  const container = select([['mp4', t('mp4')], ['webm', 'WEBM'], ['mkv', 'MKV'], ['best', t('original')]], 'mp4')
  const format = select(['mp3', 'm4a', 'ogg', 'opus', 'flac', 'wav'].map(f => [f, f.toUpperCase()]), 'mp3')
  const shrink = select([['', t('noShrink')], ['light', t('shrinkLight')], ['medium', t('shrinkMedium')], ['strong', t('shrinkStrong')]], '')
  const where = el('input', { type: 'checkbox' })
  const seg = el('div', { className: 'seg' })
  const opts = el('div', { className: 'row' })
  const draw = () => {
    seg.replaceChildren(...modes.map(([id, label]) => el('button', { textContent: label, className: id === mode ? 'on' : '', onclick: () => { mode = id; draw() } })))
    opts.replaceChildren(...(mode === 'video' ? [...(page || manifest ? [quality] : []), container, shrink] : mode === 'audio' ? [format, shrink] : []))
  }
  draw()
  const go = el('button', { className: 'main', textContent: t('download'), onclick: async () => {
    go.disabled = true
    const ok = await ask({ op: 'add', tab, item: { url, page, kind: mode, direct: !page && !manifest, title: page || manifest ? name : '', name: manifest ? name : '',
      quality: quality.value, container: container.value, format: format.value, shrink: shrink.value, ask: where.checked } })
    go.textContent = ok ? t('sent') : t('failed')
    setTimeout(() => { go.disabled = false; go.textContent = t('download') }, 2500)
  } })
  const title = el('div', { className: 'name', textContent: name, dir: 'auto' })
  const info = el('div', { className: 'meta', textContent: meta })
  return { node: el('div', { className: 'card' }, title, info, seg, opts, el('label', {}, where, ' ' + t('chooseFolder')), go), title, info }
}

// ── الروابط ──────────────────────────────────────────────────────────────────
/** تجري في الصفحةِ نفسِها، فلا تستعملُ شيئاً من خارجِها. */
function collect() {
  const out = new Map()
  for (const a of document.querySelectorAll('a[href], area[href]')) {
    if (/^(https?|ftp):/.test(a.href) && !out.has(a.href)) out.set(a.href, (a.textContent || '').trim().slice(0, 120))
    if (out.size > 5000) break
  }
  for (const m of document.querySelectorAll('video, audio, source')) {
    const u = m.currentSrc || m.src
    if (/^https?:/.test(u || '')) out.set(u, '')
  }
  return [...out]
}
async function pageLinks() {
  try {
    if (api.scripting) {
      const r = await api.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: collect })
      return r.flatMap(x => x.result || [])
    }
    return (await api.tabs.executeScript(tab.id, { code: `(${collect})()`, allFrames: true })).flat()
  } catch { return [] }
}
const BY_EXT = new Map(Object.entries(GMD_KINDS).flatMap(([k, l]) => l.map(e => [e, k])))
const PAGES = new Set(['html', 'htm', 'mhtml'])
function kindOf(url) {
  let name = ''
  try { name = decodeURIComponent(new URL(url).pathname.split('/').pop()) } catch { return null }
  const ext = /\.([a-z0-9]{1,11})$/i.exec(name)?.[1]?.toLowerCase()
  return ext && BY_EXT.has(ext) && !PAGES.has(ext) ? { name, ext, kind: BY_EXT.get(ext) } : null
}

let links = []
const picked = new Set()
function drawLinks() {
  const q = $('find').value.trim().toLowerCase(), type = $('type').value
  const shown = links.filter(l => (!type || l.kind === type) && (!q || (l.name + l.text + l.url).toLowerCase().includes(q)))
  $('linkList').replaceChildren(...(shown.length ? shown.map(l => el('label', { className: 'link', title: l.url },
    el('input', { type: 'checkbox', checked: picked.has(l.url), onchange: e => { e.target.checked ? picked.add(l.url) : picked.delete(l.url); count() } }),
    el('span', { textContent: l.name, dir: 'auto' }), el('b', { textContent: l.ext }))) : [el('p', { className: 'empty', textContent: t('noLinks') })]))
  $('all').checked = shown.length > 0 && shown.every(l => picked.has(l.url))
  $('all').onchange = e => { shown.forEach(l => (e.target.checked ? picked.add(l.url) : picked.delete(l.url))); drawLinks() }
  count()
}
const count = () => { $('getLinks').disabled = !picked.size; $('getLinks').textContent = `${t('downloadPicked')} (${picked.size})` }
$('find').oninput = drawLinks
$('type').onchange = drawLinks
$('getLinks').onclick = async () => {
  const urls = [...picked]
  picked.clear(); drawLinks()
  let ok = true
  for (const url of urls) ok = (await ask({ op: 'add', tab, item: { url, kind: 'file', direct: true } })) && ok
  $('getLinks').textContent = ok ? t('sent') : t('failed')
}

document.querySelectorAll('nav button').forEach(b => { b.onclick = () => {
  document.querySelectorAll('nav button').forEach(x => x.classList.toggle('on', x === b))
  $('media').hidden = b.dataset.tab !== 'media'; $('links').hidden = b.dataset.tab !== 'links'
} })
$('open').onclick = () => ask({ op: 'show' })
$('launch').onclick = () => api.tabs.create({ url: 'gmd://open' })
$('capture').onchange = e => ask({ op: 'capture', on: e.target.checked })

;(async () => {
  tab = (await api.tabs.query({ active: true, currentWindow: true }))[0]
  const st = await ask({ op: 'state', tab })
  $('state').textContent = st?.online ? t('online') : t('offlineShort')
  $('state').className = st?.online ? 'on' : ''
  $('offline').hidden = !!st?.online
  $('capture').checked = !!st?.capture

  const web = /^https?:/.test(tab?.url || '')
  const page = web && card({ url: tab.url, name: tab.title || tab.url, meta: t('thisPage'), page: true })
  const found = (st?.media || []).slice().reverse().map(m => card({ ...m,
    // ‏«master.m3u8» ليس اسماً لأحد: للبثِّ عنوانُ صفحتِه
    name: (m.manifest && tab?.title) || m.name || m.host,
    meta: [m.manifest ? `${t('stream')} · ${m.name}` : size(m.size), m.host].filter(Boolean).join(' · ') }).node)
  $('media').replaceChildren(...(page ? [page.node] : []), ...found, ...(page || found.length ? [] : [el('p', { className: 'empty', textContent: t('nothing') })]))
  $('nMedia').textContent = found.length ? `(${found.length})` : ''

  if (web) {
    links = (await pageLinks()).map(([url, text]) => ({ url, text, ...(kindOf(url) || {}) })).filter(l => l.kind)
    links = [...new Map(links.map(l => [l.url, l])).values()]
  }
  const kinds = [...new Set(links.map(l => l.kind))]
  $('type').replaceChildren(el('option', { value: '', textContent: t('allTypes') }), ...kinds.map(k => el('option', { value: k, textContent: t('kind_' + k) })))
  $('nLinks').textContent = links.length ? `(${links.length})` : ''
  drawLinks()

  // أيعرفُ yt-dlp هذه الصفحة؟ الجوابُ يأتي بعدَ ثوانٍ، والزرُّ يعملُ من دونِه
  if (page && st?.online) {
    page.info.textContent = t('checking')
    const info = await ask({ op: 'info', url: tab.url })
    page.info.textContent = info ? [info.duration, info.uploader].filter(x => x && x !== '—').join(' · ') : t('noPageVideo')
    if (info?.title && info.title !== '—') page.title.textContent = info.title
    // لا مقطعَ في الصفحةِ نفسِها وكُشِفَ غيرُه: ما كُشِفَ أوّلاً
    else if (!info && found.length) $('media').append(page.node)
  }
})()
