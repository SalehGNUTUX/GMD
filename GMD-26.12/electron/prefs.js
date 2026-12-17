/** إعداداتٌ تحتاجُها عمليّةُ main قبلَ أن تُفتَحَ نافذة: عددُ الأجزاءِ والأيقونةُ والمتصفّحات. */
const fs = require('fs')
const path = require('path')

const DEFAULTS = {
  segments: 8, parallel: 3,
  mini: true, raiseOnDone: true, closeToTray: true, autostart: false,
  browserWatch: true, browserIgnore: [], trayHint: false, autoTools: true,
}
const clamp = (v, min, max, def) => (Number.isFinite(+v) ? Math.max(min, Math.min(max, Math.round(+v))) : def)

function createPrefs(file) {
  let cache = null
  const read = () => {
    if (cache) return cache
    let raw = {}
    try { raw = JSON.parse(fs.readFileSync(file, 'utf8')) } catch (e) {}
    cache = clean({ ...DEFAULTS, ...(raw && typeof raw === 'object' ? raw : {}) })
    return cache
  }
  const clean = p => {
    const out = {}
    for (const [k, def] of Object.entries(DEFAULTS)) {
      out[k] = k === 'segments' ? clamp(p[k], 1, 32, 8)
        : k === 'parallel' ? clamp(p[k], 1, 10, 3)
        : Array.isArray(def) ? (Array.isArray(p[k]) ? p[k].map(String).slice(0, 50) : def)
        : p[k] === undefined ? def : !!p[k]
    }
    return out
  }
  const write = patch => {
    cache = clean({ ...read(), ...(patch || {}) })
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file + '.tmp', JSON.stringify(cache))
      fs.renameSync(file + '.tmp', file)
    } catch (e) {}
    return cache
  }
  return { read, write }
}

module.exports = { createPrefs, DEFAULTS }
