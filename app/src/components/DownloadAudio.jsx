import React, { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { Link, Music, FileAudio, Loader2 } from 'lucide-react'
import UrlInput from './UrlInput'
import PlaylistCard from './PlaylistCard'
import InfoCard from './InfoCard'
import { JobList } from './JobCard'
import SavePath from './SavePath'
import ShrinkPicker, { shrinkOf, shrinkValid } from './ShrinkPicker'
import ConfirmDialog from './ConfirmDialog'
import { clipValid, parseClock } from '../clip'
import { previousSuccess } from '../history'
import ClipRange from './ClipRange'
import { useAutoInfo } from '../autoInfo'
import { useDirs } from '../hooks'
import { audioStep, nameFromUrl } from '../requests'

const formats = [
  { id: 'mp3',  label: 'audio.mp3' },
  { id: 'm4a',  label: 'audio.m4a' },
  { id: 'ogg',  label: 'audio.ogg' },
  { id: 'opus', label: 'audio.opus' },
  { id: 'flac', label: 'audio.flac' },
  { id: 'wav',  label: 'audio.wav' },
]

/**
 * تنزيلُ صوت.
 *
 * حالتُه مرفوعةٌ إلى `App` كحالِ قسمِ الفيديو، فلا تضيعُ بالتنقُّلِ بينَ الشاشات،
 * والقسمانِ مستقلّانِ يعملانِ معاً على رابطَين مختلفَين.
 */
function DownloadAudio({ setCurrentView, handleRunCommand, retryUrl, section, patch, jobs }) {
  const { t } = useTranslation()
  const [checking, setChecking] = useState(false)
  /** رابطٌ سبقَ تنزيلُه بنجاح؛ يُسأَلُ صاحبُه قبلَ أن يُنزَّلَ ثانيةً. */
  const [askAgain, setAskAgain] = useState(null)
  const dirs = useDirs()

  const { url, savePath, shrink, format, playlist, selected, clipOn, clipFrom, clipTo,
          info, infoLoading, infoError } = section

  // الرابطُ يُسأَلُ عنه من تلقائِه بعدَ لصقِه، فيرى المستخدمُ ما سيُنزّلُه — أو
  // عناصرَ قائمتِه — قبلَ أن ينقرَ شيئاً.
  useAutoInfo(url, patch)

  useEffect(() => {
    if (retryUrl?.url) patch({ url: retryUrl.url, playlist: null, selected: null })
  }, [retryUrl?.at])

  /** تبدأُ المهمّةُ ويفرغُ النموذجُ لرابطٍ آخر: لا يُنتظَرُ تنزيلٌ لبدءِ غيرِه. */
  const runDownload = (items) => {
    const dest = savePath || dirs.audio.path
    const common = {
      url: url.trim(), dest, items, shrink: shrinkOf(shrink),
      clip: !items?.length && clipOn ? { from: parseClock(clipFrom) ?? 0, to: parseClock(clipTo) } : null,
    }
    handleRunCommand(audioStep({ ...common, format }), (items?.length ? playlist?.title : info?.title) || nameFromUrl(url), dest, {
      url: url.trim(),
      kind: 'audio',
      choice: format,
      title: items?.length ? (playlist?.title || '') : (info?.title || ''),
      playlist: items?.length ? { count: items.length, title: playlist?.title || '' } : null,
    })
    patch({ url: '', savePath: '', playlist: null, selected: null, clipOn: false, clipFrom: '', clipTo: '', info: null, infoError: null })
  }

  /** ما يجري فعلاً بعدَ السؤالِ عن التكرار — أو مباشرةً إن لم يسبق تنزيلُه. */
  const proceed = async () => {
    if (playlist) { runDownload(selected); return }

    setChecking(true)
    const info = await window.electronAPI.checkPlaylist(url)
    setChecking(false)

    if (info?.isPlaylist && info.count > 1) {
      patch({ playlist: info, selected: info.entries.map(e => e.index) })
      return
    }
    runDownload()
  }

  const handleRun = async () => {
    if (!url.trim()) { alert(t('errors.noUrl')); return }

    // سبقَ لهذا الرابطِ تنزيلٌ ناجح: يُسأَلُ صاحبُه قبلَ أن يُنزَّلَ ثانيةً، فقد
    // يكونُ نسيَ أو أعادَ لصقَ رابطٍ قديمٍ من الحافظة. والمقارنةُ على رابطٍ
    // مُطبَّعٍ فلا تُخدَعُ بوسمِ تتبُّعٍ أو صيغةٍ مختصرة.
    const earlier = previousSuccess(url)
    if (earlier) { setAskAgain(earlier); return }

    await proceed()
  }

  const toggle = index => patch({
    selected: selected?.includes(index)
      ? selected.filter(i => i !== index)
      : [...(selected || []), index],
  })

  const toggleAll = () => patch({
    selected: selected?.length === playlist?.entries.length
      ? [] : playlist?.entries.map(e => e.index),
  })

  const ready = url.trim() && dirs && shrinkValid(shrink) && clipValid(clipOn, clipFrom, clipTo) &&
    (!playlist || (selected?.length ?? 0) > 0)

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="flex items-center gap-3 mb-8">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-600 to-amber-500 flex items-center justify-center">
          <Music className="w-5 h-5 text-white" />
        </div>
        <h2 className="text-2xl font-bold">{t('audio.title')}</h2>
      </div>

      <div className="glass-panel p-6 space-y-4">
        <label className="block text-sm font-medium text-dark-300">{t('common.url')}</label>
        <UrlInput value={url} onChange={v => patch({ url: v, playlist: null, selected: null })}
          placeholder={t('common.enterUrl')} icon={Link} />
      </div>

      {/* بطاقةُ المقطع: تُخفى مع قائمةِ التشغيلِ فلتلك بطاقتُها بعناصرِها */}
      {!playlist && (
        <InfoCard info={info} loading={infoLoading} error={infoError} />
      )}

      <ConfirmDialog
        open={!!askAgain}
        title={t('already.title')}
        message={t('already.message')}
        confirmLabel={t('already.again')}
        onConfirm={() => { setAskAgain(null); proceed() }}
        onCancel={() => setAskAgain(null)}
      />

      <PlaylistCard
        info={playlist} selected={selected} onToggle={toggle} onToggleAll={toggleAll}
        current={0} running={false}
      />

      {!playlist && (
        <ClipRange
          enabled={clipOn} setEnabled={v => patch({ clipOn: v })}
          from={clipFrom} setFrom={v => patch({ clipFrom: v })}
          to={clipTo} setTo={v => patch({ clipTo: v })}
          duration={parseClock(info?.duration) ?? null}
        />
      )}

      <div className="glass-panel p-6 space-y-4">
        <label className="block text-sm font-medium text-dark-300">{t('audio.format')}</label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {formats.map(f => (
            <button key={f.id} onClick={() => patch({ format: f.id })}
              className={`flex items-center gap-3 p-4 rounded-xl border transition-all disabled:opacity-50 ${
                format === f.id ? 'border-gmd-500 bg-gmd-900/30' : 'border-dark-600 bg-dark-800/50 hover:border-dark-500'
              }`}>
              <FileAudio className={`w-5 h-5 ${format === f.id ? 'text-gmd-400' : 'text-dark-500'}`} />
              <span className="font-medium">{t(f.label)}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="glass-panel p-6 space-y-4">
        <label className="block text-sm font-medium text-dark-300" title={t('shrink.tip')}>{t('shrink.title')}</label>
        <ShrinkPicker optional audio value={shrink} onChange={v => patch({ shrink: v })} />
      </div>

      <SavePath type="audio" value={savePath} onChange={v => patch({ savePath: v })} />

      <div className="flex gap-3 pt-4">
        <button onClick={() => setCurrentView('menu')} className="btn-secondary flex-1">{t('common.back')}</button>
        <button onClick={handleRun} disabled={checking || !ready}
          className="btn-primary flex-1 flex items-center justify-center gap-2 disabled:opacity-40">
          {checking
            ? <><Loader2 className="w-4 h-4 animate-spin" />{t('errors.playlistChecking')}</>
            : playlist ? t('playlist.downloadN', { n: selected?.length ?? 0 })
            : t('common.run')}
        </button>
      </div>

      <JobList jobs={jobs} />
    </motion.div>
  )
}

export default DownloadAudio
