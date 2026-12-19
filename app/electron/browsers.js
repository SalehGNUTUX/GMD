/**
 * المتصفّحاتُ: ما المثبَّتُ منها، وما يعملُ الآن، وأيُّها فيه إضافةُ GMD.
 *
 * وجودُ الإضافةِ يُقرَأُ من ملفِّ المتصفّحِ الشخصيِّ نفسِه لا من اتّصالِها بنا: من
 * عطّلَها أو لم يفتح صفحةً بعدُ لا يُقالُ له «ثبِّتها». ومن أعلنَ عن نفسِه بالاتّصالِ
 * (إضافةٌ مؤقّتةٌ في فايرفوكس لا تُكتَبُ في ملفِّه) فهو مثبَّتٌ كذلك.
 */
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawn } = require('child_process')

const FIREFOX_ID = 'gmd@gnutux.org'
const ext = require('../extension/id.json')
const CHROME_ID = ext.chrome
const CHROME_IDS = [ext.chrome, ...ext.storeIds]

const C = 'chromium', F = 'firefox'
const TABLE = [
  { id: 'chrome', name: 'Google Chrome', family: C, exe: /\/google\/chrome\/chrome$/, bins: ['google-chrome', 'google-chrome-stable'], conf: ['google-chrome'], flatpak: 'com.google.Chrome' },
  { id: 'chrome-dev', name: 'Chrome Dev', family: C, exe: /\/google\/chrome-(unstable|beta)\/chrome$/, bins: ['google-chrome-unstable', 'google-chrome-beta'], conf: ['google-chrome-unstable', 'google-chrome-beta'], flatpak: 'com.google.ChromeDev' },
  { id: 'chromium', name: 'Chromium', family: C, exe: /\/chromium(-browser)?$/, bins: ['chromium', 'chromium-browser'], conf: ['chromium'], flatpak: 'org.chromium.Chromium' },
  { id: 'ungoogled', name: 'Ungoogled Chromium', family: C, exe: null, bins: [], conf: ['chromium'], flatpak: 'io.github.ungoogled_software.ungoogled_chromium' },
  { id: 'brave', name: 'Brave', family: C, exe: /\/brave(-browser)?$/, bins: ['brave-browser', 'brave'], conf: ['BraveSoftware/Brave-Browser'], flatpak: 'com.brave.Browser' },
  { id: 'edge', name: 'Microsoft Edge', family: C, exe: /\/msedge$/, bins: ['microsoft-edge', 'microsoft-edge-stable'], conf: ['microsoft-edge'], flatpak: 'com.microsoft.Edge' },
  { id: 'vivaldi', name: 'Vivaldi', family: C, exe: /\/vivaldi-bin$/, bins: ['vivaldi', 'vivaldi-stable'], conf: ['vivaldi'], flatpak: 'com.vivaldi.Vivaldi' },
  { id: 'opera', name: 'Opera', family: C, exe: /\/opera$/, bins: ['opera'], conf: ['opera'], flatpak: 'com.opera.Opera' },
  { id: 'firefox', name: 'Firefox', family: F, exe: /\/firefox(-esr|-bin)?$/, bins: ['firefox', 'firefox-esr'], home: ['.mozilla/firefox'], conf: ['mozilla/firefox'], flatpak: 'org.mozilla.firefox' },
  { id: 'librewolf', name: 'LibreWolf', family: F, exe: /\/librewolf(-bin)?$/, bins: ['librewolf'], home: ['.librewolf'], conf: ['librewolf/librewolf'], flatpak: 'io.gitlab.librewolf-community' },
  { id: 'waterfox', name: 'Waterfox', family: F, exe: /\/waterfox(-bin)?$/, bins: ['waterfox'], home: ['.waterfox'], conf: ['waterfox'], flatpak: 'net.waterfox.waterfox' },
  { id: 'floorp', name: 'Floorp', family: F, exe: /\/floorp(-bin)?$/, bins: ['floorp'], home: ['.floorp'], conf: ['floorp'], flatpak: 'one.ablaze.floorp' },
  { id: 'zen', name: 'Zen', family: F, exe: /\/zen(-bin)?$/, bins: ['zen', 'zen-browser'], home: ['.zen'], conf: ['zen'], flatpak: 'app.zen_browser.zen' },
]
/** المتصفّحُ نفسُه حزمةً للنظامِ وفلاتباك متصفّحانِ بملفَّينِ شخصيَّين: لكلٍّ سطرُه. */
const VARIANTS = TABLE.flatMap(b => [
  ...(b.exe ? [{ ...b, key: b.id, sandbox: false }] : []),
  { ...b, key: b.id + ':flatpak', sandbox: true },
])

const home = os.homedir()
const ls = d => { try { return fs.readdirSync(d, { withFileTypes: true }) } catch { return [] } }
const json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return null } }

function binaryOf(v) {
  if (v.sandbox) {
    const dirs = ['/var/lib/flatpak/app', path.join(home, '.local/share/flatpak/app')]
    return dirs.some(d => fs.existsSync(path.join(d, v.flatpak))) ? ['flatpak', 'run', v.flatpak] : null
  }
  const dirs = [...new Set([...(process.env.PATH || '').split(':'), '/usr/bin', '/usr/local/bin', '/snap/bin'])]
  for (const b of v.bins) for (const d of dirs) if (d && fs.existsSync(path.join(d, b))) return [path.join(d, b)]
  return null
}

function roots(v) {
  const conf = v.conf || [], dot = v.home || []
  if (v.sandbox) {
    const base = path.join(home, '.var/app', v.flatpak)
    return [...conf.map(c => path.join(base, 'config', c)), ...conf.map(c => path.join(base, '.config', c)), ...dot.map(d => path.join(base, d))]
  }
  const cfg = process.env.XDG_CONFIG_HOME || path.join(home, '.config')
  return [...conf.map(c => path.join(cfg, c)), ...dot.map(d => path.join(home, d))]
}

function hasExtension(v) {
  for (const root of roots(v)) {
    for (const e of ls(root)) {
      if (!e.isDirectory()) continue
      const dir = path.join(root, e.name)
      if (v.family === F) {
        const list = json(path.join(dir, 'extensions.json'))?.addons
        if (Array.isArray(list) && list.some(a => a.id === FIREFOX_ID && a.active !== false)) return true
      } else if (e.name === 'Default' || /^Profile /.test(e.name)) {
        for (const f of ['Secure Preferences', 'Preferences']) {
          const all = json(path.join(dir, f))?.extensions?.settings
          for (const id of CHROME_IDS) {
            const e = all?.[id]
            // بعدَ الإزالةِ يبقى مدخلٌ فارغ، فلا يُعَدُّ مثبَّتاً إلّا ما له مسار
            if (e?.path && e.state !== 0 && !(Array.isArray(e.disable_reasons) && e.disable_reasons.length)) return true
          }
        }
      }
    }
  }
  return false
}

// ── التثبيتُ بنقرة ───────────────────────────────────────────────────────────
//
// كروم على لينكس يقرأُ عندَ بدئِه مجلَّدَ `External Extensions` في ملفِّه، فيُثبِّتُ ما سُجِّلَ
// فيه من حزمٍ موقَّعةٍ ويُحدِّثُه حينَ يعلو رقمُه، ويُزيلُه حينَ يُمحى التسجيل. ولا يُكتَبُ فيه
// شيءٌ إلّا بنقرةِ المستخدم. والحزمةُ بجانبِه: متصفّحُ Flatpak لا يرى ما خارجَ مجلَّدِه.
const slots = v => (v.family === C ? roots(v).filter(r => fs.existsSync(r)).map(r => path.join(r, 'External Extensions')) : [])
const entry = dir => path.join(dir, CHROME_ID + '.json')
const registered = v => slots(v).some(d => fs.existsSync(entry(d)))
function register(v, crx) {
  let ok = false
  for (const dir of slots(v)) {
    try {
      fs.mkdirSync(dir, { recursive: true })
      const to = path.join(dir, 'gmd.crx')
      fs.copyFileSync(crx, to)
      fs.writeFileSync(entry(dir), JSON.stringify({ external_crx: to, external_version: ext.version }))
      ok = true
    } catch {}
  }
  return ok
}
function unregister(v) {
  for (const dir of slots(v)) for (const f of [entry(dir), path.join(dir, 'gmd.crx')]) try { fs.rmSync(f, { force: true }) } catch {}
}

/** ‏`{ مفتاح → [pid] }` لما يعملُ الآن. */
function running() {
  const out = new Map()
  const uid = process.getuid?.()
  for (const e of ls('/proc')) {
    if (!/^\d+$/.test(e.name)) continue
    const dir = path.join('/proc', e.name)
    try {
      if (fs.statSync(dir).uid !== uid) continue
      const cg = fs.readFileSync(path.join(dir, 'cgroup'), 'utf8')
      const fp = /app-flatpak-(.+?)-\d+\.scope/.exec(cg)
      let v
      if (fp) {
        const id = fp[1].replace(/\\x2d/g, '-')
        v = VARIANTS.find(x => x.sandbox && x.flatpak === id)
      } else {
        const exe = fs.readlinkSync(path.join(dir, 'exe')).replace(/ \(deleted\)$/, '')
        v = VARIANTS.find(x => !x.sandbox && x.exe.test(exe))
      }
      if (v) out.set(v.key, [...(out.get(v.key) || []), +e.name])
    } catch {}
  }
  return out
}

/** أيُّ متصفّحٍ صاحبُ هذا الاتّصال؟ منفذُه في `/proc/net/tcp` ثمّ مقبضُه عندَ عمليّاتِه. */
function ownerOf(port) {
  const want = ':' + port.toString(16).toUpperCase().padStart(4, '0')
  const inodes = new Set()
  for (const f of ['/proc/net/tcp', '/proc/net/tcp6']) {
    let text = ''
    try { text = fs.readFileSync(f, 'utf8') } catch { continue }
    for (const line of text.split('\n').slice(1)) {
      const c = line.trim().split(/\s+/)
      if (c[1]?.endsWith(want)) inodes.add(`socket:[${c[9]}]`)
    }
  }
  if (!inodes.size) return null
  for (const [key, pids] of running()) {
    for (const pid of pids) {
      for (const fd of ls(`/proc/${pid}/fd`)) {
        try { if (inodes.has(fs.readlinkSync(`/proc/${pid}/fd/${fd.name}`))) return key } catch {}
      }
    }
  }
  return null
}

function createBrowsers({ onMissing = () => {}, ignored = () => [], enabled = () => true, interval = 10000, settle = 15000, crx = '', log = () => {} }) {
  const connected = new Map()     // مفتاح → آخرُ اتّصال
  const seen = new Set()          // ما سُئلَ عنه في تشغيلتِه هذه
  let timer = null

  const installed = v => connected.has(v.key) || hasExtension(v)
  const list = () => {
    const now = running()
    return VARIANTS.map(v => ({ v, cmd: binaryOf(v) })).filter(x => x.cmd || now.has(x.v.key)).map(({ v }) => ({
      key: v.key, name: v.name + (v.sandbox ? ' (Flatpak)' : ''), family: v.family,
      running: now.has(v.key), installed: installed(v), registered: registered(v), ignored: ignored().includes(v.key),
    }))
  }
  const tick = () => {
    if (!enabled()) { seen.clear(); return }
    const now = running()
    for (const key of [...seen]) if (!now.has(key)) seen.delete(key)
    for (const key of [...connected.keys()]) if (!now.has(key)) connected.delete(key)
    for (const key of now.keys()) {
      if (seen.has(key)) continue
      seen.add(key)
      // مهلةٌ بعدَ الفتح: الإضافةُ تتّصلُ في ثوانيها الأولى، والمتصفّحُ يستعيدُ جلستَه
      setTimeout(() => {
        const v = VARIANTS.find(x => x.key === key)
        if (enabled() && seen.has(key) && !ignored().includes(key) && !installed(v)) onMissing(list().find(b => b.key === key))
      // وما سُجِّلَ يُثبِّتُه المتصفّحُ بعدَ بدئِه، فله مهلةٌ أطول
      }, registered(VARIANTS.find(x => x.key === key)) ? settle * 4 : settle).unref?.()
    }
  }
  return {
    list, tick,
    register: key => { const v = VARIANTS.find(x => x.key === key); return !!v && fs.existsSync(crx) && register(v, crx) },
    unregister: key => { const v = VARIANTS.find(x => x.key === key); if (v) { unregister(v); connected.delete(key) } },
    unregisterAll: () => VARIANTS.forEach(unregister),
    /** بعدَ تحديثِ البرنامج: ما سُجِّلَ من قبلُ يأخذُ الحزمةَ الجديدة. */
    refresh: () => { for (const v of VARIANTS) if (registered(v) && !slots(v).every(d => !fs.existsSync(entry(d)) || json(entry(d))?.external_version === ext.version)) register(v, crx) },
    start: () => { tick(); timer = setInterval(tick, interval) },
    stop: () => clearInterval(timer),
    hello: port => { const key = ownerOf(port); if (key) connected.set(key, Date.now()); return key },
    /**
     * يفتحُ رابطاً أو ملفّاً في المتصفّحِ نفسِه. وصفحاتُ `chrome://` لا تُفتَحُ من خارجِه —
     * تصيرُ لساناً فارغاً في نافذةٍ جديدة — فيُنسَخُ عنوانُها بدلاً من ذلك (`pageOf`).
     */
    open: (key, target) => {
      const v = VARIANTS.find(x => x.key === key)
      const cmd = v && binaryOf(v)
      if (!cmd || !target) return false
      log(`open ${key} (button): ${target}`)
      spawn(cmd[0], [...cmd.slice(1), target], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref()
      return true
    },
  }
}

/** عنوانُ صفحةِ الإضافاتِ كما يُكتَبُ في المتصفّح. */
function pageOf(key) {
  const v = VARIANTS.find(x => x.key === key)
  if (v?.family === F) return 'about:debugging#/runtime/this-firefox'
  return `${{ edge: 'edge', brave: 'brave', vivaldi: 'vivaldi', opera: 'opera' }[v?.id] || 'chrome'}://extensions`
}
const storeLink = key => { const v = VARIANTS.find(x => x.key === key); return ext.storeLinks[v?.id] || ext.storeLinks[v?.family] || '' }

module.exports = { pageOf, storeLink, CHROME_IDS, createBrowsers, VARIANTS, hasExtension, running, CHROME_ID, FIREFOX_ID }
