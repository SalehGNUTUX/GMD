import React, { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Loader2, CheckCircle, XCircle, Clock, Zap, Play, ExternalLink, FolderOpen, Share2, Pin, RotateCcw,
  PictureInPicture2, X, Copy, Mail, Bluetooth, Smartphone, GripVertical, Check, Ban, Layers, FileText, Info, Link2, Globe,
  Pause, SkipBack, SkipForward, RotateCw, Maximize, Minimize,
} from 'lucide-react'
import { bytes, clock, percentText, stamp } from '../format'
import { categoryOf, extOf } from '../fileKinds'
import { clearPosition, clockOf, mediaUrl, positionOf, savePosition, setWatching, watchingIn } from '../library'
import { errorLine } from '../history'
import { isLive, useDirs } from '../hooks'

export const baseName = p => String(p || '').split('/').pop()
const dirName = p => String(p || '').replace(/\/[^/]*$/, '')

function Action({ icon: Icon, label, onClick, tone = '', title, ...rest }) {
  return (
    <button onClick={onClick} title={title || label} {...rest}
      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-sm transition-colors ${
        tone || 'border-dark-600 bg-dark-800/60 text-dark-100 hover:border-dark-400'}`}>
      <Icon className="w-4 h-4 flex-shrink-0" /><span>{label}</span>
    </button>
  )
}

/** مراحلُ المهمّةِ بالترتيب: ما تمَّ وما يجري، فلا تبدو النسبةُ عائدةً إلى الصفر. */
function Stages({ job }) {
  const { t } = useTranslation()
  if (job.stages.length < 2) return null
  const at = job.stages.indexOf(job.phase)
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      {job.stages.map((s, i) => {
        const done = job.status === 'done' || (at >= 0 && i < at)
        return (
          <span key={s} className={`flex items-center gap-1 px-2 py-0.5 rounded-full border ${
            done ? 'border-emerald-800 text-emerald-400' : i === at ? 'border-gmd-500 text-gmd-100' : 'border-dark-700 text-dark-400'}`}>
            {done && <Check className="w-3 h-3" />}{t(`stage.${s}`)}
          </span>
        )
      })}
    </div>
  )
}

function Share({ file }) {
  const { t } = useTranslation()
  const [targets, setTargets] = useState([])
  const [said, setSaid] = useState('')
  useEffect(() => { window.electronAPI.shareTargets().then(setTargets) }, [])
  const icon = id => (id === 'copy' ? Copy : id === 'email' ? Mail : id === 'bluetooth' ? Bluetooth : Smartphone)
  const send = async id => {
    const ok = await window.electronAPI.shareFile(file, id)
    setSaid(ok ? (id === 'copy' ? t('job.copied') : t('job.shareSent')) : t('job.shareFailed'))
    setTimeout(() => setSaid(''), 4000)
  }
  return (
    <div className="rounded-xl border border-dark-700 bg-dark-950/60 p-3 space-y-2">
      <div className="flex flex-wrap gap-2">
        {targets.map(x => (
          <Action key={x.id} icon={icon(x.id)} label={x.name || t(`job.share_${x.id}`)} onClick={() => send(x.id)} />
        ))}
        <div draggable onDragStart={e => { e.preventDefault(); window.electronAPI.dragFile(file) }} title={t('job.dragTip')}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-dark-500 text-sm text-dark-200 cursor-grab">
          <GripVertical className="w-4 h-4" />{t('job.drag')}
        </div>
      </div>
      {said && <p className="text-xs text-emerald-400">{said}</p>}
    </div>
  )
}

function Key({ icon: Icon, label, text, className = '', ...rest }) {
  return (
    <button title={label} aria-label={label} {...rest}
      className={`h-10 min-w-10 px-2 rounded-lg flex items-center justify-center gap-1 text-dark-100 hover:bg-dark-700 disabled:opacity-30 disabled:hover:bg-transparent ${className}`}>
      <Icon className="w-5 h-5 flex-shrink-0" />{text && <span className="text-xs font-mono">{text}</span>}
    </button>
  )
}

/**
 * معاينةُ ما نزل. وملفّاتُ القائمةِ تتوالى فيها: السابقُ والتالي، وما انتهى يليه ما بعدَه.
 * وملءُ الشاشةِ للإطارِ كلِّه لا للمقطعِ وحدَه، فتبقى الأزرارُ معه.
 */
function Preview({ files }) {
  const { t } = useTranslation()
  const [at, setAt] = useState(() => watchingIn(files))
  const [resumed, setResumed] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [full, setFull] = useState(false)
  const [named, setNamed] = useState(true)
  const media = useRef(null), box = useRef(null), hide = useRef(null)
  /** العنوانُ فوقَ الصورةِ مع كلِّ تعاملٍ ثمّ يغيبُ بعدَ ثلاثِ ثوانٍ. */
  const showName = () => { setNamed(true); clearTimeout(hide.current); hide.current = setTimeout(() => setNamed(false), 3000) }
  useEffect(() => { showName(); return () => clearTimeout(hide.current) }, [at])
  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === box.current)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])
  const i = Math.min(at, files.length - 1)
  const file = files[i]
  const type = categoryOf(extOf(file))
  const src = mediaUrl(file)
  const timed = type !== 'images'
  const go = n => { if (n >= 0 && n < files.length) setAt(n) }
  // إكمالُ المشاهدة: الموضعُ يُكتَبُ كلَّ خمسِ ثوانٍ وعندَ الإيقافِ والإغلاق، وما بلغَ آخرَه يُمحى موضعُه
  const saved = useRef(0)
  const keep = m => { if (m && m.currentTime > 0 && !m.ended) { saved.current = m.currentTime; savePosition(file, m.currentTime) } }
  useEffect(() => {
    setWatching(files, i)
    setResumed(0)
    const m = media.current
    const leave = () => keep(m)
    window.addEventListener('pagehide', leave)
    return () => { window.removeEventListener('pagehide', leave); leave() }
  }, [file])
  useEffect(() => { if (resumed) { const id = setTimeout(() => setResumed(0), 8000); return () => clearTimeout(id) } }, [resumed])
  const onLoadedMetadata = e => { const p = positionOf(file, e.target.duration); if (p) { e.target.currentTime = p; setResumed(p) } }
  const onEnded = () => {
    clearPosition(file)
    if (i + 1 < files.length) go(i + 1)
    else setWatching(files, 0)
  }
  const restart = () => { media.current.currentTime = 0; clearPosition(file); setResumed(0) }
  const skip = s => { const m = media.current; if (m) m.currentTime = Math.min(Math.max(0, m.currentTime + s), m.duration || Infinity) }
  const toggle = () => { const m = media.current; if (m) m.paused ? m.play().catch(() => {}) : m.pause() }
  const fullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen())
  // عنصرُ الوسائطِ يفهمُ الأسهمَ والمسافةَ وحدَه بخطوتِه، فيُسبَقُ إليها في طورِ الالتقاط
  const onKey = e => {
    const act = { ArrowLeft: () => skip(-10), ArrowRight: () => skip(10), n: () => go(i + 1), p: () => go(i - 1), f: type === 'video' && fullscreen }[e.key]
    if (!act || e.ctrlKey || e.altKey || e.metaKey || (!timed && e.key.startsWith('Arrow'))) return
    e.preventDefault(); e.stopPropagation(); act()
  }
  const props = {
    ref: media, src, controls: true, autoPlay: true,
    onPlay: () => { setPlaying(true); showName() }, onPause: e => { setPlaying(false); showName(); keep(e.target) }, onSeeking: showName, onVolumeChange: showName, onEnded, onLoadedMetadata,
    onTimeUpdate: e => { if (Math.abs(e.target.currentTime - saved.current) >= 5) keep(e.target) },
  }
  return (
    <div ref={box} data-preview={i} onKeyDownCapture={e => { showName(); onKey(e) }} onClickCapture={showName} className={full ? 'h-screen flex flex-col bg-black' : 'space-y-2'}>
      {type === 'video' && <div onMouseMove={showName} className={`relative ${full ? 'flex-1 min-h-0' : ''}`}>
        <video key={file} {...props} controlsList="nofullscreen" onDoubleClick={fullscreen} className={full ? 'w-full h-full bg-black' : 'w-full max-h-[60vh] rounded-xl bg-black'} />
        <div data-name={named ? 'on' : 'off'} aria-hidden="true"
          className={`absolute top-0 inset-x-0 px-4 pt-3 pb-8 pointer-events-none rounded-t-xl text-center transition-opacity duration-500 ${named ? 'opacity-100' : 'opacity-0'}`}
          style={{ background: 'linear-gradient(rgba(0,0,0,.75), transparent)', color: '#fff' }}>
          <p dir="auto" className={`line-clamp-2 ${full ? 'text-xl' : 'text-sm'}`}>{baseName(file).replace(/\.[^.]+$/, '')}</p>
        </div>
      </div>}
      {type === 'audio' && <audio key={file} {...props} className="w-full" />}
      {type === 'images' && <img src={src} alt={baseName(file)} className="max-h-[60vh] mx-auto rounded-xl" />}
      {(timed || files.length > 1) && (
        <div dir="ltr" className={`flex items-center justify-center gap-1 ${full ? 'bg-dark-950 py-2' : ''}`}>
          {files.length > 1 && <Key icon={SkipBack} label={t('player.previous')} data-prev disabled={i === 0} onClick={() => go(i - 1)} />}
          {timed && <>
            <Key icon={RotateCcw} label={t('player.back10')} text="10" data-back onClick={() => skip(-10)} />
            <Key icon={playing ? Pause : Play} label={t(playing ? 'player.pause' : 'player.play')} onClick={toggle} className="bg-gmd-600 text-white hover:bg-gmd-500" />
            <Key icon={RotateCw} label={t('player.forward10')} text="10" data-forward onClick={() => skip(10)} />
          </>}
          {files.length > 1 && <Key icon={SkipForward} label={t('player.next')} data-next disabled={i === files.length - 1} onClick={() => go(i + 1)} />}
          {type === 'video' && <Key icon={full ? Minimize : Maximize} label={t(full ? 'player.exitFull' : 'player.full')} onClick={fullscreen} />}
        </div>
      )}
      {resumed > 0 && (
        <p data-resumed className={`text-xs text-dark-200 text-center ${full ? 'bg-dark-950 pb-2' : ''}`}>
          {t('player.resumed')} <span dir="ltr" className="font-mono">{clockOf(resumed)}</span>
          <button onClick={restart} className="ms-2 underline text-gmd-300 hover:text-white">{t('player.restart')}</button>
        </p>
      )}
      {files.length > 1 && !full && (
        <p className="text-xs text-dark-300 text-center truncate" title={baseName(file)}>
          {t('player.itemOf', { i: i + 1, n: files.length })} · <bdi>{baseName(file)}</bdi>
        </p>
      )}
    </div>
  )
}

const host = url => { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' } }
const CODECS = { h264: 'H.264', hevc: 'H.265', av1: 'AV1', vp9: 'VP9', vp8: 'VP8', aac: 'AAC', opus: 'Opus', mp3: 'MP3', flac: 'FLAC', vorbis: 'Vorbis' }
const codec = c => CODECS[c] || String(c || '').toUpperCase()

/** كلُّ ما يُعرَفُ عن المهمّة. وما لا قيمةَ له لا يظهرُ بخانةٍ فارغة. */
function Details({ job, type, folder }) {
  const { t } = useTranslation()
  const a = job.about || {}
  const took = job.endedAt ? (job.endedAt - job.startedAt) / 1000 : 0
  const ext = job.files[0] ? extOf(job.files[0]).toUpperCase() : ''
  const rows = [
    ['source', host(job.url)],
    ['type', type && `${t(`files.cat_${type}`)}${ext ? ` · ${ext}` : ''}`],
    ['size', (a.size || job.total) > 0 && bytes(a.size || job.total)],
    ['length', a.duration > 0 && clock(a.duration)],
    ['resolution', a.width > 0 && `${a.width}×${a.height}${a.fps ? ` · ${Math.round(a.fps)} fps` : ''}`],
    ['codec', [a.vcodec, a.acodec].filter(Boolean).map(codec).join(' + ')],
    ['bitrate', !a.width && a.abitrate > 0 && `${Math.round(a.abitrate / 1000)} kbps`],
    ['started', stamp(job.startedAt)],
    ['finished', job.endedAt > 0 && stamp(job.endedAt)],
    ['took', took >= 1 && clock(took)],
  ].filter(([, v]) => v)
  return (
    <div className="rounded-xl border border-dark-700 bg-dark-950/50 p-3 space-y-3" data-details>
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2 text-xs">
        {rows.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-dark-400">{t(`job.info_${k}`)}</dt>
            <dd className="text-dark-100 truncate" title={v}><bdi>{v}</bdi></dd>
          </div>
        ))}
      </dl>
      {folder && <div className="text-xs"><span className="text-dark-400">{t('job.info_folder')}</span><p dir="ltr" className="text-dark-100 break-all text-start select-text">{folder}</p></div>}
      {job.url && <div className="text-xs"><span className="text-dark-400">{t('job.info_link')}</span><p dir="ltr" className="text-dark-100 break-all text-start line-clamp-2 select-text">{job.url}</p></div>}
      {job.files.length > 1 && (
        <ul className="max-h-48 overflow-y-auto space-y-1 text-xs">
          {job.files.map(f => (
            <li key={f}><button onClick={() => window.electronAPI.galleryOpen(f)} title={t('files.open')} dir="auto"
              className="w-full truncate text-start px-2 py-1 rounded-lg text-dark-200 hover:bg-dark-800 hover:text-white">{baseName(f)}</button></li>
          ))}
        </ul>
      )}
    </div>
  )
}

/**
 * مهمّةٌ واحدةٌ بتقدُّمِها ثمّ بأزرارِ ما بعدَها. وهي نفسُها في شاشةِ المهامِّ وتحتَ نموذجِ
 * كلِّ قسمٍ وفي النافذةِ المصغَّرة ([mini]).
 */
export default function JobCard({ job, mini = false, full = false, onPreview }) {
  const { t } = useTranslation()
  const dirs = useDirs()
  const [panel, setPanel] = useState(null)      // 'share' | 'preview' | 'error'
  const [output, setOutput] = useState('')
  const [copied, setCopied] = useState(false)
  const copyLink = () => { navigator.clipboard.writeText(job.url); setCopied(true); setTimeout(() => setCopied(false), 2000) }
  const live = isLive(job)
  const file = job.files[0] || ''
  const type = file ? categoryOf(extOf(file)) : ''
  const previewable = ['video', 'audio', 'images'].includes(type)
  const shows = job.files.filter(f => ['video', 'audio', 'images'].includes(categoryOf(extOf(f))))
  const watched = job.status === 'done' && previewable && panel !== 'preview' && (watchingIn(shows) > 0 || positionOf(shows[0], 0) > 0)
  const folder = job.savePath || dirName(file)
  const pinnable = job.status === 'done' && file && dirs && dirs[type]?.path !== folder

  useEffect(() => {
    if (job.status === 'failed') window.electronAPI.jobOutput(job.jobId).then(o => setOutput(o || ''))
  }, [job.status])

  const toggle = p => { const next = panel === p ? null : p; setPanel(next); onPreview?.(next === 'preview') }
  const known = live && job.percent !== null && job.percent !== undefined
  const width = job.status === 'done' ? 100 : known ? Math.min(100, job.percent) : 0

  return (
    <div className={mini ? 'space-y-3' : 'glass-panel p-4 space-y-3'} data-job={job.jobId} data-status={job.status}>
      <div className="flex items-start gap-3">
        {job.status === 'done' ? <CheckCircle className="w-5 h-5 text-emerald-400 mt-0.5 flex-shrink-0" />
          : job.status === 'failed' ? <XCircle className="w-5 h-5 text-red-400 mt-0.5 flex-shrink-0" />
          : job.status === 'cancelled' ? <Ban className="w-5 h-5 text-dark-400 mt-0.5 flex-shrink-0" />
          : job.status === 'waiting' ? <Clock className="w-5 h-5 text-amber-400 mt-0.5 flex-shrink-0" />
          : <Loader2 className="w-5 h-5 text-gmd-300 animate-spin mt-0.5 flex-shrink-0" />}
        <div className="min-w-0 flex-1">
          <div dir="auto" className="font-medium break-words line-clamp-2 text-start" title={job.title}>
            {(job.status === 'done' && job.files.length === 1 && baseName(file)) || job.title || baseName(job.url)}
          </div>
          <div className="text-sm text-dark-300">{t(`phase.${job.phase}`)}
            {job.itemCount > 1 && job.item > 0 && live && <> · {t('job.item')} <span dir="ltr">{job.item}/{job.itemCount}</span></>}
            {job.itemCount > 1 && job.ready > 0 && job.status !== 'done' && <> · {t('job.ready')} <span dir="ltr">{job.ready}/{job.itemCount}</span></>}
            {job.jobCount > 1 && live && <> · {t('job.file')} <span dir="ltr">{job.jobIndex}/{job.jobCount}</span></>}
            {job.status === 'done' && job.files.length > 1 && <> · {t('job.files', { n: job.files.length })}</>}
          </div>
        </div>
        {known && <span dir="ltr" className="font-mono text-lg font-semibold text-gmd-100 tabular-nums">{percentText(job.percent)}</span>}
        {!live && !mini && (
          <button onClick={() => window.electronAPI.jobsClear(job.jobId)} title={t('job.dismiss')} aria-label={t('job.dismiss')}
            className="p-1 rounded-lg text-dark-400 hover:text-white hover:bg-dark-700"><X className="w-4 h-4" /></button>
        )}
      </div>

      {live && (
        <>
          <div className="h-2.5 rounded-full bg-dark-800 overflow-hidden" role="progressbar" aria-valuenow={known ? Math.round(job.percent) : undefined}>
            {known
              ? <div className="h-full rounded-full bg-gradient-to-r from-gmd-400 to-gmd-300 transition-[width] duration-300" style={{ width: `${width}%` }} />
              : <div className={`h-full w-1/3 rounded-full bg-gmd-400/70 ${job.status === 'waiting' ? '' : 'animate-pulse'}`} />}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-dark-300">
            {job.done > 0 && <span dir="ltr" className="font-mono">{bytes(job.done)}{job.total > 0 && job.phase === 'downloading' ? ` / ${bytes(job.total)}` : ''}</span>}
            {job.speed > 0 && <span className="flex items-center gap-1" title={t('common.speed')}><Zap className="w-3 h-3" /><span dir="ltr" className="font-mono">{bytes(job.speed)}/s</span></span>}
            {job.rate > 0 && <span className="flex items-center gap-1" title={t('job.rateTip')}><Zap className="w-3 h-3" /><span dir="ltr" className="font-mono">{job.rate.toFixed(1)}×</span></span>}
            {job.eta !== null && job.percent > 0 && <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{t('job.left')} <span dir="ltr" className="font-mono">{clock(job.eta)}</span></span>}
            {job.connections > 1 && job.phase === 'downloading' && <span className="flex items-center gap-1" title={t('job.partsTip')}><Layers className="w-3 h-3" /><span dir="ltr">{job.connections}</span></span>}
          </div>
        </>
      )}
      <Stages job={job} />

      {(full || panel === 'info') && <Details job={job} type={type} folder={folder} />}
      {job.status === 'done' && (
        <div className="text-xs text-dark-300 space-y-1">
          {!full && panel !== 'info' && <p dir="ltr" className="break-all text-start">{folder}</p>}
          {job.saved && job.saved.before > job.saved.after && (
            <p className="text-emerald-400">{t('job.saved')} <span dir="ltr">{bytes(job.saved.before)} → {bytes(job.saved.after)} (−{Math.round((1 - job.saved.after / job.saved.before) * 100)}%)</span></p>
          )}
        </div>
      )}
      {job.note && !live && <p className="text-xs text-amber-300">{t(`note.${job.note}`)}</p>}
      {job.status === 'failed' && (
        <p dir="auto" className="text-xs text-red-300 break-words line-clamp-3">
          {job.error && job.error !== 'failed' ? t([`jobError.${job.error}`, 'jobError.other']) : errorLine(output).slice(0, 400)}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {live && <Action icon={XCircle} label={t('common.cancel')} onClick={() => window.electronAPI.cancelCommand(job.jobId)}
          tone="border-red-800/60 bg-red-950/40 text-red-300 hover:border-red-500" />}
        {job.status !== 'done' && job.folder && <Action icon={FolderOpen} label={t('job.folder')} onClick={() => window.electronAPI.openFolder(job.folder)} />}
        {job.status === 'done' && file && (
          <>
            {previewable && <Action icon={panel === 'preview' ? X : Play} label={panel === 'preview' ? t('common.close') : t(type === 'images' ? 'job.preview' : watched ? 'player.continue' : 'job.play')} onClick={() => toggle('preview')}
              tone="border-gmd-500 bg-gmd-600 text-white hover:bg-gmd-500" />}
            <Action icon={ExternalLink} label={t('job.open')} title={t('files.open')} onClick={() => window.electronAPI.galleryOpen(file)} />
            <Action icon={FolderOpen} label={t('job.folder')} onClick={() => window.electronAPI.galleryReveal(file)} />
            <Action icon={Share2} label={t('job.share')} onClick={() => toggle('share')} />
          </>
        )}
        {job.status === 'done' && !file && folder && <Action icon={FolderOpen} label={t('job.folder')} onClick={() => window.electronAPI.openFolder(folder)} />}
        {pinnable && <Action icon={Pin} label={t('folder.pin', { type: t(`files.cat_${type}`) })} title={t('folder.pinTip')} onClick={() => window.electronAPI.setDir(type, folder)} />}
        {(['failed', 'cancelled'].includes(job.status) || (job.status === 'done' && job.note === 'partial')) && <Action icon={RotateCcw} label={t(job.note === 'interrupted' && !job.kind.startsWith('local') ? 'job.resume' : 'job.retry')} onClick={() => window.electronAPI.retryJob(job.jobId)} />}
        {job.status === 'failed' && <Action icon={FileText} label={t('job.details')} onClick={() => toggle('error')} />}
        {!full && <Action icon={Info} label={t('job.info')} onClick={() => toggle('info')} />}
        {job.url && !mini && <Action icon={copied ? Check : Link2} label={t(copied ? 'job.linkCopied' : 'job.copyLink')} onClick={copyLink} />}
        {/^https?:/i.test(job.url) && job.kind !== 'files' && !mini && <Action icon={Globe} label={t('job.page')} title={t('job.pageTip')} onClick={() => window.electronAPI.openExternal(job.url)} />}
        {!mini && job.kind !== 'local' && <Action icon={PictureInPicture2} label={t('job.window')} title={t('job.windowTip')} onClick={() => window.electronAPI.openMini(job.jobId)} />}
      </div>

      {panel === 'share' && file && <Share file={file} />}
      {panel === 'preview' && file && <Preview files={shows} />}
      {panel === 'error' && <pre dir="ltr" className="max-h-40 overflow-auto rounded-xl bg-dark-950 p-3 text-xs text-red-200 whitespace-pre-wrap break-all select-text">{output.slice(-4000)}</pre>}
    </div>
  )
}

/** مهامُّ قسمٍ بعينِه تحتَ نموذجِه. */
export function JobList({ jobs, full }) {
  return jobs.length ? <div className="space-y-3">{jobs.map(j => <JobCard key={j.jobId} job={j} full={full} />)}</div> : null
}
