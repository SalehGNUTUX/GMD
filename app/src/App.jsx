import React, { useState, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import Header from './components/Header'
import MainMenu from './components/MainMenu'
import Sidebar from './components/Sidebar'
import DownloadVideo from './components/DownloadVideo'
import DownloadAudio from './components/DownloadAudio'
import DownloadConvert from './components/DownloadConvert'
import ConvertLocal from './components/ConvertLocal'
import ExtraOptions from './components/ExtraOptions'
import Files from './components/Files'
import ClipMedia from './components/ClipMedia'
import MediaInfo from './components/MediaInfo'
import Gallery from './components/Gallery'
import Player from './components/Player'
import PlayerBar from './components/PlayerBar'
import Settings from './components/Settings'
import History from './components/History'
import Tasks from './components/Tasks'
import Shrink from './components/Shrink'
import UndoDismiss from './components/UndoDismiss'
import ProgressModal from './components/ProgressModal'
import ResultModal from './components/ResultModal'
import { AlertTriangle, ArrowUpCircle, X, Loader2 } from 'lucide-react'
import UpdateDialog from './components/UpdateDialog'
import { readUpdatePrefs } from './components/UpdateManager'
import { finishHistory, settleOrphans, startHistory } from './history'
import { clearPosition, loadQueue, loadVolume, mediaUrl, positionOf, savePosition, saveQueue, saveVolume, setWatching } from './library'
import { readSettings } from './settings'
import { isLive, useJobs } from './hooks'
import { PlayerContext } from './stage'
import { browserStep, nameFromUrl } from './requests'
import { percentText } from './format'

const CHECK_EVERY = 6 * 60 * 60 * 1000

/** حالةُ قسمٍ فارغة. الحقولُ كلُّها هنا كي لا يُنسى واحدٌ عندَ التصفير. */
const EMPTY_SECTION = {
  url: '', savePath: '', quality: '1080p', container: 'mp4', format: 'mp3',
  playlist: null, selected: null, clipOn: false, clipFrom: '', clipTo: '',
  shrink: { level: '', sizeMB: '', hevc: false },
  // معلوماتُ الرابطِ تُجلَبُ من تلقائِها بعدَ لصقِه — انظر `useAutoInfo`
  info: null, infoLoading: false, infoError: null,
}

function App() {
  const { t, i18n } = useTranslation()
  const [currentView, setCurrentView] = useState('menu')
  const [sidebar, setSidebar] = useState(() => localStorage.getItem('gmd-sidebar') !== 'off')
  useEffect(() => { localStorage.setItem('gmd-sidebar', sidebar ? 'on' : 'off') }, [sidebar])
  useEffect(() => {
    // الموضعُ لا الحرف: لوحةُ المفاتيحِ العربيّةُ تُعطي «لا» مكانَ B
    const key = e => { if (e.ctrlKey && !e.altKey && !e.shiftKey && e.code === 'KeyB') { e.preventDefault(); setSidebar(v => !v) } }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  /** رابطٌ أُعيدت محاولته من السجلّ؛ الطابع الزمنيّ يجعل كلّ إعادةٍ حدثاً جديداً. */
  const [retryUrl, setRetryUrl] = useState(null)
  /**
   * حالةُ كلِّ قسمٍ مرفوعةٌ هنا لا في مكوّنِه: المكوّنُ يُفكَّكُ عندَ الخروجِ من
   * الشاشة، فكانَ الرابطُ والجودةُ والقائمةُ تضيعُ بمجرَّدِ النظرِ في شاشةٍ أخرى.
   */
  const [sections, setSections] = useState({
    video: { ...EMPTY_SECTION },
    audio: { ...EMPTY_SECTION },
    files: { url: '', savePath: '' },
  })
  const patchSection = (kind, p) =>
    setSections(s => ({ ...s, [kind]: { ...s[kind], ...p } }))

  /** المهامُّ كلُّها من عمليّةِ main — أيُّ عددٍ معاً وفي القسمِ الواحد. */
  const jobs = useJobs()
  const live = jobs.filter(isLive)
  const of = kind => jobs.filter(j => j.kind === kind)
  const [progress, setProgress] = useState(null)
  const [result, setResult] = useState(null)
  const [ytdlpInstalled, setYtdlpInstalled] = useState(true)
  const [ffmpegInstalled, setFfmpegInstalled] = useState(true)
  const [showExitConfirm, setShowExitConfirm] = useState(false)
  const [appVersion, setAppVersion] = useState('')
  const [updateInfo, setUpdateInfo] = useState(null)
  const [updateAsk, setUpdateAsk] = useState(false)
  /** ملفٌّ يُفتَحُ في شاشةِ الاقتصاصِ من المعرض؛ الطابعُ الزمنيُّ يجعلُ كلَّ طلبٍ حدثاً. */
  const [clipFile, setClipFile] = useState(null)

  /**
   * المشغّلُ الصوتيُّ الداخليّ.
   *
   * عنصرُ `<audio>` واحدٌ يعيشُ في `App` لا في شاشةِ المشغّل: الشاشةُ تُفكَّكُ عندَ
   * الخروجِ منها، فلو كانَ فيها لانقطعَ الصوتُ كلَّما نظرَ المستخدمُ في شاشةٍ أخرى.
   * والحالةُ هنا كذلك، فالشريطُ السفليُّ يراها من أيِّ شاشة.
   */
  const audioRef = useRef(null)
  const [queue, setQueue] = useState([])
  const [trackIndex, setTrackIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolume] = useState(() => loadVolume().volume)
  const [muted, setMuted] = useState(() => loadVolume().muted)
  const currentTrack = queue[trackIndex] || null

  // آخرُ صفٍّ استمعَ إليه صاحبُه يعودُ موقوفاً عندَ موضعِه، فيجدُ المشغّلَ كما
  // تركَه بعدَ إغلاقِ البرنامجِ لا فارغاً.
  //
  // وتُقرَأُ مجلَّداتُ الحفظِ معه: بروتوكولُ `media://` لا يخدمُ إلّا ما اختارَه
  // المستخدمُ فعلاً في هذه الجلسة، والقراءةُ هي التي تُسجّلُ ذلك. فبلا هذا يعودُ
  // الصفُّ ظاهراً ولا يُشغَّلُ منه شيءٌ حتّى يفتحَ المستخدمُ المعرضَ بنفسِه.
  useEffect(() => {
    const saved = loadQueue()
    if (!saved?.queue?.length) return
    setQueue(saved.queue)
    setTrackIndex(Math.min(saved.index || 0, saved.queue.length - 1))
    const s = readSettings()
    const roots = [...new Set([
      s.defaultPaths?.video, s.defaultPaths?.audio,
      s.lastSaveDirs?.video, s.lastSaveDirs?.audio,
    ].filter(Boolean))]
    // ومجلَّدا الفيديو والصوتِ الافتراضيّانِ تُضيفُهما main من عندِها
    window.electronAPI.galleryList(roots).catch(() => {})
  }, [])

  // لا يُكتَبُ الصفُّ قبلَ استعادتِه: أوّلُ تمريرةٍ حالتُها فارغةٌ، فكتابتُها
  // تمحو ما حُفِظَ في الجلسةِ السابقةِ قبلَ أن يُقرَأ
  const queueRestored = useRef(false)
  useEffect(() => {
    if (!queueRestored.current) { queueRestored.current = true; return }
    saveQueue(queue, trackIndex)
    if (queue.length) setWatching(queue.map(e => e.path), trackIndex)
  }, [queue, trackIndex])

  // لا يعملُ صوتانِ معاً: ما بدأَ يُوقِفُ ما سبقَه، فيديو كانَ أو صوتاً
  useEffect(() => {
    const one = e => document.querySelectorAll('audio, video').forEach(m => { if (m !== e.target && !m.paused) m.pause() })
    document.addEventListener('play', one, true)
    return () => document.removeEventListener('play', one, true)
  }, [])

  // مصدرُ الصوتِ يتغيّرُ مع المقطع، ويُستأنَفُ من موضعِه المحفوظ
  useEffect(() => {
    const el = audioRef.current
    if (!el || !currentTrack) return
    el.src = mediaUrl(currentTrack.path)
    el.volume = volume
    el.muted = muted
    el.load()
    setPosition(0)
    setDuration(0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack?.path])

  // مستوى الصوتِ يُطبَّقُ على العنصرِ ويُحفَظُ: من خفضَه لا يريدُه كاملاً غداً
  useEffect(() => {
    const el = audioRef.current
    if (!el) return
    el.volume = volume
    el.muted = muted
    saveVolume(volume, muted)
  }, [volume, muted])

  const playCurrent = () => { audioRef.current?.play().catch(() => {}) }

  const playerApi = {
    queue, index: trackIndex, playing, position, duration, volume, muted,
    setVolume: v => { setVolume(v); if (v > 0) setMuted(false) },
    toggleMute: () => setMuted(m => !m),
    toggle: () => {
      const el = audioRef.current
      if (!el || !currentTrack) return
      if (playing) el.pause()
      else playCurrent()
    },
    next: () => {
      if (trackIndex + 1 >= queue.length) return
      setTrackIndex(trackIndex + 1)
      setPlaying(true)
    },
    // الرجوعُ في أوّلِ ثوانٍ يعودُ إلى ما قبلَه، وبعدَها يُعيدُ المقطعَ نفسَه —
    // عُرفٌ يعرفُه كلُّ مستمع
    previous: () => {
      const el = audioRef.current
      if (el && el.currentTime > 5) { el.currentTime = 0; return }
      if (trackIndex === 0) { if (el) el.currentTime = 0; return }
      setTrackIndex(trackIndex - 1)
      setPlaying(true)
    },
    seek: (seconds) => {
      const el = audioRef.current
      if (!el) return
      el.currentTime = seconds
      setPosition(seconds)
    },
    jump: (i) => { if (i === trackIndex) playCurrent(); setTrackIndex(i); setPlaying(true) },
    stop: () => {
      audioRef.current?.pause()
      setQueue([])
      setTrackIndex(0)
      setPlaying(false)
      saveQueue([], 0)
    },
  }

  /** يبدأُ صفّاً جديداً من المعرضِ أو من مهمّة، ويبقى صاحبُه حيثُ هو: المشغّلُ في الأسفل. */
  const startQueue = (entries, index) => {
    // المقطعُ نفسُه محمَّلٌ فلا يُعيدُ `src` تحميلَه، فيُشغَّلُ من هنا
    if (entries[index]?.path === currentTrack?.path) playCurrent()
    setQueue(entries)
    setTrackIndex(index)
    setPlaying(true)
  }
  const heard = { play: startQueue, toggle: playerApi.toggle, path: currentTrack?.path, playing }

  // المقطعُ الجاهزُ يُشغَّلُ إن كانَ المستخدمُ قد طلبَ التشغيل، ويُستأنَفُ من موضعِه
  const onLoadedMetadata = () => {
    const el = audioRef.current
    if (!el || !currentTrack) return
    setDuration(el.duration || 0)
    const resume = positionOf(currentTrack.path, el.duration || 0)
    if (resume > 0) el.currentTime = resume
    if (playing) playCurrent()
  }

  const onTimeUpdate = () => {
    const el = audioRef.current
    if (!el) return
    setPosition(el.currentTime)
    // موضعُ الاستماعِ يُكتَبُ كلَّ خمسِ ثوانٍ: إغلاقٌ مفاجئٌ لا يُضيعُ أكثرَ من ذلك
    if (currentTrack && Math.floor(el.currentTime) % 5 === 0) {
      savePosition(currentTrack.path, el.currentTime)
    }
  }

  const onEnded = () => {
    if (currentTrack) clearPosition(currentTrack.path)
    if (trackIndex + 1 < queue.length) { setTrackIndex(trackIndex + 1); setPlaying(true) }
    else { setPlaying(false); setWatching(queue.map(e => e.path), 0) }
  }

  // ما بقيَ موسوماً «يجري» من جلسةٍ سابقةٍ محاولةٌ انقطعت: لا مهمّةَ تنجو من
  // إغلاقِ البرنامج
  useEffect(() => { settleOrphans() }, [])

  // كلُّ اشتراكٍ مرّةً واحدةً لعمرِ النافذة، ويُفَكُّ بدالّتِه
  const actions = useRef({})
  useEffect(() => {
    const off = [
      window.electronAPI.onNavigate(view => setCurrentView(view)),
      window.electronAPI.onJobRetry(j => actions.current.retry(j)),
      window.electronAPI.onBrowserAdd(r => actions.current.add(r)),
    ]
    // ما أرسلَه المتصفّحُ قبلَ أن تجهزَ الواجهة
    window.electronAPI.rendererReady().then(list => list.forEach(r => actions.current.add(r)))
    const s = readSettings()
    window.electronAPI.migrateDirs(s.defaultPaths || null)
    return () => off.forEach(f => f())
  }, [])

  useEffect(() => {
    document.documentElement.dir = i18n.language === 'ar' ? 'rtl' : 'ltr'
    document.documentElement.lang = i18n.language
    window.electronAPI.setLanguage(i18n.language)
    checkDependencies()
  }, [i18n.language])

  // package.json is the only place the version is written
  useEffect(() => {
    window.electronAPI.getAppVersion().then(v => setAppVersion(v))
  }, [])

  // فحصٌ صامتٌ عندَ كلِّ فتحٍ ثمّ كلَّ ستِّ ساعات: البرنامجُ يبقى أيّاماً في الشريط. وإن وُجِدَ
  // جديدٌ ظهرت رسالتُه، ومن قالَ «لاحقاً» لا يُسأَلُ عن النسخةِ نفسِها قبلَ يوم
  useEffect(() => {
    let last = 0
    const look = async () => {
      const { autoCheck, allowPrerelease } = readUpdatePrefs()
      if (!autoCheck || Date.now() - last < CHECK_EVERY) return
      last = Date.now()
      const res = await window.electronAPI.updateCheck({ allowPrerelease }).catch(() => null)
      if (!res?.ok) { last = Date.now() - CHECK_EVERY + 30 * 60 * 1000; return }   // بلا شبكة: بعدَ نصفِ ساعة
      const s = readSettings()
      localStorage.setItem('gmd-settings', JSON.stringify({ ...s, lastUpdateCheck: Date.now() }))
      if (!res.updateAvailable) return
      setUpdateInfo(res)
      const put = s.updateLater
      if (put?.version === res.version && Date.now() - put.at < 24 * 60 * 60 * 1000) return
      setUpdateAsk(true)
      window.electronAPI.updateAnnounce(res.version)
    }
    const first = setTimeout(look, 3000)   // let the window settle first
    const timer = setInterval(look, 10 * 60 * 1000)
    return () => { clearTimeout(first); clearInterval(timer) }
  }, [])
  const updateLater = () => {
    localStorage.setItem('gmd-settings', JSON.stringify({ ...readSettings(), updateLater: { version: updateInfo.version, at: Date.now() } }))
    setUpdateAsk(false)
  }

  // Apply saved font on mount
  useEffect(() => {
    const s = readSettings()
    document.documentElement.setAttribute('data-font', s.fontFamily || 'noto')
  }, [])

  const checkDependencies = async () => {
    const ytdlp = await window.electronAPI.checkYtdlp()
    const ffmpeg = await window.electronAPI.checkFfmpeg()
    setYtdlpInstalled(ytdlp)
    setFfmpegInstalled(ffmpeg)
  }

  const handleInstallYtdlp = async () => {
    setProgress({ title: t('settings.updateYtdlp'), text: t('common.loading') })
    const res = await window.electronAPI.installYtdlp()
    setProgress(null)
    if (res.success) {
      setResult({ success: true, message: t('common.success') })
      setYtdlpInstalled(true)
    } else {
      setResult({ success: false, message: res.error || t('common.failed') })
    }
  }

  /** خطواتُ كلِّ مهمّةٍ كما طُلِبت، لتُعادَ كما هي: ما نزلَ منها يُكمَلُ لا يُبدأ. */
  const requested = useRef(new Map())

  /**
   * يُطلِقُ مهمّةً ويعودُ بنتيجتِها. والشاشةُ لا تنتظرُه: يبدأُ المستخدمُ غيرَها فوراً.
   *
   * [jobList] خطواتٌ متتابعة — انظر `electron/runner.js`.
   * [meta] وصفُ المحاولةِ كما طلبَها المستخدم. وما له رابطٌ يُسجَّلُ في السجلِّ لحظةَ
   * البدءِ لا عندَ الانتهاء: ما قُتِلَ في منتصفِه كانَ لا يتركُ أثراً إطلاقاً.
   */
  const handleRunCommand = async (jobList, title, savePath, meta = {}) => {
    const list = Array.isArray(jobList) ? jobList : [jobList]
    const kind = meta.kind || 'local'
    // المعرِّف يُولَّد هنا لا في العمليّة الرئيسة: التقدُّمُ يصلُ قبل أن يعود ردُّ النداء
    const jobId = `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    const entryId = meta.url ? startHistory(meta) : null
    requested.current.set(jobId, [jobList, title, savePath, meta])
    const res = await window.electronAPI.runCommand({
      jobs: list, title, jobId, kind, savePath, url: meta.url, meta,
      // لكلِّ تنزيلٍ نافذتُه، والعملُ على ملفّاتِ الجهازِ يُتابَعُ في مكانِه
      mini: !kind.startsWith('local'),
    })
    // مجلَّدُ المرّةِ الواحدةِ لا يصيرُ افتراضيّاً، لكنّ المعرضَ يقرأُ آخرَه
    if (res.success && savePath && (kind === 'video' || kind === 'audio')) {
      const s = readSettings()
      localStorage.setItem('gmd-settings', JSON.stringify({ ...s, lastSaveDirs: { ...s.lastSaveDirs, [kind]: savePath } }))
    }
    if (entryId !== null) {
      finishHistory(entryId, {
        ok: !!res.success,
        error: res.success ? null : String(res.output || '').slice(-4000),
        savePath: res.success ? res.savePath || savePath : null,
        title: res.title,
        cancelled: !!res.cancelled,
      })
    }
    return res
  }

  /** طلبٌ من إضافةِ المتصفّح: يبدأُ فوراً، ولا تُفتَحُ له إلّا نافذتُه المصغَّرة. */
  const addFromBrowser = async r => {
    const dirs = await window.electronAPI.listDirs()
    let folder = null
    if (r.ask) {
      const type = r.kind === 'file' ? await window.electronAPI.typeOfFile(nameFromUrl(r.url)) : r.kind
      folder = await window.electronAPI.selectFolder(dirs[type].path)
      if (!folder) return
    }
    const step = browserStep(r, dirs, folder)
    await handleRunCommand(step, r.title || nameFromUrl(r.url), step.dest || '', {
      kind: r.kind === 'file' ? 'files' : r.kind, url: r.url,
      choice: r.kind === 'audio' ? r.format : r.kind === 'video' ? r.quality : '', container: r.container,
      title: r.title || '',
    })
  }

  const retryJob = ({ jobId, url, kind, request }) => {
    // ما طُلِبَ في تشغيلةٍ سابقةٍ يأتي من main: ذاكرةُ الواجهةِ لا تعبرُ الإغلاق
    const again = requested.current.get(jobId)
      || (request?.jobs?.length && [request.jobs, request.title, request.savePath, request.meta || {}])
    window.electronAPI.jobsClear(jobId)
    if (again) { requested.current.delete(jobId); handleRunCommand(...again) }
    else if (url) { handleRetry({ url, kind }); window.electronAPI.showMain() }
  }
  actions.current = { add: addFromBrowser, retry: retryJob }

  /**
   * إعادة محاولة مدخل من السجلّ: يُملأ الرابط وتُفتح شاشته بنوعه نفسه.
   * كان إغلاق صندوق النتيجة يُضيع الرابط وسبب الفشل معاً.
   */
  const handleRetry = (entry) => {
    setRetryUrl({ url: entry.url, at: Date.now() })
    setCurrentView(entry.kind === 'audio' ? 'audio'
                 : entry.kind === 'convert' ? 'smart'
                 : entry.kind === 'extra' ? 'extra'
                 : entry.kind === 'files' ? 'files' : 'video')
  }

  const handleExit = () => {
    setShowExitConfirm(true)
  }

  const confirmExit = () => {
    setShowExitConfirm(false)
    window.electronAPI.quit()
  }

  const renderView = () => {
    const props = { setCurrentView, handleRunCommand, retryUrl }
    switch (currentView) {
      case 'menu': return <MainMenu setCurrentView={setCurrentView} onExit={handleExit} jobs={jobs} />
      case 'video': return <DownloadVideo {...props}
        section={sections.video} patch={p => patchSection('video', p)}
        jobs={of('video')} />
      case 'audio': return <DownloadAudio {...props}
        section={sections.audio} patch={p => patchSection('audio', p)}
        jobs={of('audio')} />
      case 'smart': return <DownloadConvert {...props}
        jobs={of('convert')} />
      case 'convert': return <ConvertLocal {...props} jobs={of('local-convert')} />
      case 'shrink': return <Shrink {...props} jobs={of('local-shrink')} />
      case 'tasks': return <Tasks setCurrentView={setCurrentView} jobs={jobs} />
      case 'extra': return <ExtraOptions {...props}
        jobs={of('extra')} />
      case 'files': return <Files {...props}
        section={sections.files} patch={p => patchSection('files', p)}
        jobs={of('files')} />
      case 'clip': return <ClipMedia {...props} presetFile={clipFile} jobs={of('local-clip')} />
      case 'gallery': return <Gallery setCurrentView={setCurrentView}
        onPlay={startQueue}
        onClip={path => { setClipFile({ path, at: Date.now() }); setCurrentView('clip') }} />
      case 'player': return <Player setCurrentView={setCurrentView} player={playerApi} />
      case 'info': return <MediaInfo {...props} />
      case 'history': return <History setCurrentView={setCurrentView} onRetry={handleRetry} />
      case 'settings': return <Settings {...props} setYtdlpInstalled={setYtdlpInstalled} setFfmpegInstalled={setFfmpegInstalled} />
      default: return <MainMenu setCurrentView={setCurrentView} onExit={handleExit} jobs={jobs} />
    }
  }

  return (
    <div className="h-screen w-screen bg-dark-950 flex flex-col overflow-hidden select-none">
      <Header 
        title={appVersion ? `${t('app.title')} v${appVersion}` : t('app.title')}
        sidebar={sidebar} onSidebar={() => setSidebar(v => !v)}
        onBack={currentView !== 'menu' ? () => setCurrentView('menu') : null}
      />

      {/* A new release is out */}
      <AnimatePresence>
        {updateInfo && !updateAsk && currentView !== 'settings' && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="bg-emerald-900/25 border-b border-emerald-700/30 px-6 py-3 overflow-hidden"
          >
            <div className="flex items-center gap-3 max-w-4xl mx-auto">
              <ArrowUpCircle className="w-5 h-5 text-emerald-400 flex-shrink-0" />
              <span className="flex-1 text-sm text-emerald-100">
                {t('update.bannerTitle', { version: updateInfo.version })}
              </span>
              <button onClick={() => setUpdateAsk(true)}
                className="btn-primary text-sm py-1.5 px-3 flex-shrink-0">
                {t('update.bannerAction')}
              </button>
              <button onClick={() => setUpdateInfo(null)}
                aria-label={t('update.bannerDismiss')}
                className="text-emerald-300/60 hover:text-emerald-200 flex-shrink-0">
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {updateAsk && updateInfo && <UpdateDialog info={updateInfo} onLater={updateLater} />}
      </AnimatePresence>

      {/* Dependency Warnings */}
      {(!ytdlpInstalled || !ffmpegInstalled) && (
        <motion.div 
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          className="bg-gmd-900/50 border-b border-gmd-700/30 px-6 py-3"
        >
          <div className="flex items-center gap-3 max-w-4xl mx-auto">
            <AlertTriangle className="w-5 h-5 text-gmd-400 flex-shrink-0" />
            <div className="flex-1 text-sm text-gmd-200">
              {!ytdlpInstalled && (
                <span className="block">{t('errors.ytdlpNotInstalled')}</span>
              )}
              {!ffmpegInstalled && (
                <span className="block">{t('errors.ffmpegNotInstalled')}</span>
              )}
            </div>
            {!ytdlpInstalled && (
              <button onClick={handleInstallYtdlp} className="btn-primary text-sm py-2 px-4">
                {t('settings.updateYtdlp')}
              </button>
            )}
          </div>
        </motion.div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-h-0 flex">
      {sidebar && <Sidebar view={currentView} onSelect={setCurrentView} running={live.length} />}
      <main className="flex-1 min-w-0 relative overflow-hidden">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentView}
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.3, ease: 'easeInOut' }}
            className="h-full overflow-y-auto p-6"
          >
            <div className="max-w-4xl mx-auto">
              <PlayerContext.Provider value={heard}>{renderView()}</PlayerContext.Provider>
            </div>
          </motion.div>
        </AnimatePresence>
      </main>
      </div>

      {/* المشغّلُ الصوتيُّ: عنصرٌ واحدٌ لا يُفكَّكُ مع الشاشات */}
      <audio
        ref={audioRef}
        onLoadedMetadata={onLoadedMetadata}
        onTimeUpdate={onTimeUpdate}
        onEnded={onEnded}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        className="hidden"
      />
      {currentTrack && currentView !== 'player' && (
        <PlayerBar player={playerApi} onOpen={() => setCurrentView('player')} />
      )}

      <UndoDismiss raised={!!currentTrack && currentView !== 'player'} />

      {/* Modals */}
      <AnimatePresence>
        {progress && (
          <ProgressModal title={progress.title} text={progress.text} percent={null} output=""
          />
        )}
      </AnimatePresence>

      {/* ما يجري الآن، من أيِّ شاشةٍ كان */}
      <AnimatePresence>
        {live.length > 0 && currentView !== 'tasks' && (
          <motion.button
            initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }}
            onClick={() => setCurrentView('tasks')} title={t('job.showAll')}
            className="w-full border-t border-dark-700 bg-dark-900 hover:bg-dark-800 px-4 py-2 flex items-center gap-3 overflow-hidden text-sm"
          >
            <Loader2 className="w-4 h-4 animate-spin text-gmd-300 flex-shrink-0" />
            <span className="font-medium flex-shrink-0">{t('menu.tasks')} <span dir="ltr">({live.length})</span></span>
            {live.slice(0, 3).map(j => (
              <span key={j.jobId} className="flex items-center gap-2 min-w-0 rounded-lg bg-dark-800 px-3 py-1">
                <span dir="auto" className="truncate max-w-[12rem]">{j.title || t(`phase.${j.phase}`)}</span>
                {j.percent !== null
                  ? <span dir="ltr" className="font-mono text-gmd-100">{percentText(j.percent)}</span>
                  : <span className="text-dark-300 whitespace-nowrap">{t(`phase.${j.phase}`)}</span>}
              </span>
            ))}
          </motion.button>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {result && (
          <ResultModal 
            success={result.success}
            message={result.message}
            output={result.output}
            savePath={result.savePath}
            onClose={() => setResult(null)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showExitConfirm && (
          <motion.div 
            initial={{ opacity: 0 }} 
            animate={{ opacity: 1 }} 
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
          >
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="glass-panel p-8 max-w-md w-full mx-4 text-center"
            >
              <h3 className="text-xl font-bold mb-4">{t('common.confirmExit')}</h3>
              <div className="flex gap-3 justify-center mt-6">
                <button onClick={() => setShowExitConfirm(false)} className="btn-secondary">
                  {t('common.cancel')}
                </button>
                <button onClick={confirmExit} className="btn-primary bg-red-600 hover:bg-red-500">
                  {t('common.yes')}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export default App