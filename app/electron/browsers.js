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
const CHROME_ID = require('../extension/id.json').chrome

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
          const ext = json(path.join(dir, f))?.extensions?.settings?.[CHROME_ID]
          if (ext && ext.state !== 0 && !(Array.isArray(ext.disable_reasons) && ext.disable_reasons.length)) return true
        }
      }
    }
  }
  return false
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

function createBrowsers({ onMissing = () => {}, ignored = () => [], enabled = () => true, interval = 10000, settle = 15000 }) {
  const connected = new Map()     // مفتاح → آخرُ اتّصال
  const seen = new Set()          // ما سُئلَ عنه في تشغيلتِه هذه
  let timer = null

  const installed = v => connected.has(v.key) || hasExtension(v)
  const list = () => {
    const now = running()
    return VARIANTS.map(v => ({ v, cmd: binaryOf(v) })).filter(x => x.cmd || now.has(x.v.key)).map(({ v }) => ({
      key: v.key, name: v.name + (v.sandbox ? ' (Flatpak)' : ''), family: v.family,
      running: now.has(v.key), installed: installed(v), ignored: ignored().includes(v.key),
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
      }, settle).unref?.()
    }
  }
  return {
    list, tick,
    start: () => { tick(); timer = setInterval(tick, interval) },
    stop: () => clearInterval(timer),
    hello: port => { const key = ownerOf(port); if (key) connected.set(key, Date.now()); return key },
    /** يفتحُ صفحةَ الإضافاتِ — أو ملفَّ الإضافةِ — في المتصفّحِ نفسِه. */
    open: (key, target) => {
      const v = VARIANTS.find(x => x.key === key)
      const cmd = v && binaryOf(v)
      if (!cmd) return false
      const url = target || (v.family === F ? 'about:debugging#/runtime/this-firefox'
        : v.id === 'edge' ? 'edge://extensions' : v.id === 'brave' ? 'brave://extensions' : 'chrome://extensions')
      spawn(cmd[0], [...cmd.slice(1), url], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref()
      return true
    },
  }
}

module.exports = { createBrowsers, VARIANTS, hasExtension, running, CHROME_ID, FIREFOX_ID }
