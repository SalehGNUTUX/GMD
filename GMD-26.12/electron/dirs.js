/**
 * مجلَّدُ الحفظِ لكلِّ نوع.
 *
 * لكلِّ نوعٍ مجلَّدٌ داخلَ `‹التنزيلات›/GMD`، وهو الافتراضيُّ **دائماً**: من اختارَ
 * مكاناً آخرَ لتنزيلٍ بعينِه فاختيارُه لذلك التنزيلِ وحدَه، ويعودُ النوعُ إلى
 * افتراضيِّه في المرّةِ التالية، إلّا إن ثبّتَه بزرِّ «اجعله الافتراضيّ».
 *
 * والمصدرُ هنا لا في `localStorage`: الملفُّ المنزَّلُ برابطٍ مباشرٍ لا يُعرَفُ نوعُه
 * إلّا حينَ يُسمّيه الخادم، والطلبُ قد يأتي من المتصفّحِ بلا شاشةٍ مفتوحة.
 */
const fs = require('fs')
const path = require('path')
const KINDS = require('./fileKinds.json')

const TYPES = ['video', 'audio', 'documents', 'archives', 'images', 'packages', 'other']
const FOLDER = {
  video: 'Video', audio: 'Audio', documents: 'Documents', archives: 'Archives',
  images: 'Images', packages: 'Packages', other: 'Other',
}

const BY_EXT = new Map()
for (const [type, exts] of Object.entries(KINDS)) for (const e of exts) BY_EXT.set(e, type)

/** نظيرُ `extOf` في `src/fileKinds.js`. */
function extOf(name) {
  const lower = String(name || '').toLowerCase()
  const compound = lower.match(/\.(tar\.(?:gz|xz|bz2|zst|lz4|lz))$/)
  if (compound) return compound[1]
  const dot = lower.lastIndexOf('.')
  if (dot <= 0 || dot === lower.length - 1) return ''
  const ext = lower.slice(dot + 1)
  return ext.length > 11 || /\s/.test(ext) ? '' : ext
}
const typeOf = name => BY_EXT.get(extOf(name)) || 'other'

function createDirs({ dbFile, downloads, log = () => {} }) {
  const base = path.join(downloads, 'GMD')

  const read = () => {
    try {
      const raw = JSON.parse(fs.readFileSync(dbFile, 'utf8'))
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
    } catch (e) { return null }
  }
  const write = custom => {
    try {
      fs.mkdirSync(path.dirname(dbFile), { recursive: true })
      fs.writeFileSync(dbFile + '.tmp', JSON.stringify(custom))
      fs.renameSync(dbFile + '.tmp', dbFile)
    } catch (e) { log(`dirs write error: ${e.message}`) }
  }

  /** مجلَّدٌ قائمٌ بالاسمِ نفسِه وحالةِ أحرفٍ أخرى (`video`) يُستعمَلُ ولا يُزاحَمُ بثانٍ. */
  const builtin = type => {
    const name = FOLDER[type]
    try {
      const hit = fs.readdirSync(base, { withFileTypes: true })
        .find(e => e.isDirectory() && e.name.toLowerCase() === name.toLowerCase())
      if (hit) return path.join(base, hit.name)
    } catch (e) {}
    return path.join(base, name)
  }

  const get = type => {
    const t = TYPES.includes(type) ? type : 'other'
    const custom = (read() || {})[t]
    return typeof custom === 'string' && path.isAbsolute(custom) ? custom : builtin(t)
  }
  const all = () => Object.fromEntries(TYPES.map(t => [t, { path: get(t), builtin: get(t) === builtin(t) }]))

  const set = (type, dir) => {
    if (!TYPES.includes(type)) return false
    const custom = read() || {}
    if (dir && path.resolve(dir) !== builtin(type)) custom[type] = path.resolve(dir)
    else delete custom[type]
    write(custom)
    return true
  }

  /** مرّةً واحدة: ما ثبّتَه المستخدمُ في «مجلَّدات الحفظ الافتراضيّة» قبلَ هذا الإصدار. */
  const migrate = old => {
    if (read() !== null) return false
    const custom = {}
    if (old && old.enabled) {
      if (old.video) custom.video = path.resolve(String(old.video))
      if (old.audio) custom.audio = path.resolve(String(old.audio))
      if (old.documents) custom.documents = path.resolve(String(old.documents))
    }
    write(custom)
    return true
  }

  return { base, get, all, set, migrate }
}

module.exports = { TYPES, KINDS, extOf, typeOf, createDirs }
