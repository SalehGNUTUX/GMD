const { contextBridge, ipcRenderer } = require('electron')

/** اشتراكٌ يُعيدُ دالّةَ فكِّه. */
const on = channel => cb => {
  const fn = (event, data) => cb(data)
  ipcRenderer.on(channel, fn)
  return () => ipcRenderer.removeListener(channel, fn)
}

contextBridge.exposeInMainWorld('electronAPI', {
  // Window controls
  minimize: () => ipcRenderer.invoke('minimize'),
  maximize: () => ipcRenderer.invoke('maximize'),
  close:    () => ipcRenderer.invoke('close'),
  quit:     () => ipcRenderer.invoke('quit'),
  showMain: (view) => ipcRenderer.invoke('show-main', view),

  // External links
  openExternal: (url) => ipcRenderer.invoke('open-external', url),

  // File / folder dialogs
  selectFolder:        (start)  => ipcRenderer.invoke('select-folder', start),
  selectFile:          ()       => ipcRenderer.invoke('select-file'),
  selectMultipleFiles: ()       => ipcRenderer.invoke('select-multiple-files'),
  openFolder:          (path)   => ipcRenderer.invoke('open-folder', path),

  // Dependency checks
  checkYtdlp:     ()     => ipcRenderer.invoke('check-ytdlp'),
  checkFfmpeg:    ()     => ipcRenderer.invoke('check-ffmpeg'),
  checkTool:      (tool) => ipcRenderer.invoke('check-tool', tool),
  getToolVersion: (tool) => ipcRenderer.invoke('get-tool-version', tool),

  // Package manager & tool installation
  detectPackageManager: ()             => ipcRenderer.invoke('detect-package-manager'),
  installTool:          (params)       => ipcRenderer.invoke('install-tool', params),

  // yt-dlp
  installYtdlp: () => ipcRenderer.invoke('install-ytdlp'),
  updateYtdlp:  () => ipcRenderer.invoke('update-ytdlp'),

  // Run shell command (streaming)
  runCommand:     (params) => ipcRenderer.invoke('run-command', params),
  /** بلا معرِّفٍ تُلغى كلُّ المهامّ الجارية؛ وبمعرِّفٍ تُلغى واحدةٌ بعينها. */
  cancelCommand:  (jobId)  => ipcRenderer.invoke('cancel-command', jobId),
  runningJobs:    ()       => ipcRenderer.invoke('running-jobs'),
  checkPlaylist:  (url)    => ipcRenderer.invoke('check-playlist', url),

  // المهامُّ ونوافذُها
  jobsList:   ()   => ipcRenderer.invoke('jobs-list'),
  jobsClear:  (id) => ipcRenderer.invoke('jobs-clear', id),
  jobOutput:  (id) => ipcRenderer.invoke('job-output', id),
  retryJob:   (id) => ipcRenderer.invoke('job-retry', id),
  onJobRetry:    on('job-retry'),
  openMini:   (id) => ipcRenderer.invoke('mini-open', id),
  onJobState:    on('job-state'),
  onJobsCleared: on('jobs-cleared'),
  jobsDismiss: (ids) => ipcRenderer.invoke('jobs-dismiss', ids),
  jobsPutBack: (token) => ipcRenderer.invoke('jobs-put-back', token),
  jobsLastDismissed: () => ipcRenderer.invoke('jobs-last-dismissed'),
  onJobsDismissed: on('jobs-dismissed'),
  onNavigate:    on('navigate'),

  // إعداداتُ main والمجلَّداتُ الافتراضيّةُ بالنوع
  getPrefs:    ()          => ipcRenderer.invoke('prefs-get'),
  setPrefs:    (patch)     => ipcRenderer.invoke('prefs-set', patch),
  listDirs:    ()          => ipcRenderer.invoke('dirs-list'),
  setDir:      (type, dir) => ipcRenderer.invoke('dirs-set', type, dir),
  migrateDirs: (old)       => ipcRenderer.invoke('dirs-migrate', old),
  typeOfFile:  (name)      => ipcRenderer.invoke('dir-type', name),
  onPrefsChanged: on('prefs-changed'),
  onDirsChanged:  on('dirs-changed'),
  onFilesChanged: on('files-changed'),

  // المشاركة
  shareTargets: ()          => ipcRenderer.invoke('share-targets'),
  shareFile:    (path, how) => ipcRenderer.invoke('share-file', path, how),
  dragFile:     (path)      => ipcRenderer.send('drag-file', path),

  // المتصفّحاتُ وإضافتُها
  rendererReady:   ()          => ipcRenderer.invoke('renderer-ready'),
  onBrowserAdd:    on('browser-add'),
  browsersList:    ()          => ipcRenderer.invoke('browsers-list'),
  browserInfo:     (key)       => ipcRenderer.invoke('browser-info', key),
  browserSetup:    (key)       => ipcRenderer.invoke('browser-setup', key),
  browserInstall:  (key)       => ipcRenderer.invoke('browser-install', key),
  browserRemove:   (key)       => ipcRenderer.invoke('browser-remove', key),
  browserIgnore:   (key, yes)  => ipcRenderer.invoke('browser-ignore', key, yes),
  extensionFolder: ()          => ipcRenderer.invoke('extension-folder'),
  onBrowserConnected: on('browser-connected'),
  onBrowsersChanged:  on('browsers-changed'),

  // المعرض والمشغّل
  galleryList:   (roots)    => ipcRenderer.invoke('gallery-list', roots),
  galleryThumb:  (filePath) => ipcRenderer.invoke('gallery-thumb', filePath),
  galleryTrash:  (paths)    => ipcRenderer.invoke('gallery-trash', paths),
  galleryReveal: (filePath) => ipcRenderer.invoke('gallery-reveal', filePath),
  galleryOpen:   (filePath) => ipcRenderer.invoke('gallery-open', filePath),
  sharePackage:  ()         => ipcRenderer.invoke('share-package'),
  uniquePath:    (p, reserved) => ipcRenderer.invoke('unique-path', p, reserved),

  // قسمُ الملفّات: ما نُزِّلَ برابطٍ مباشر
  filesList:   ()      => ipcRenderer.invoke('files-list'),
  filesTrash:  (paths) => ipcRenderer.invoke('files-trash', paths),
  filesForget: (paths) => ipcRenderer.invoke('files-forget', paths),

  // Media info
  getMediaInfo: (url)      => ipcRenderer.invoke('get-media-info', url),
  getMediaText: (url)      => ipcRenderer.invoke('get-media-text', url),
  getFileInfo:  (filePath) => ipcRenderer.invoke('get-file-info', filePath),

  // Self-update
  updateCheck:    (opts) => ipcRenderer.invoke('update-check', opts),
  updateDownload: (asset)=> ipcRenderer.invoke('update-download', asset),
  updateCancel:   ()     => ipcRenderer.invoke('update-cancel'),
  updateInstall:  (file) => ipcRenderer.invoke('update-install', file),
  updateRestart:  ()     => ipcRenderer.invoke('update-restart'),
  updateReveal:   (file) => ipcRenderer.invoke('update-reveal', file),
  updateAnnounce: (version) => ipcRenderer.invoke('update-announce', version),
  onToolUpdated:  on('tool-updated'),
  updateChannel:  ()     => ipcRenderer.invoke('update-channel'),
  // يُعيدُ دالّةَ فكِّ الاشتراك: كلُّ زيارةٍ للإعداداتِ كانت تُضيفُ مستمعاً لا يُزال
  onUpdateProgress: (cb) => {
    const fn = (event, data) => cb(data)
    ipcRenderer.on('update-progress', fn)
    return () => ipcRenderer.removeListener('update-progress', fn)
  },

  // App
  installDesktop: () => ipcRenderer.invoke('install-desktop'),
  uninstall:      () => ipcRenderer.invoke('uninstall'),
  getAppVersion:  () => ipcRenderer.invoke('get-app-version'),
  getHomeDir:     () => ipcRenderer.invoke('get-home-dir'),

  // Language sync for native context menu
  setLanguage: (lang) => ipcRenderer.send('set-language', lang),
})
