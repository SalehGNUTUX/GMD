/**
 * النوافذُ المصغَّرةُ وأيقونةُ شريطِ النظام.
 *
 * لكلِّ تنزيلٍ نافذتُه: تُصغَّرُ وتُكبَّرُ وتُغلَقُ وحدَها، وإغلاقُها لا يمسُّ التنزيل —
 * المهمّةُ في `runner.js` والنافذةُ عينٌ عليها. وعندَ الاكتمالِ ترتفعُ من تلقائِها
 * ومعها أزرارُ ما بعدَ التنزيل.
 */
const { BrowserWindow, Tray, Menu, nativeImage, screen } = require('electron')
const { execFile } = require('child_process')

/**
 * يُظهِرُ النافذةَ فوقَ غيرِها. و`restore()` لا يكفي: بروتوكولُ Wayland لا يُتيحُ
 * للتطبيقِ أن يستعيدَ نافذةً صُغِّرت، فتُخفى وتُظهَرُ فيُنشِئُها المديرُ من جديدٍ فوقَ الكلّ.
 */
function raise(win, focus = true) {
  if (!win || win.isDestroyed()) return
  const wayland = !!process.env.WAYLAND_DISPLAY || process.env.XDG_SESSION_TYPE === 'wayland'
  if (win.isMinimized()) {
    win.restore()
    if (wayland) win.hide()
  } else if (wayland && win.isVisible() && !win.isFocused()) win.hide()
  if (focus) { win.show(); win.focus() } else win.showInactive()
  win.moveTop()
}

function createMinis({ preload, icon, load, harden, title }) {
  const wins = new Map()

  function open(key, query, { width = 460, height = 250 } = {}) {
    const old = wins.get(key)
    if (old && !old.isDestroyed()) { raise(old); return old }
    const { workArea } = screen.getPrimaryDisplay()
    const step = (wins.size % 6) * 34
    const win = new BrowserWindow({
      width, height, minWidth: 340, minHeight: 170,
      x: workArea.x + workArea.width - width - 24 - step, y: workArea.y + workArea.height - height - 24 - step,
      title: title(key), icon, show: false, frame: false, backgroundColor: '#121212',
      webPreferences: { nodeIntegration: false, contextIsolation: true, preload, backgroundThrottling: false },
    })
    wins.set(key, win)
    harden(win)
    load(win, query)
    win.once('ready-to-show', () => { if (!win.isDestroyed()) win.show() })
    win.on('closed', () => { if (wins.get(key) === win) wins.delete(key) })
    return win
  }
  return {
    open,
    get: key => wins.get(key) || null,
    raise: (key, focus) => { const w = wins.get(key); if (w) raise(w, focus) },
    close: key => { const w = wins.get(key); if (w && !w.isDestroyed()) w.close() },
    closeAll: () => wins.forEach(w => { if (!w.isDestroyed()) w.destroy() }),
    each: fn => wins.forEach(w => { if (!w.isDestroyed()) fn(w) }),
    has: key => wins.has(key),
  }
}

/** أفي سطحِ المكتبِ من يعرضُ الأيقونات؟ (غنوم بلا إضافةٍ لا يعرضُها فتُخفى النافذةُ بلا رجعة) */
const trayHost = () => new Promise(resolve => {
  execFile('gdbus', ['call', '--session', '--dest', 'org.freedesktop.DBus', '--object-path', '/org/freedesktop/DBus',
    '--method', 'org.freedesktop.DBus.NameHasOwner', 'org.kde.StatusNotifierWatcher'], { timeout: 4000 },
  (e, out) => resolve(!e && /true/.test(out)))
})

function createTray({ icon, t, onOpen, onToggle, onTasks, onStopAll, onQuit }) {
  let tray = null
  const build = (active = []) => {
    if (!tray) return
    const items = active.slice(0, 8).map(j => ({
      label: `${j.title || '…'}`.slice(0, 48) + (j.percent !== null ? `  ${Math.floor(j.percent)}%` : ''),
      click: () => onTasks(j.jobId),
    }))
    tray.setToolTip(active.length ? `GMD — ${t('مهامُّ جارية', 'running')}: ${active.length}` : 'GMD')
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: t('فتح GMD', 'Open GMD'), click: onOpen },
      { label: t('متابعة المهامّ', 'Task monitor'), click: () => onTasks() },
      ...(items.length ? [{ type: 'separator' }, ...items, { label: t('إيقاف الكلّ', 'Stop all'), click: onStopAll }] : []),
      { type: 'separator' },
      { label: t('إنهاء', 'Quit'), click: onQuit },
    ]))
  }
  return {
    start: () => {
      if (tray) return
      try {
        tray = new Tray(nativeImage.createFromPath(icon).resize({ width: 32, height: 32, quality: 'best' }))
        tray.on('click', onToggle)
        build()
      } catch (e) { tray = null }
    },
    update: build,
    destroy: () => { tray?.destroy(); tray = null },
    ok: () => !!tray,
  }
}

module.exports = { createMinis, createTray, trayHost, raise }
