import React, { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Play, Pause, SkipBack, SkipForward, RotateCcw, RotateCw, Maximize, Minimize, Expand } from 'lucide-react'
import { categoryOf, extOf } from '../fileKinds'
import { stage } from '../stage'
import { baseName, clearPosition, clockOf, mediaUrl, positionOf, savePosition, setWatching, watchingIn } from '../library'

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
 * وملءُ الشاشةِ وضعان: الإطارُ كلُّه فتبقى أزرارُنا معه، أو المقطعُ وحدَه بأدواتِ Chromium.
 * والنقرتانِ وحرفُ F لآخرِ ما اختارَه المستخدمُ منهما.
 * و[paused] لمن عادَ إلى قسمٍ تركَ فيه فيديو: يجدُه واقفاً حيثُ توقّف، لا يعملُ من تلقائِه.
 */
export default function MediaPreview({ files, pick = null, onAt, paused = false }) {
  const { t } = useTranslation()
  const [at, setAt] = useState(() => (pick?.file ? Math.max(0, files.indexOf(pick.file)) : watchingIn(files)))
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
  useEffect(() => { if (pick && files.includes(pick.file)) setAt(files.indexOf(pick.file)) }, [pick])
  useEffect(() => { onAt?.(file) }, [file])
  useEffect(() => { if (pick) box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [pick])
  const quiet = useRef(paused ? file : null)
  useEffect(() => { if (file !== quiet.current) quiet.current = null }, [file])
  const go = n => { if (n >= 0 && n < files.length) setAt(n) }
  // إكمالُ المشاهدة: الموضعُ يُكتَبُ كلَّ خمسِ ثوانٍ وعندَ الإيقافِ والإغلاق، وما بلغَ آخرَه يُمحى موضعُه
  const saved = useRef(0)
  const keep = m => { if (m && m.currentTime > 0 && !m.ended) { saved.current = m.currentTime; savePosition(file, m.currentTime); stage.times.set(file, m.currentTime) } }
  useEffect(() => {
    setWatching(files, i)
    setResumed(0)
    const m = media.current
    const leave = () => keep(m)
    window.addEventListener('pagehide', leave)
    return () => { window.removeEventListener('pagehide', leave); leave() }
  }, [file])
  useEffect(() => { if (resumed) { const id = setTimeout(() => setResumed(0), 8000); return () => clearTimeout(id) } }, [resumed])
  const onLoadedMetadata = e => { const p = (quiet.current === file && stage.times.get(file)) || positionOf(file, e.target.duration); if (p) { e.target.currentTime = p; setResumed(p) } }
  const onEnded = () => {
    clearPosition(file)
    if (i + 1 < files.length) go(i + 1)
    else setWatching(files, 0)
  }
  const restart = () => { media.current.currentTime = 0; clearPosition(file); setResumed(0) }
  const skip = s => { const m = media.current; if (m) m.currentTime = Math.min(Math.max(0, m.currentTime + s), m.duration || Infinity) }
  const toggle = () => { const m = media.current; if (m) m.paused ? m.play().catch(() => {}) : m.pause() }
  /** [mode] إمّا `keys` للإطارِ بأزرارِه أو `clip` للمقطعِ وحدَه. */
  const fill = mode => { localStorage.setItem('gmd-full', mode); (mode === 'clip' ? media : box).current?.requestFullscreen() }
  const fullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : fill(localStorage.getItem('gmd-full') === 'clip' ? 'clip' : 'keys'))
  // عنصرُ الوسائطِ يفهمُ الأسهمَ والمسافةَ وحدَه بخطوتِه، فيُسبَقُ إليها في طورِ الالتقاط
  const onKey = e => {
    const act = { ArrowLeft: () => skip(-10), ArrowRight: () => skip(10), n: () => go(i + 1), p: () => go(i - 1), f: type === 'video' && fullscreen }[e.key]
    if (!act || e.ctrlKey || e.altKey || e.metaKey || (!timed && e.key.startsWith('Arrow'))) return
    e.preventDefault(); e.stopPropagation(); act()
  }
  const props = {
    ref: media, src, controls: true, autoPlay: quiet.current !== file,
    onPlay: () => { setPlaying(true); showName() }, onPause: e => { setPlaying(false); showName(); keep(e.target) }, onSeeking: showName, onVolumeChange: showName, onEnded, onLoadedMetadata,
    onTimeUpdate: e => { if (Math.abs(e.target.currentTime - saved.current) >= 5) keep(e.target) },
  }
  return (
    <div ref={box} data-preview={i} onKeyDownCapture={e => { showName(); onKey(e) }} onClickCapture={showName} className={full ? 'h-screen flex flex-col bg-black' : 'space-y-2'}>
      {type === 'video' && <div onMouseMove={showName} className={`relative ${full ? 'flex-1 min-h-0' : ''}`}>
        <video key={file} {...props} onDoubleClick={e => { e.preventDefault(); fullscreen() }} className={full ? 'w-full h-full bg-black' : 'w-full max-h-[60vh] rounded-xl bg-black'} />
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
          {type === 'video' && <>
            <Key icon={full ? Minimize : Maximize} label={t(full ? 'player.exitFull' : 'player.fullKeys')} data-full="keys" onClick={() => (full ? document.exitFullscreen() : fill('keys'))} />
            <Key icon={Expand} label={t('player.fullClip')} data-full="clip" onClick={() => fill('clip')} />
          </>}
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
