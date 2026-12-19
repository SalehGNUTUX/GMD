const { app, BrowserWindow, ipcMain, dialog, shell, protocol, Menu, net, Notification, clipboard, nativeImage } = require('electron')
const { pathToFileURL } = require('url')
const { Readable } = require('stream')
const path = require('path')
const { spawn, execFile } = require('child_process')
const fs = require('fs')
const os = require('os')
const updater = require('./updater')
const { elevate } = require('./elevate')
const { createTools } = require('./tools')
const { createRunner } = require('./runner')
const { createDirs, typeOf, TYPES } = require('./dirs')
const { createPrefs } = require('./prefs')
const { createMinis, createTray, trayHost, raise } = require('./windows')
const { createBrowsers, pageOf, storeLink, CHROME_IDS } = require('./browsers')
const { createBridge } = require('./bridge')

// Must be called before app is ready
protocol.registerSchemesAsPrivileged([
  { scheme: 'app',   privileges: { secure: true, standard: true, supportFetchAPI: true } },
  { scheme: 'media', privileges: { secure: true, bypassCSP: true, stream: true, supportFetchAPI: true, corsEnabled: true } }
])

const isDev = !app.isPackaged
// الفحوصُ تعملُ في مجلَّدِ بياناتٍ معزول — في شجرةِ التطويرِ وحدَها
if (isDev && process.env.GMD_USER_DATA) app.setPath('userData', process.env.GMD_USER_DATA)
// ونافذةُ الفحصِ لا يراها أحد، وChromium الحديثُ يُبطِئُ رسمَ النافذةِ المحجوبة،
// فيتأخّرُ انتقالُ الشاشاتِ المتحرِّكُ ثوانيَ وتسقطُ فحوصُ التنقّلِ بلا عطب
if (isDev && process.env.GMD_USER_DATA) {
  app.commandLine.appendSwitch('disable-renderer-backgrounding')
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
  app.commandLine.appendSwitch('disable-background-timer-throttling')
}
const BIN_DIR = path.join(os.homedir(), '.local', 'bin')
const YTDLP = path.join(BIN_DIR, 'yt-dlp')
const LOG_FILE = path.join((!app.isPackaged && process.env.GMD_USER_DATA) || path.join(os.homedir(), '.config', 'gmd-gui'), 'gmd.log')
/** ما يقبلُ `run-command` تشغيلَه، لا غير. */
const ALLOWED_BINS = new Set([YTDLP, 'ffmpeg'])
// فحوصُ `test/smoke.js` تختبرُ منطقَ المتتابعةِ والإلغاءِ بـ`sh` — في شجرةِ التطويرِ
// وبمتغيّرٍ صريحٍ وحدَهما، فالحزمةُ المبنيّةُ لا تقبلُه مهما كانت البيئة.
if (!app.isPackaged && process.env.GMD_TEST_ALLOW_SH === '1') ALLOWED_BINS.add('sh')

let mainWindow

const ICON = isDev
  ? path.join(__dirname, '../public/gmd-icon.png')
  : path.join(process.resourcesPath, 'app.asar.unpacked', 'public', 'gmd-icon.png')
const inData = name => path.join(app.getPath('userData'), name)

const prefs = createPrefs(inData('prefs.json'))
const dirs = createDirs({
  dbFile: inData('dirs.json'),
  downloads: (isDev && process.env.GMD_TEST_DOWNLOADS) || app.getPath('downloads'),
  log: m => log(m),
})

/** `true` بعدَ أن يطلبَ المستخدمُ الإنهاء: قبلَها إغلاقُ النافذةِ إخفاءٌ لا خروج. */
let quitting = false

/** حدثٌ إلى النوافذِ كلِّها: الكبيرةُ والمصغَّراتُ تقرأُ الحالةَ نفسَها. */
function broadcast(channel, data) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, data)
  minis.each(w => w.webContents.send(channel, data))
}

const runner = createRunner({
  ytdlp: YTDLP,
  allowed: ALLOWED_BINS,
  settings: () => prefs.read(),
  dirs,
  log: m => log(m),
  workDb: inData('work-dirs.json'),
  tasksDb: inData('tasks.json'),
  canRead: f => pickedFiles.has(f),
  onFiles: (files, { url, direct }) => {
    remember(files)
    if (direct) registerFiles(files, url)
  },
  emit: (channel, data) => {
    // الخرجُ النصّيُّ لا يُبَثُّ لكلِّ نافذة: يُطلَبُ بـ`job-output` حينَ يُراد
    if (channel === 'command-output' || channel === 'command-done') return
    broadcast(channel, data)
    if (channel === 'job-opened') { if (prefs.read().mini) openMini(data.jobId); return }
    if (channel !== 'job-state') return
    const was = lastStatus.get(data.jobId)
    if (was !== data.status) {
      lastStatus.set(data.jobId, data.status)
      tray.update(runner.active())
      if (['done', 'failed', 'cancelled'].includes(data.status)) { setImmediate(() => tools.apply()); lastStatus.delete(data.jobId); if (was) jobEnded(data) }
    }
  },
})
const lastStatus = new Map()

/** أسئلةُ yt-dlp القصيرةُ خارجَ المهامّ: معلوماتُ رابطٍ أو قائمتُه. */
let asking = 0
function askYtdlp(args, opts, done) {
  asking++
  execFile(YTDLP, args, opts, (error, stdout) => {
    asking--
    try { done(error, stdout) } finally { tools.apply() }
  })
}

const tools = createTools({
  file: YTDLP, log: m => log(m),
  busy: () => asking > 0 || runner.active().length > 0,
  onUpdated: version => broadcast('tool-updated', { tool: 'yt-dlp', version }),
})

/** نافذةُ المهمّةِ ترتفعُ عندَ اكتمالِها، ومن أغلقَها يأتيه إشعار. */
function jobEnded(job) {
  if (job.status === 'cancelled') { minis.close(job.jobId); return }
  if (quitting) return
  if (minis.has(job.jobId)) { if (prefs.read().raiseOnDone) minis.raise(job.jobId, false); return }
  if (mainWindow?.isVisible() && mainWindow.isFocused()) return
  notify(job.status === 'done' ? t('اكتمل', 'Finished') : t('فشل', 'Failed'), job.title, () => {
    if (job.kind !== 'local' && prefs.read().mini) openMini(job.jobId)
    else showMain('tasks')
  })
}

function notify(title, body, onClick) {
  if (!Notification.isSupported()) return
  const n = new Notification({ title, body, icon: ICON })
  if (onClick) n.on('click', onClick)
  n.show()
}

function loadPage(win, query = '') {
  if (isDev) win.loadURL('http://localhost:5173/' + query)
  else win.loadURL('app://localhost/index.html' + query)
}

const minis = createMinis({
  preload: path.join(__dirname, 'preload.js'), icon: ICON, load: loadPage, harden: win => harden(win),
  title: key => runner.get(key)?.title || 'GMD',
})
const openMini = id => runner.get(id) && minis.open(id, '?mini=' + encodeURIComponent(id))

/** يُظهِرُ النافذةَ الكبيرة، وفي شاشةٍ بعينِها إن طُلِبت. */
function showMain(view) {
  if (!mainWindow || mainWindow.isDestroyed()) createWindow()
  raise(mainWindow)
  if (view) mainWindow.webContents.send('navigate', view)
}

const tray = createTray({
  icon: ICON, t: (a, b) => t(a, b),
  onOpen: () => showMain(),
  onToggle: () => (mainWindow?.isVisible() && mainWindow.isFocused() ? mainWindow.hide() : showMain()),
  onTasks: id => (id && prefs.read().mini ? openMini(id) : showMain('tasks')),
  onStopAll: () => runner.killAll(),
  onQuit: () => requestQuit(),
})

/** الإنهاءُ الفعليّ. وتنزيلٌ جارٍ يُسأَلُ عنه: ما نزلَ يبقى ويُستأنَفُ عندَ إعادةِ المحاولة. */
function requestQuit() {
  const n = runner.active().length
  if (n && !quitting) {
    const opts = {
      type: 'question',
      buttons: [t('ابقَ', 'Stay'), t('أنهِ', 'Quit')],
      defaultId: 0, cancelId: 0,
      title: t('مهامُّ جارية', 'Tasks running'),
      message: t(`المهامُّ الجارية: ${n}`, `Running tasks: ${n}`),
      detail: t('الإنهاءُ يوقفُها. وما نزلَ يُحفَظ، فإعادةُ المحاولةِ من السجلِّ تُكمِلُه.',
        'Quitting stops them. What was downloaded is kept, so retrying from the history resumes it.'),
    }
    const parent = mainWindow?.isVisible() ? mainWindow : null
    if ((parent ? dialog.showMessageBoxSync(parent, opts) : dialog.showMessageBoxSync(opts)) !== 1) return
  }
  quitting = true
  app.quit()
}

/**
 * نصٌّ بلغة الواجهة. عمليّة main لا ترى i18next الذي يعمل في المُصيِّر، ولغة
 * المستخدم محفوظة في localStorage هناك — فتُقرأ من لغة النظام، وهي ما اختاره
 * المستخدم في الغالب. والبديل تمرير كلّ نصّ عبر IPC لأجل نافذتَي حوار.
 */
function t(ar, en) {
  // لغةُ الواجهةِ تصلُ بنداءِ `set-language` منذ أوّلِ تركيب؛ ولغةُ النظامِ احتياطٌ
  // لما قبلَ ذلك. وكانت لغةُ النظامِ وحدَها، فمن اختارَ الإنجليزيّةَ على نظامٍ
  // عربيٍّ رأى حوارَ الإغلاقِ بالعربيّة.
  if (languageSynced) return appLanguage === 'ar' ? ar : en
  const locale = (app.getLocale() || '').toLowerCase()
  return locale.startsWith('ar') ? ar : en
}

// Files the user explicitly picked through one of our dialogs. The media://
// protocol serves these and nothing else, so a crafted media:// URL cannot read
// an arbitrary path off the disk.
const pickedFiles = new Set()
function remember(paths) {
  for (const p of [].concat(paths || [])) {
    if (p) pickedFiles.add(path.resolve(p))
  }
  return paths
}
let appLanguage = 'ar'   // kept in sync via 'set-language' IPC
let languageSynced = false

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
}

function log(msg) {
  try {
    ensureDir(path.dirname(LOG_FILE))
    fs.appendFileSync(LOG_FILE, `[${new Date().toISOString()}] ${msg}\n`)
  } catch(e) {}
}

async function showDialog(fn) {
  // نافذةٌ مخفيّةٌ في الشريطِ لا تُظهَرُ لأجلِ حوار: طلبُ المتصفّحِ يسألُ عن مجلَّدٍ لا غير
  const visible = mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()
  const front = () => { if (visible && !mainWindow.isDestroyed()) { mainWindow.moveTop(); mainWindow.focus() } }
  front()
  const result = await fn(visible ? mainWindow : undefined)
  front()
  return result
}

/**
 * النافذةُ لا تغادرُ واجهتَها ولا تفتحُ نوافذَ: ملفٌّ يُسحَبُ إليها كانَ يُستبدَلُ
 * بالواجهةِ فيرثُ `electronAPI` كلَّه، ورابطٌ بنقرةٍ وسطى كانَ يفتحُ نافذةَ
 * Electron بالصلاحيّاتِ نفسِها. والروابطُ الخارجيّةُ تُسلَّمُ للمتصفّح.
 */
function harden(win) {
  win.webContents.on('will-navigate', e => e.preventDefault())
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) { log(`open in browser (link): ${url}`); shell.openExternal(url) }
    return { action: 'deny' }
  })
  // Native right-click context menu for editable fields
  win.webContents.on('context-menu', (event, params) => {
    if (!params.isEditable && !params.selectionText) return
    const ar = appLanguage === 'ar'
    Menu.buildFromTemplate([
      { label: ar ? 'قص'          : 'Cut',        role: 'cut',       enabled: params.editFlags.canCut },
      { label: ar ? 'نسخ'         : 'Copy',       role: 'copy',      enabled: params.editFlags.canCopy },
      { label: ar ? 'لصق'         : 'Paste',      role: 'paste',     enabled: params.editFlags.canPaste },
      { type: 'separator' },
      { label: ar ? 'تحديد الكل'  : 'Select All', role: 'selectAll' },
    ]).popup({ window: win })
  })
}

function createWindow({ hidden = false } = {}) {
  rendererReady = false
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 750,
    minWidth: 900,
    minHeight: 600,
    title: `GMD v${app.getVersion()}`,
    icon: ICON,
    show: false,
    frame: false,
    titleBarStyle: 'hidden',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
      // تبقى مخفيّةً في الشريطِ وتستقبلُ طلباتِ المتصفّح
      backgroundThrottling: false,
    }
  })
  loadPage(mainWindow)
  if (isDev && !process.env.GMD_USER_DATA) mainWindow.webContents.openDevTools()
  if (!hidden) mainWindow.once('ready-to-show', () => mainWindow.show())
  harden(mainWindow)

  // الإغلاقُ إخفاءٌ إلى الشريطِ لا خروج. وبلا شريطٍ يعرضُ الأيقونةَ لا تُخفى النافذةُ
  // — فلا سبيلَ إلى إرجاعِها — بل يُسأَلُ ويُخرَج.
  mainWindow.on('close', event => {
    if (quitting) return
    event.preventDefault()
    if (prefs.read().closeToTray && tray.ok() && trayVisible) {
      mainWindow.hide()
      if (!prefs.read().trayHint) {
        prefs.write({ trayHint: true })
        notify(t('GMD يعملُ في الشريط', 'GMD is in the tray'),
          t('افتحْه أو أنهِه من أيقونتِه.', 'Open or quit it from its icon.'), () => showMain())
      }
      return
    }
    requestQuit()
  })
}

/** ما وصلَ من المتصفّحِ قبلَ أن تجهزَ الواجهةُ ينتظرُها. */
let rendererReady = false
const inbox = []
function deliver(request) {
  if (rendererReady && mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('browser-add', request)
  else inbox.push(request)
}
ipcMain.handle('renderer-ready', () => { rendererReady = true; return inbox.splice(0) })

// Register 'app://' protocol before window creation to bypass ASAR file:// restriction in Electron v28+
// With standard: true, URLs are parsed as app://hostname/pathname — use 'localhost' as host
/** أنواعُ ما يُخدَمُ بـmedia:// — والمجهولُ ثنائيٌّ عامّ. */
const MIME = {
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mkv': 'video/x-matroska', '.webm': 'video/webm',
  '.mov': 'video/quicktime', '.avi': 'video/x-msvideo', '.ts': 'video/mp2t', '.flv': 'video/x-flv',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.opus': 'audio/ogg',
  '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.flac': 'audio/flac', '.wav': 'audio/wav',
  '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.txt': 'text/plain; charset=utf-8',
}

/**
 * ملفٌّ محلّيٌّ استجابةً، بمدىً إن طُلِب.
 *
 * ‏`net.fetch` على `file://` يقصُّ الجسمَ بحسبِ `Range` لكنّه يُعيدُه بالرمزِ 200 بلا
 * `Content-Range`، والمشغّلُ يحتاجُ 206 والترويسةَ كي يقفزَ إلى موضعٍ في المقطع —
 * وهو ما يفعلُه عندَ كلِّ تقديمٍ وعندَ استئنافِ الاستماعِ من موضعِه المحفوظ.
 */
function serveFile(file, range) {
  let st
  try { st = fs.statSync(file) } catch (e) { return Response.error() }
  const size = st.size
  // صفحتُنا وحدَها تقرأُ الاستجابةَ بـfetch(): ‏`app://localhost` في الحزمة، وخادمُ
  // Vite في التطوير. وعنصرُ `<audio>` لا يحتاجُ هذه الترويسة.
  const headers = {
    'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Access-Control-Allow-Origin': isDev ? 'http://localhost:5173' : 'app://localhost',
  }
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(range || '').trim())
  if (m && (m[1] || m[2])) {
    let start, end
    if (m[1]) { start = +m[1]; end = m[2] ? Math.min(+m[2], size - 1) : size - 1 }
    else { start = Math.max(0, size - +m[2]); end = size - 1 }   // bytes=-N: آخرُ N بايت
    if (start > end || start >= size) {
      return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${size}` } })
    }
    const body = Readable.toWeb(fs.createReadStream(file, { start, end }))
    return new Response(body, { status: 206, headers: {
      ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1),
    } })
  }
  const body = Readable.toWeb(fs.createReadStream(file))
  return new Response(body, { status: 200, headers: { ...headers, 'Content-Length': String(size) } })
}

app.whenReady().then(() => {
  // ‏`protocol.handle` بدلَ `registerFileProtocol` المهجورِ منذ Electron 25: المعالجُ
  // يُعيدُ استجابةً يجلبُها `net.fetch` من `file://`، وهذا يُمرِّرُ ترويسةَ `Range`
  // فيبقى التقديمُ والتأخيرُ في المشغّلِ يعمل. والرفضُ `Response.error()` — خطأُ
  // شبكةٍ لا رمزُ حالة — كما كانَ `ERR_ACCESS_DENIED` قبلَه.
  protocol.handle('app', request => {
    const { pathname } = new URL(request.url)
    const filePath = pathname === '/' ? 'index.html' : pathname.slice(1)
    // `%2F..` يعبرُ تطبيعَ العنوانِ ثمّ يصيرُ `../` بعدَ فكِّه، فيُقيَّدُ الناتجُ بـ dist
    const base = path.join(__dirname, '../dist')
    let target
    try { target = path.resolve(base, decodeURIComponent(filePath)) } catch { target = null }
    if (!target || !target.startsWith(base + path.sep)) return Response.error()
    return net.fetch(pathToFileURL(target).toString())
  })

  // Serve local files for the in-app preview player — restricted to files the
  // user picked through our dialogs (see pickedFiles).
  protocol.handle('media', request => {
    let requested
    // `%` في اسمِ ملفٍّ غيرِ مُرمَّزٍ كانَ يرمي هنا فلا يكتملُ الطلبُ أبداً
    try { requested = path.resolve(decodeURIComponent(request.url.slice('media://'.length))) }
    catch { return Response.error() }
    if (!pickedFiles.has(requested)) {
      log(`media:// denied for un-picked path: ${requested}`)
      return Response.error()
    }
    return serveFile(requested, request.headers.get('range'))
  })

  start()
})

/**
 * نسخةٌ واحدةٌ لا غير: من أغلقَ النافذةَ إلى الشريطِ ثمّ نقرَ أيقونةَ البرنامجِ يريدُ
 * نافذتَه لا برنامجاً ثانياً يتنازعُ معه السجلَّ والمنفذ. والفحوصُ معزولةٌ ببياناتِها.
 */
if (!app.requestSingleInstanceLock()) { quitting = true; app.exit(0) }
app.on('second-instance', () => { if (app.isReady()) showMain() })

function schemeRegistered() {
  try {
    const file = path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'mimeapps.list')
    return /^x-scheme-handler\/gmd=gmd-gui\.desktop;?\s*$/m.test(fs.readFileSync(file, 'utf8'))
  } catch { return false }
}

let trayVisible = false
async function start() {
  // روابطُ `gmd://` تُظهِرُ النافذةَ لا غير: صفحةٌ تستدعيها لا تبدأُ تنزيلاً
  // ومرّةً واحدة: التسجيلُ يُعيدُ كتابةَ `mimeapps.list` فيبني سطحُ المكتبِ قاعدةَ تطبيقاتِه
  // من جديد، وكانَ ذلك عندَ كلِّ فتحٍ فيثقلُ شريطُ المهامِّ في لحظتِه
  if (app.isPackaged && !schemeRegistered()) app.setAsDefaultProtocolClient('gmd')
  remember(runner.restore())
  trayVisible = await trayHost()
  tray.start()
  createWindow({ hidden: process.argv.includes('--hidden') && trayVisible })
  allowRoot(dirs.base)
  runner.sweep()
  setInterval(async () => { trayVisible = await trayHost(); tray.update(runner.active()) }, 60000)
  try { installExtensionFiles() } catch (e) { log(`extension files: ${e.message}`) }
  await bridge.start()
  if (!process.env.GMD_USER_DATA) {
    browsers.refresh(); browsers.start()
    tools.start(() => prefs.read().autoTools)
    updater.sweepCache()
  }
}

// ── المتصفّحات ───────────────────────────────────────────────────────────────
const EXT_DIR = path.join(isDev && process.env.GMD_USER_DATA ? app.getPath('userData')
  : path.join(os.homedir(), '.local', 'share', 'gmd'), 'browser-extension')

/** المتصفّحُ لا يقرأُ ما داخلَ `app.asar`، فتُنسَخُ الإضافةُ إلى مجلَّدٍ ثابتٍ مع كلِّ إصدار. */
function installExtensionFiles() {
  const src = path.join(__dirname, '..', 'extension', 'build')
  if (!fs.existsSync(src)) return
  const copy = (from, to) => {
    if (fs.statSync(from).isDirectory()) {
      fs.mkdirSync(to, { recursive: true })
      for (const n of fs.readdirSync(from)) copy(path.join(from, n), path.join(to, n))
    } else {
      const data = fs.readFileSync(from)
      if (!fs.existsSync(to) || !fs.readFileSync(to).equals(data)) fs.writeFileSync(to, data)
    }
  }
  copy(src, EXT_DIR)
}
const extensionFile = family => {
  const signed = path.join(EXT_DIR, 'gmd-firefox-signed.xpi')
  if (family === 'chromium') return { path: path.join(EXT_DIR, 'chromium'), signed: false }
  return fs.existsSync(signed) ? { path: signed, signed: true } : { path: path.join(EXT_DIR, 'gmd-firefox.xpi'), signed: false }
}

const browsers = createBrowsers({
  log: m => log(m),
  crx: path.join(EXT_DIR, 'gmd-chromium.crx'),
  enabled: () => prefs.read().browserWatch,
  ignored: () => prefs.read().browserIgnore,
  onMissing: b => openSetup(b.key),
})
const openSetup = key => minis.open('setup:' + key, '?setup=' + encodeURIComponent(key), { width: 540, height: 520 })

const bridge = createBridge({
  chromeIds: CHROME_IDS, version: app.getVersion(), log: m => log(m),
  ports: isDev && process.env.GMD_BRIDGE_PORT ? [+process.env.GMD_BRIDGE_PORT] : undefined,
  onHello: port => {
    const key = browsers.hello(port)
    if (key) { minis.get('setup:' + key)?.webContents.send('browser-connected', key) }
    broadcast('browsers-changed', null)
  },
  onAdd: deliver,
  onInfo: url => mediaInfo(url),
  onShow: () => showMain(),
})

ipcMain.handle('browsers-list', () => browsers.list())
ipcMain.handle('browser-setup', (event, key) => { if (browsers.list().some(b => b.key === key)) openSetup(key) })
ipcMain.handle('browser-info', (event, key) => {
  const b = browsers.list().find(x => x.key === key)
  return b ? { ...b, file: extensionFile(b.family), page: pageOf(key), store: storeLink(key), oneClick: b.family === 'chromium' } : null
})
/** ‏`{ how }`: متجرٌ فُتِح، أو حزمةٌ موقَّعةٌ فُتِحت، أو سُجِّلت للمتصفّحِ فتُثبَّتُ عندَ فتحِه. */
ipcMain.handle('browser-install', (event, key) => {
  const b = browsers.list().find(x => x.key === key)
  if (!b) return { how: null }
  if (storeLink(key)) return { how: browsers.open(key, storeLink(key)) ? 'store' : null }
  const file = extensionFile(b.family)
  const how = b.family === 'chromium' ? (browsers.register(key) ? 'registered' : null)
    : file.signed && browsers.open(key, file.path) ? 'opened' : null
  broadcast('browsers-changed', null)
  return { how }
})
ipcMain.handle('browser-remove', (event, key) => { browsers.unregister(String(key)); broadcast('browsers-changed', null) })
ipcMain.handle('browser-ignore', (event, key, on) => {
  const list = prefs.read().browserIgnore.filter(k => k !== key)
  prefs.write({ browserIgnore: on ? [...list, String(key)] : list })
})
ipcMain.handle('extension-folder', () => { shell.openPath(EXT_DIR); return EXT_DIR })

// ── إعداداتٌ ومجلَّدات ───────────────────────────────────────────────────────
ipcMain.handle('prefs-get', () => prefs.read())
ipcMain.handle('prefs-set', (event, patch) => {
  const next = prefs.write(patch)
  runner.setParallel(next.parallel)
  if (patch && 'autostart' in patch) setAutostart(next.autostart)
  broadcast('prefs-changed', next)
  return next
})

/** ما يُكتَبُ في ملفّاتِ سطحِ المكتب: مسارُ AppImage نفسِه لا نقطةُ تركيبِه التي تزولُ بإغلاقِه. */
const launcher = () => `"${(process.env.APPIMAGE || process.execPath).replace(/(["\\`$])/g, '\\$1')}"`

function setAutostart(on) {
  const file = path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'autostart', 'gmd.desktop')
  try {
    if (!on) { fs.rmSync(file, { force: true }); return }
    ensureDir(path.dirname(file))
    fs.writeFileSync(file, `[Desktop Entry]\nType=Application\nName=GMD\nExec=${launcher()} --hidden\nIcon=gmd\nX-GNOME-Autostart-enabled=true\n`)
  } catch (e) { log(`autostart: ${e.message}`) }
}

ipcMain.handle('dirs-list', () => dirs.all())
ipcMain.handle('dirs-migrate', (event, old) => dirs.migrate(old))
ipcMain.handle('dir-type', (event, name) => typeOf(name))
/** المجلَّدُ الجديدُ من نافذةِ الاختيارِ وحدَها: `allowRoot` سجّلَه عندَ اختيارِه. */
ipcMain.handle('dirs-set', (event, type, dir) => {
  if (!TYPES.includes(type)) return dirs.all()
  if (dir && !isAllowedRoot(path.resolve(String(dir)), loadRoots() || [])) return dirs.all()
  dirs.set(type, dir || null)
  broadcast('dirs-changed', dirs.all())
  return dirs.all()
})

// ما بقيَ يعملُ عندَ الخروجِ — من أيِّ طريق، تحديثاً كانَ أو إزالة — يُقتَلُ بمجموعتِه
app.on('before-quit', () => {
  quitting = true
  runner.killAll(true)
  minis.closeAll()
  browsers.stop()
  bridge.stop()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

// ── Window controls ──────────────────────────────────────────────────────────
const senderWindow = event => BrowserWindow.fromWebContents(event.sender)
ipcMain.handle('minimize', event => senderWindow(event)?.minimize())
ipcMain.handle('maximize', event => {
  const w = senderWindow(event)
  if (w?.isMaximized()) w.unmaximize()
  else w?.maximize()
})
ipcMain.handle('close', event => { senderWindow(event)?.close() })
ipcMain.handle('quit', () => requestQuit())
ipcMain.handle('show-main', (event, view) => showMain(view))

// ── Open external link ───────────────────────────────────────────────────────
ipcMain.handle('open-external', (event, url) => {
  // المتصفّحُ وحدَه: `file:` أو مخطَّطٌ مسجَّلٌ لتطبيقٍ آخرَ يصلُ من خرجِ yt-dlp أو من الحقل
  try {
    const u = new URL(String(url))
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false
  } catch { return false }
  log(`open in browser (button): ${url}`)
  return shell.openExternal(String(url))
})

// ── File / folder dialogs ────────────────────────────────────────────────────
ipcMain.handle('select-folder', async (event, start) => {
  return showDialog(parent => dialog.showOpenDialog(...(parent ? [parent] : []), {
    properties: ['openDirectory'],
    defaultPath: start && path.isAbsolute(String(start)) && fs.existsSync(String(start)) ? String(start) : app.getPath('downloads')
  })).then(result => {
    if (result.canceled) return null
    allowRoot(result.filePaths[0])
    return result.filePaths[0]
  })
})

ipcMain.handle('select-file', async () => {
  return showDialog(parent => dialog.showOpenDialog(...(parent ? [parent] : []), {
    properties: ['openFile'],
    filters: [
      {
        name: 'Media & Image Files',
        extensions: ['mp4', 'mkv', 'avi', 'mov', 'webm', 'flv',
                     'mp3', 'm4a', 'flac', 'wav', 'ogg', 'opus',
                     'jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'tiff', 'svg']
      },
      { name: 'All Files', extensions: ['*'] }
    ]
  })).then(result => result.canceled ? null : remember(result.filePaths)[0])
})

ipcMain.handle('select-multiple-files', async () => {
  return showDialog(parent => dialog.showOpenDialog(...(parent ? [parent] : []), {
    properties: ['openFile', 'multiSelections'],
    filters: [
      {
        name: 'Media & Image Files',
        extensions: ['mp4', 'mkv', 'avi', 'mov', 'webm', 'flv',
                     'mp3', 'm4a', 'flac', 'wav', 'ogg', 'opus',
                     'jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'tiff']
      },
      { name: 'All Files', extensions: ['*'] }
    ]
  })).then(result => result.canceled ? [] : remember(result.filePaths))
})

ipcMain.handle('open-folder', async (event, folderPath) => {
  // مجلَّدٌ لا غير: `openPath` على ملفٍّ تنفيذيٍّ أو `.desktop` يُشغِّلُه
  try { if (!fs.statSync(String(folderPath)).isDirectory()) return 'not-a-directory' }
  catch (e) { return e.message }
  return shell.openPath(String(folderPath))
})

// ── Dependency checks ────────────────────────────────────────────────────────
ipcMain.handle('check-ytdlp', async () =>
  fs.existsSync(YTDLP) && fs.statSync(YTDLP).isFile()
)

ipcMain.handle('check-ffmpeg', async () =>
  new Promise(resolve => execFile('which', ['ffmpeg'], e => resolve(!e)))
)

ipcMain.handle('check-tool', async (event, tool) =>
  new Promise(resolve => execFile('which', [String(tool)], e => resolve(!e)))
)

ipcMain.handle('get-tool-version', async (event, tool) =>
  new Promise(resolve => {
    const cmds = {
      'yt-dlp': [YTDLP,   ['--version']],
      'wget':   ['wget',   ['--version']],
      'ffmpeg': ['ffmpeg', ['-version']],
    }
    const entry = cmds[tool]
    if (!entry) { resolve(null); return }
    execFile(entry[0], entry[1], { timeout: 5000 }, (error, stdout) => {
      if (error || !stdout) { resolve(null); return }
      const m = stdout.match(/(\d+\.\d+[\d.]*[-\w]*)/)?.[1] || null
      resolve(m)
    })
  })
)

// ── Package manager detection ─────────────────────────────────────────────────
ipcMain.handle('detect-package-manager', async () => {
  const managers = ['apt', 'dnf', 'pacman', 'zypper', 'yum', 'apk', 'emerge']
  for (const pm of managers) {
    const found = await new Promise(r => execFile('which', [pm], e => r(!e)))
    if (found) return pm
  }
  return null
})

// ── Install tool via package manager ─────────────────────────────────────────
ipcMain.handle('install-tool', async (event, { tool, pm }) => {
  const ALLOWED = ['wget', 'ffmpeg']
  if (!ALLOWED.includes(tool)) return { success: false, error: 'unsupported-tool' }
  const pkgName = tool

  const RECIPES = {
    apt:    ['apt',    ['install', '-y', pkgName]],
    dnf:    ['dnf',    ['install', '-y', pkgName]],
    pacman: ['pacman', ['-S', '--noconfirm', pkgName]],
    zypper: ['zypper', ['install', '-y', pkgName]],
    yum:    ['yum',    ['install', '-y', pkgName]],
    apk:    ['apk',    ['add', pkgName]],
  }
  const recipe = RECIPES[pm]
  if (!recipe) return { success: false, error: 'unsupported', cmd: `sudo ${pm} install ${pkgName}` }
  const installCmd = [recipe[0], ...recipe[1]].join(' ')

  const r = await elevate(recipe[0], recipe[1])
  log(`install ${tool}: ${r.ok ? 'ok' : `${r.reason} (${r.code}) ${r.error}`}`)
  return r.ok ? { success: true } : { success: false, error: r.error, cmd: `sudo ${installCmd}` }
})

// ── yt-dlp install / update ──────────────────────────────────────────────────
const YTDLP_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp'

ipcMain.handle('install-ytdlp', async () => {
  ensureDir(BIN_DIR)
  return new Promise(resolve => {
    // يُنزَّلُ بجانبِه ثمّ يُنقَلُ مكانَه: انقطاعٌ في منتصفِه كانَ يتركُ ملفّاً مبتوراً
    // يراه فحصُ التثبيتِ موجوداً فيفشلُ كلُّ تنزيلٍ بعدَه بلا سببٍ ظاهر.
    const part = YTDLP + '.part'
    execFile('curl', ['-fsSL', '--proto', '=https', YTDLP_URL, '-o', part], { timeout: 300000 }, error => {
      if (error) {
        log(`yt-dlp install error: ${error.message}`)
        try { fs.unlinkSync(part) } catch (e) {}
        resolve({ success: false, error: error.message })
        return
      }
      try {
        fs.chmodSync(part, 0o755)
        fs.renameSync(part, YTDLP)
        resolve({ success: true })
      } catch (e) {
        log(`yt-dlp chmod error: ${e.message}`)
        resolve({ success: false, error: e.message })
      }
    })
  })
})

ipcMain.handle('update-ytdlp', async () => {
  const how = await tools.update()
  if (how !== 'skipped') return { success: how !== 'failed', how, version: await tools.version() }
  // نسخةٌ ثبّتَها صاحبُها بطريقتِه: تُحدِّثُ نفسَها إن كانت ممّا يُحدَّث
  return new Promise(resolve => execFile(YTDLP, ['-U'], { timeout: 300000 }, (error, stdout, stderr) =>
    resolve(error ? { success: false, error: String(stderr || error.message).trim() } : { success: true, how: 'updated' })))
})

// ── المهامّ ──────────────────────────────────────────────────────────────────
// jobs: [{ bin, args, outFile? } | { op: 'fetch' | 'finish', … }] — انظر `runner.js`.
// Arguments are passed as an argv array and NEVER through a shell, so a URL or a
// file path containing $(...), backticks or quotes is data, not code.
ipcMain.handle('run-command', (event, opts) => {
  const list = (Array.isArray(opts?.jobs) ? opts.jobs : []).filter(Boolean).map(j => ({
    ...j, ...(j.bin === 'yt-dlp' ? { bin: YTDLP } : {}),
  }))
  // مجلَّدُ الحفظِ مسارٌ مطلَق: النسبيُّ يُحسَبُ من مجلَّدِ تشغيلِ البرنامج
  if (list.some(j => j.dest && !path.isAbsolute(String(j.dest)))) {
    return { success: false, output: '[gmd] bad folder\n', code: null, cancelled: false, files: [] }
  }
  return runner.run({ ...opts, jobs: list })
})

/** بلا معرِّفٍ تُلغى كلُّ المهامّ؛ والعَلَمُ يوقفُ أيضاً ما لم يبدأ من المتتابعة. */
ipcMain.handle('cancel-command', (event, jobId) => (jobId ? runner.kill(jobId) : runner.killAll()))
ipcMain.handle('running-jobs', () => runner.active().map(j => ({ jobId: j.jobId, title: j.title })))
ipcMain.handle('jobs-list', () => runner.list())
ipcMain.handle('jobs-clear', (event, id) => { runner.clear(id); broadcast('jobs-cleared', id || null) })
ipcMain.handle('jobs-dismiss', (event, ids) => {
  const r = runner.dismiss(Array.isArray(ids) ? ids.map(String) : null)
  if (!r) return
  r.ids.forEach(id => broadcast('jobs-cleared', id))
  broadcast('jobs-dismissed', { token: r.token, count: r.ids.length })
})
ipcMain.handle('jobs-put-back', (event, token) => {
  runner.putBack(String(token)).forEach(j => broadcast('job-state', j))
  broadcast('jobs-dismissed', runner.lastDismissed())
})
ipcMain.handle('jobs-last-dismissed', () => runner.lastDismissed())
ipcMain.handle('job-output', (event, id) => runner.output(id))
/** الإعادةُ في النافذةِ الكبيرة: عندَها خطواتُ المهمّةِ وسجلُّها، ولو طُلِبت من مصغَّرة. */
ipcMain.handle('job-retry', (event, id) => {
  const job = runner.get(id)
  if (!job || !mainWindow || mainWindow.isDestroyed()) return
  mainWindow.webContents.send('job-retry', { jobId: job.jobId, url: job.url, kind: job.kind, request: runner.request(id) })
  minis.close(job.jobId)
})
ipcMain.handle('mini-open', (event, id) => { openMini(String(id)) })

// ── مشاركةُ ملفّ ─────────────────────────────────────────────────────────────
//
// لا ورقةَ مشاركةٍ في غنو/لينكس، فيُعرَضُ ما في الجهازِ فعلاً: الحافظةُ (تُلصَقُ في
// تطبيقِ المحادثة)، والبريدُ، والبلوتوث، وKDE Connect إلى الهاتف.
const which = bin => new Promise(resolve => execFile('which', [bin], (e, out) => resolve(e ? null : out.trim())))
ipcMain.handle('share-targets', async () => {
  const out = [{ id: 'copy' }]
  if (await which('xdg-email')) out.push({ id: 'email' })
  if (await which('bluetooth-sendto') || await which('blueman-sendto')) out.push({ id: 'bluetooth' })
  if (await which('kdeconnect-cli')) {
    const list = await new Promise(r => execFile('kdeconnect-cli', ['-a', '--id-name-only'], { timeout: 5000 }, (e, o) => r(e ? '' : o)))
    for (const l of list.split('\n')) {
      const m = /^(\S+)\s+(.+)$/.exec(l.trim())
      if (m) out.push({ id: 'kdeconnect:' + m[1], name: m[2] })
    }
  }
  return out
})
ipcMain.handle('share-file', async (event, filePath, how) => {
  const file = path.resolve(String(filePath || ''))
  if (!pickedFiles.has(file) || !fs.existsSync(file)) return false
  const go = (bin, args) => new Promise(resolve => {
    const c = spawn(bin, args, { detached: true, stdio: 'ignore' })
    c.on('error', () => resolve(false)); c.on('spawn', () => { c.unref(); resolve(true) })
  })
  if (how === 'copy') { clipboard.writeBuffer('text/uri-list', Buffer.from(pathToFileURL(file) + '\r\n')); return true }
  if (how === 'email') return go('xdg-email', ['--attach', file])
  if (how === 'bluetooth') return (await which('bluetooth-sendto')) ? go('bluetooth-sendto', [file]) : go('blueman-sendto', [file])
  const dev = /^kdeconnect:([\w-]+)$/.exec(String(how))
  return dev ? go('kdeconnect-cli', ['-d', dev[1], '--share', file]) : false
})
/** يُسحَبُ الملفُّ من النافذةِ إلى أيِّ تطبيق. */
ipcMain.on('drag-file', (event, filePath) => {
  const file = path.resolve(String(filePath || ''))
  if (pickedFiles.has(file) && fs.existsSync(file)) {
    event.sender.startDrag({ file, icon: nativeImage.createFromPath(ICON).resize({ width: 64, height: 64 }) })
  }
})

ipcMain.handle('check-playlist', async (event, url) =>
  new Promise(resolve => {
    const argv = ['--flat-playlist', '--dump-single-json', '--no-warnings', '--', String(url)]
    askYtdlp(argv, { timeout: 20000, maxBuffer: 32 * 1024 * 1024 }, (error, stdout) => {
      if (error || !stdout) { resolve(null); return }
      try {
        const info = JSON.parse(stdout)
        if (info._type === 'playlist' || (info.entries && info.entries.length > 1)) {
          const entries = (info.entries || []).map((e, i) => ({
            index: i + 1,
            title: e.title || e.id || `Video ${i + 1}`,
            duration: e.duration_string || ''
          }))
          resolve({ isPlaylist: true, title: info.title || '', count: entries.length, entries })
        } else {
          resolve({ isPlaylist: false })
        }
      } catch(e) { resolve({ isPlaylist: false }) }
    })
  })
)

// ── مشاركةُ حزمةِ البرنامج ───────────────────────────────────────────────────
//
// لا ورقةَ مشاركةٍ في غنو/لينكس كالتي في أندرويد، فالمعنى يُؤدّى بأقربِ ما
// يُؤدّيه سطحُ المكتب: من يعملُ من AppImage تُكشَفُ له الحزمةُ في مديرِ الملفّاتِ
// جاهزةً للإرفاقِ في أيِّ تطبيق، ومن ثبَّتَ deb أو rpm فلا ملفَّ عندَه أصلاً —
// المُثبِّتُ فكَّ الحزمةَ ومحاها — فتُفتَحُ له صفحةُ الإصداراتِ لينزّلَ ما يشاركُه.
ipcMain.handle('share-package', async () => {
  const appImage = process.env.APPIMAGE
  if (appImage && fs.existsSync(appImage)) {
    shell.showItemInFolder(appImage)
    return { kind: 'appimage', path: appImage }
  }
  await shell.openExternal('https://github.com/SalehGNUTUX/GMD/releases/latest')
  return { kind: 'releases' }
})

// ── المعرض: ما في مجلَّدَي الحفظ ──────────────────────────────────────────────
//
// نسخةُ الهاتفِ تقرأُ `Movies/GMD` و`Music/GMD` لأنّ أندرويد يفرضُهما، وهنا
// المسارُ يختارُه المستخدم — فيُقرَأُ مجلَّدا الحفظِ الافتراضيّانِ من الإعدادات.
//
// والقراءةُ تنزلُ ثلاثةَ مستويات، والقائمةُ هي **المجلَّدُ الحاضنُ للملفِّ** لا
// أوّلُ مجلَّدٍ تحتَ الجذر. وكانَ المستوى واحداً والنسبةُ إلى أوّلِ مجلَّد، فمن
// ضبطَ مجلَّدَ حفظِه على `~/Music` بينما ينزّلُ في `~/Music/GMD/‹القائمة›` لم يُرَ
// له إلّا مجلَّدُ `GMD` قائمةً واحدةً فارغةً إلّا من مفرداتِه، وضاعت قوائمُه
// الحقيقيّةُ تحتَه. وهو ما وقعَ في الحزمةِ المثبَّتةِ دونَ شجرةِ التطوير: مسارُ
// الحفظِ فيهما مختلف.
const VIDEO_EXT = new Set(['.mp4', '.mkv', '.webm', '.avi', '.mov', '.m4v', '.ts', '.flv'])
const AUDIO_EXT = new Set(['.mp3', '.m4a', '.opus', '.flac', '.wav', '.ogg', '.oga', '.aac'])

const COVER_DIR = () => path.join(app.getPath('userData'), 'covers')

/**
 * المجلَّداتُ التي يجوزُ للمعرضِ أن يقرأَها: ما اختارَه المستخدمُ بنافذةِ اختيارِ
 * المجلَّدِ لا غير، محفوظةً بينَ الجلسات.
 *
 * كانَ `gallery-list` يقرأُ أيَّ جذرٍ يُرسَلُ إليه، وكلُّ ملفِّ وسائطَ تحتَه يصيرُ
 * مقروءاً لـ`media://` وقابلاً للحذفِ بـ`gallery-trash` — فنداءٌ واحدٌ بـ`/`
 * يفتحُ القرصَ كلَّه. وأوّلُ تشغيلٍ بعدَ هذا التعديلِ يقبلُ ما في إعداداتِ المستخدمِ
 * مرّةً واحدة، وإلّا فرغَ معرضُ كلِّ من حدّثَ البرنامج.
 */
const ROOTS_DB = () => path.join(app.getPath('userData'), 'gallery-roots.json')

function loadRoots() {
  try {
    const raw = JSON.parse(fs.readFileSync(ROOTS_DB(), 'utf8'))
    return Array.isArray(raw) ? raw.filter(r => typeof r === 'string') : []
  } catch (e) { return null }   // null: لا ملفَّ بعد — أوّلُ تشغيل
}

/** جذرٌ واسعٌ كهذا ليس مجلَّدَ حفظٍ بل القرصُ نفسُه أو أعلاه. */
function tooBroad(dir) {
  return dir === path.parse(dir).root || path.dirname(dir) === path.parse(dir).root
}

function allowRoot(dir) {
  if (!dir) return
  const resolved = path.resolve(String(dir))
  if (tooBroad(resolved)) return
  const roots = loadRoots() || []
  if (roots.includes(resolved)) return
  try {
    ensureDir(path.dirname(ROOTS_DB()))
    fs.writeFileSync(ROOTS_DB(), JSON.stringify([...roots, resolved].slice(-200)))
  } catch (e) { log(`roots write error: ${e.message}`) }
}

function isAllowedRoot(dir, roots) {
  return roots.some(r => dir === r || dir.startsWith(r + path.sep))
}

function scanDir(dir, folder, out, depth) {
  let entries
  try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch (e) { return }
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      // المجلَّدُ الحاضنُ هو القائمة: يُمرَّرُ اسمُه هو لا اسمُ جدِّه
      if (entry.name.startsWith('.gmd-')) continue   // مجلَّدُ عملِ تنزيلٍ جارٍ
      if (depth > 0) scanDir(full, entry.name, out, depth - 1)
      continue
    }
    if (!entry.isFile()) continue
    const ext = path.extname(entry.name).toLowerCase()
    const isAudio = AUDIO_EXT.has(ext)
    if (!isAudio && !VIDEO_EXT.has(ext)) continue
    let st
    try { st = fs.statSync(full) } catch (e) { continue }
    if (!st.size) continue
    out.push({
      path: full,
      name: entry.name,
      folder,
      isAudio,
      size: st.size,
      mtime: Math.floor(st.mtimeMs),
    })
  }
}

ipcMain.handle('gallery-list', async (event, roots) => {
  const seen = new Set()
  const out = []
  let allowed = loadRoots()
  if (allowed === null) {
    // أوّلُ تشغيل: ما في الإعداداتِ اختارَه المستخدمُ في إصدارٍ سابق
    // والملفُّ يُكتَبُ ولو فارغاً، كي لا يتكرّرَ هذا القبولُ في كلِّ جلسة
    try { ensureDir(path.dirname(ROOTS_DB())); fs.writeFileSync(ROOTS_DB(), '[]') } catch (e) {}
    for (const r of [].concat(roots || [])) if (r) allowRoot(r)
    allowed = loadRoots() || []
  }
  // مجلَّدا الفيديو والصوتِ الافتراضيّانِ من عندِنا لا من المُصيِّر
  const own = [dirs.get('video'), dirs.get('audio')]
  own.forEach(allowRoot)
  allowed = loadRoots() || []
  for (const root of [...own, ...[].concat(roots || [])]) {
    if (!root) continue
    const resolved = path.resolve(String(root))
    if (tooBroad(resolved) || !isAllowedRoot(resolved, allowed)) {
      log(`gallery-list: refused root not chosen by the user: ${resolved}`)
      continue
    }
    if (seen.has(resolved) || !fs.existsSync(resolved)) continue
    seen.add(resolved)
    scanDir(resolved, null, out, 3)
  }
  // جذرانِ متداخلانِ (`~/Videos` و`~/Videos/GMD`) كانا يُدرجانِ الملفَّ مرّتين
  const unique = new Set()
  for (let i = out.length - 1; i >= 0; i--) {
    if (unique.has(out[i].path)) out.splice(i, 1)
    else unique.add(out[i].path)
  }
  // ما في المعرضِ مقروءٌ للمشغّلِ الداخليّ: `media://` لا يخدمُ إلّا ما اختارَه
  // المستخدم، ومجلَّدُ الحفظِ اختيارُه
  remember(out.map(e => e.path))
  out.sort((a, b) => b.mtime - a.mtime)
  return out
})

/**
 * صورةُ المقطع: إطارٌ من المرئيِّ أو غلافٌ مدموجٌ في الصوت.
 *
 * تُستخرَجُ مرّةً وتُخزَّنُ في `userData/covers` ببصمةِ المسارِ وحجمِه وزمنِه، فلا
 * يُشغَّلُ ffmpeg على ملفٍّ مرّتين. ومن لا صورةَ له تُكتَبُ له علامةٌ فارغةٌ فلا
 * يُعادُ السؤالُ عنه كلَّما فُتِحَ المعرض.
 */
ipcMain.handle('gallery-thumb', async (event, filePath) => {
  const target = path.resolve(String(filePath || ''))
  if (!pickedFiles.has(target)) return null
  let st
  try { st = fs.statSync(target) } catch (e) { return null }

  const key = require('crypto').createHash('sha1')
    .update(`${target}:${st.size}:${Math.floor(st.mtimeMs)}`).digest('hex')
  const dir = COVER_DIR()
  ensureDir(dir)
  const jpg = path.join(dir, key + '.jpg')
  const none = path.join(dir, key + '.none')

  if (fs.existsSync(none)) return null
  if (fs.existsSync(jpg)) {
    try { return 'data:image/jpeg;base64,' + fs.readFileSync(jpg).toString('base64') }
    catch (e) { return null }
  }

  const isAudio = AUDIO_EXT.has(path.extname(target).toLowerCase())
  // الصوتُ: الغلافُ تيّارُ صورةٍ داخلَه. والمرئيُّ: إطارٌ بعدَ ثوانٍ من أوّلِه —
  // فأوّلُ إطارٍ سوادٌ في أكثرِ المقاطع.
  const argv = isAudio
    ? ['-v', 'error', '-i', target, '-an', '-frames:v', '1',
       '-vf', 'scale=320:-1', '-y', jpg]
    : ['-v', 'error', '-ss', '3', '-i', target, '-frames:v', '1',
       '-vf', 'scale=320:-1', '-y', jpg]

  const ok = await new Promise(resolve => {
    execFile('ffmpeg', argv, { timeout: 20000 }, error => resolve(!error))
  })
  if (!ok || !fs.existsSync(jpg) || !fs.statSync(jpg).size) {
    try { fs.writeFileSync(none, '') } catch (e) {}
    try { if (fs.existsSync(jpg)) fs.unlinkSync(jpg) } catch (e) {}
    return null
  }
  try { return 'data:image/jpeg;base64,' + fs.readFileSync(jpg).toString('base64') }
  catch (e) { return null }
})

/** الحذفُ إلى سلّةِ المهملاتِ لا محواً: خطأُ نقرةٍ لا يُهلِكُ تنزيلَ ساعة. */
ipcMain.handle('gallery-trash', async (event, paths) => {
  const list = [].concat(paths || [])
  let done = 0
  let message = null
  for (const p of list) {
    const target = path.resolve(String(p))
    if (!pickedFiles.has(target)) continue
    try { await shell.trashItem(target); done++; pickedFiles.delete(target) }
    catch (e) { message = e.message || String(e) }
  }
  return { count: done, error: done === list.length ? null : message }
})

ipcMain.handle('gallery-reveal', async (event, filePath) => {
  const target = path.resolve(String(filePath || ''))
  if (!pickedFiles.has(target)) return false
  shell.showItemInFolder(target)
  return true
})

ipcMain.handle('gallery-open', async (event, filePath) => {
  const target = path.resolve(String(filePath || ''))
  if (!pickedFiles.has(target)) return false
  const err = await shell.openPath(target)
  return !err
})

// ── قسمُ الملفّات: ما نُزِّلَ برابطٍ مباشر ────────────────────────────────────
//
// المعرضُ للمرئيِّ والصوتيِّ وحدَهما، وما يُنزَّلُ برابطٍ مباشرٍ قد يكونُ أيَّ شيء.
// والمصدرُ **سجلٌّ بما أنتجَه التنزيلُ فعلاً** يكتبُه المشغّلُ لا قراءةُ مجلَّد.
//
// والسجلُّ في عمليّةِ main لا في `localStorage`: ما فيه يصيرُ مقروءاً لـ`media://`
// وقابلاً للحذف، فلو كتبَه المُصيِّرُ لأمكنَ أن يُدسَّ فيه أيُّ مسار.
const FILES_DB = () => path.join(app.getPath('userData'), 'direct-files.json')
function loadFilesDb() {
  try {
    const raw = JSON.parse(fs.readFileSync(FILES_DB(), 'utf8'))
    return Array.isArray(raw) ? raw.filter(e => e && typeof e.path === 'string') : []
  } catch (e) { return [] }
}

function saveFilesDb(list) {
  try {
    ensureDir(path.dirname(FILES_DB()))
    const tmp = FILES_DB() + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(list.slice(0, 5000)))
    fs.renameSync(tmp, FILES_DB())
  } catch (e) { log(`files db write error: ${e.message}`) }
}

function registerFiles(found, url) {
  const at = Date.now()
  const db = loadFilesDb().filter(e => !found.includes(e.path))
  saveFilesDb([...found.map(p => ({ path: p, url: String(url || ''), at })), ...db])
  broadcast('files-changed', null)
}

/** ما في السجلِّ وما زالَ على القرص؛ والمحذوفُ خارجَ البرنامجِ يسقطُ منه. */
ipcMain.handle('files-list', async () => {
  const db = loadFilesDb()
  const out = []
  const kept = []
  for (const e of db) {
    let st
    try { st = fs.statSync(e.path) } catch (err) { continue }
    if (!st.isFile()) continue
    kept.push(e)
    out.push({
      path: e.path,
      name: path.basename(e.path),
      dir: path.dirname(e.path),
      url: e.url || '',
      at: e.at || 0,
      size: st.size,
      mtime: Math.floor(st.mtimeMs),
    })
  }
  if (kept.length !== db.length) saveFilesDb(kept)
  remember(out.map(e => e.path))
  return out
})

/** حذفٌ إلى المهملات، مقصورٌ على ما في السجلّ. */
ipcMain.handle('files-trash', async (event, paths) => {
  const list = [].concat(paths || []).map(p => path.resolve(String(p)))
  const db = loadFilesDb()
  const known = new Set(db.map(e => e.path))
  const gone = []
  let message = null
  for (const target of list) {
    if (!known.has(target)) continue
    try { await shell.trashItem(target); gone.push(target); pickedFiles.delete(target) }
    catch (e) { message = e.message || String(e) }
  }
  if (gone.length) saveFilesDb(db.filter(e => !gone.includes(e.path)))
  return { count: gone.length, error: gone.length === list.length ? null : message }
})

/** يُسقِطُ مداخلَ من القسمِ ويتركُ ملفّاتِها على القرص. */
ipcMain.handle('files-forget', async (event, paths) => {
  const drop = new Set([].concat(paths || []).map(p => path.resolve(String(p))))
  const db = loadFilesDb()
  saveFilesDb(db.filter(e => !drop.has(e.path)))
  return true
})

// ── اسمُ خرجٍ لا يدهسُ ملفّاً قائماً ──────────────────────────────────────────
//
// التحويلُ والقصُّ يكتبانِ بـ`-y`، فتحويلُ `a.mkv` إلى mp4 كانَ يمحو `a.mp4` القائمَ
// بلا سؤال — وقد يكونُ هو الأصلَ نفسَه. فيُضافُ ` (1)` و` (2)` حتّى يخلو الاسم.
// و[reserved] أسماءٌ حجزَتها مهامُّ الدفعةِ نفسِها قبلَ أن تُكتَب.
ipcMain.handle('unique-path', async (event, wanted, reserved) => {
  const target = path.resolve(String(wanted || ''))
  const taken = new Set([].concat(reserved || []).map(p => path.resolve(String(p))))
  const ext = path.extname(target)
  const stem = target.slice(0, target.length - ext.length)
  let candidate = target
  for (let i = 1; fs.existsSync(candidate) || taken.has(candidate); i++) {
    candidate = `${stem} (${i})${ext}`
    if (i > 9999) break
  }
  return candidate
})

// ── Media info (online) ──────────────────────────────────────────────────────
const mediaInfo = url =>
  new Promise(resolve => {
    askYtdlp(['--dump-json', '--no-playlist', '--no-warnings', '--', String(url)], { timeout: 45000, maxBuffer: 32 * 1024 * 1024 }, (error, stdout) => {
      if (error || !stdout) { resolve(null); return }
      try {
        const info = JSON.parse(stdout)
        resolve({
          title:      info.title || '—',
          uploader:   info.uploader || '—',
          duration:   info.duration_string || String(info.duration || '—'),
          resolution: info.resolution || '—',
          ext:        info.ext || '—',
          views:      info.view_count ? info.view_count.toLocaleString() : '—',
          description: String(info.description || ''),
          webpage_url: info.webpage_url || url
        })
      } catch(e) { resolve(null) }
    })
  })
ipcMain.handle('get-media-info', (event, url) => mediaInfo(url))

/**
 * العنوانُ ونصُّ الوصفِ لا غير، لمقطعٍ أو قائمة. و`--flat-playlist` يأخذُ وصفَ القائمةِ
 * نفسِها بطلبٍ واحدٍ بدلَ زيارةِ عناصرِها، وسببُ الفشلِ يعودُ مع الجواب.
 */
ipcMain.handle('get-media-text', (event, url) => new Promise(resolve => {
  if (!/^https?:\/\//i.test(String(url))) { resolve({ ok: false, error: 'bad url' }); return }
  askYtdlp(['-J', '--flat-playlist', '--no-playlist', '--no-warnings', '--', String(url)],
    { timeout: 60000, maxBuffer: 64 * 1024 * 1024 }, (error, stdout) => {
      try {
        const i = JSON.parse(stdout)
        resolve({ ok: true, title: i.title || '', description: i.description || '', uploader: i.uploader || i.channel || '' })
      } catch (e) {
        log(`media text failed: ${error?.message || e.message}`)
        resolve({ ok: false, error: (/^ERROR:.*$/m.exec(error?.message || '') || [''])[0].slice(0, 400) })
      }
    })
}))

// ── File info (local, via ffprobe) ───────────────────────────────────────────
ipcMain.handle('get-file-info', async (event, filePath) => {
  return new Promise(resolve => {
    const argv = ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', String(filePath)]
    execFile('ffprobe', argv,
      { timeout: 15000, maxBuffer: 8 * 1024 * 1024 },
      (error, stdout) => {
        if (error || !stdout) { resolve(null); return }
        try {
          const data = JSON.parse(stdout)
          const format      = data.format || {}
          const videoStream = (data.streams || []).find(s => s.codec_type === 'video')
          const audioStream = (data.streams || []).find(s => s.codec_type === 'audio')

          const sizeBytes = parseInt(format.size) || 0
          const sizeMB    = (sizeBytes / 1024 / 1024).toFixed(2)
          const durSec    = parseFloat(format.duration) || 0
          const h = Math.floor(durSec / 3600)
          const m = Math.floor((durSec % 3600) / 60)
          const s = Math.floor(durSec % 60)
          const duration = h > 0
            ? `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'00')}`
            : `${String(m).padStart(2,'0')}:${String(s).padStart(2,'00')}`

          resolve({
            size:            `${sizeMB} MB`,
            sizeBytes,
            duration,
            durationSeconds: durSec,
            videoCodec:      videoStream?.codec_name || null,
            audioCodec:      audioStream?.codec_name || null,
            width:           videoStream?.width  || null,
            height:          videoStream?.height || null,
            bitrate:         format.bit_rate ? `${Math.round(parseInt(format.bit_rate)/1000)} kbps` : null,
            isVideo:         !!videoStream,
            isAudio:         !videoStream && !!audioStream
          })
        } catch(e) { resolve(null) }
      }
    )
  })
})

// ── Desktop integration ──────────────────────────────────────────────────────
ipcMain.handle('install-desktop', async () => {
  const desktopDir = path.join(os.homedir(), '.local', 'share', 'applications')
  const iconDir    = path.join(os.homedir(), '.local', 'share', 'icons', 'hicolor', '256x256', 'apps')
  ensureDir(desktopDir)
  ensureDir(iconDir)

  const iconDest = path.join(iconDir, 'gmd.png')
  const iconSrc  = isDev
    ? path.join(__dirname, '../public/gmd-icon.png')
    : path.join(process.resourcesPath, 'app.asar.unpacked', 'public', 'gmd-icon.png')

  if (fs.existsSync(iconSrc)) fs.copyFileSync(iconSrc, iconDest)

  const desktopContent = `[Desktop Entry]
Version=1.0
Name=GMD
GenericName=Media Downloader
Comment=GNU Media Downloader — Download and convert media on GNU/Linux
Exec=${launcher()} %U
Icon=${iconDest}
Terminal=false
Type=Application
Categories=AudioVideo;Network;Utility;
Keywords=download;video;audio;youtube;convert;media;
StartupNotify=true
MimeType=x-scheme-handler/gmd;
`
  fs.writeFileSync(path.join(desktopDir, 'gmd.desktop'), desktopContent)
  execFile('update-desktop-database', [desktopDir], () => {})   // best effort
  return true
})

// ── Uninstall ────────────────────────────────────────────────────────────────
ipcMain.handle('uninstall', async () => {
  const toRemove = [
    YTDLP,
    path.join(os.homedir(), '.local', 'share', 'applications', 'gmd.desktop'),
    path.join(os.homedir(), '.local', 'share', 'icons', 'hicolor', '256x256', 'apps', 'gmd.png'),
  ]
  // مهمّةٌ جاريةٌ تستعملُ yt-dlp الذي سيُحذَف: تُوقَفُ أوّلاً لا تُترَكُ يتيمة
  quitting = true
  runner.killAll()
  setAutostart(false)
  browsers.unregisterAll()
  toRemove.forEach(f => { try { fs.unlinkSync(f) } catch(e) {} })
  app.quit()
  return true
})

// ── Language sync (for native context menu) ───────────────────────────────────
ipcMain.on('set-language', (event, lang) => { appLanguage = String(lang || 'ar'); languageSynced = true; tray.update(runner.active()) })

// ── App self-update ──────────────────────────────────────────────────────────
ipcMain.handle('update-check', async (event, opts) => {
  const r = await updater.check(opts || {})
  log(`update check: ${JSON.stringify({ ok: r.ok, available: r.updateAvailable, version: r.version, channel: r.channel })}`)
  return r
})

ipcMain.handle('update-download', async (event, asset) => {
  const r = await updater.download(asset, p => mainWindow?.webContents.send('update-progress', p))
  log(`update download: ${r.ok ? 'ok ' + r.file : 'failed ' + (r.error || r.cancelled)}`)
  return r
})

ipcMain.handle('update-cancel',  ()             => updater.cancelDownload())
ipcMain.handle('update-install', async (event, file) => {
  const r = await updater.install(file)
  log(`update install: ${r.ok ? 'ok' : `${r.reason || ''} ${r.code ?? ''} ${r.error}`}`)
  return r
})
/** من أغلقَ النافذةَ إلى الشريطِ لا يرى رسالةً داخلَها، فيأتيه إشعارُ النظام. */
ipcMain.handle('update-announce', (event, version) => {
  if (mainWindow?.isVisible() && mainWindow.isFocused()) return
  notify(t('إصدارٌ جديدٌ من GMD', 'A new GMD version is out'),
    t(`الإصدار ${version}. انقر للتحديث.`, `Version ${version}. Click to update.`), () => showMain())
})
ipcMain.handle('update-restart', ()             => {
  // `app.exit` لا يُطلِقُ `before-quit`: تُحفَظُ المهامُّ وتُوقَفُ هنا، وإلّا بقيت يتيمة
  quitting = true
  runner.killAll(true)
  updater.restart()
})
ipcMain.handle('update-reveal',  (event, file)  => updater.revealFile(file))
ipcMain.handle('update-channel', async ()       => (await updater.detectChannel()).kind)

// ── Misc ─────────────────────────────────────────────────────────────────────
ipcMain.handle('get-app-version', () => app.getVersion())
ipcMain.handle('get-home-dir',    () => os.homedir())
