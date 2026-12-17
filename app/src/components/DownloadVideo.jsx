import React, { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { Link, Film, Loader2 } from 'lucide-react'
import UrlInput from './UrlInput'
import PlaylistCard from './PlaylistCard'
import InfoCard from './InfoCard'
import { JobList } from './JobCard'
import SavePath from './SavePath'
import ShrinkPicker, { shrinkOf, shrinkValid } from './ShrinkPicker'
import ConfirmDialog from './ConfirmDialog'
import { qualities, containers } from '../quality'
import { clipValid, parseClock } from '../clip'
import { previousSuccess } from '../history'
import ClipRange from './ClipRange'
import { useAutoInfo } from '../autoInfo'
import { useDirs } from '../hooks'
import { videoStep, nameFromUrl } from '../requests'

/**
 * تنزيلُ فيديو.
 *
 * حالةُ الشاشةِ ليست فيها بل في [section] المرفوعِ إلى `App`: المكوّنُ يُفكَّكُ عندَ
 * الخروجِ من الشاشة، فكانَ الرابطُ والجودةُ والقائمةُ تضيعُ بمجرَّدِ النظرِ في شاشةٍ
 * أخرى ثمّ العودة. ولكلِّ قسمٍ حالتُه، فرابطُ الصوتِ لا يظهرُ هنا وتنزيلٌ هنا لا
 * يمنعُ تنزيلاً هناك.
 */
function DownloadVideo({ setCurrentView, handleRunCommand, retryUrl, section, patch, jobs }) {
  const { t } = useTranslation()
  const [checking, setChecking] = useState(false)
  /** رابطٌ سبقَ تنزيلُه بنجاح؛ يُسأَلُ صاحبُه قبلَ أن يُنزَّلَ ثانيةً. */
  const [askAgain, setAskAgain] = useState(null)
  const dirs = useDirs()

  const { url, savePath, shrink, quality, container, playlist, selected, clipOn, clipFrom, clipTo,
          info, infoLoading, infoError } = section

  // الرابطُ يُسأَلُ عنه من تلقائِه بعدَ لصقِه، فيرى المستخدمُ ما سيُنزّلُه — أو
  // عناصرَ قائمتِه — قبلَ أن ينقرَ شيئاً.
  useAutoInfo(url, patch)

  // رابطٌ أُعيدت محاولته من السجلّ؛ الطابع الزمنيّ يجعل تكرار الرابط نفسه حدثاً جديداً
  useEffect(() => {
    if (retryUrl?.url) patch({ url: retryUrl.url, playlist: null, selected: null })
  }, [retryUrl?.at])

  /** تبدأُ المهمّةُ ويفرغُ النموذجُ لرابطٍ آخر: لا يُنتظَرُ تنزيلٌ لبدءِ غيرِه. */
  const runDownload = (items) => {
    const dest = savePath || dirs.video.path
    const common = {
      url: url.trim(), dest, items, shrink: shrinkOf(shrink),
      clip: !items?.length && clipOn ? { from: parseClock(clipFrom) ?? 0, to: parseClock(clipTo) } : null,
    }
    handleRunCommand(videoStep({ ...common, quality, container }), (items?.length ? playlist?.title : info?.title) || nameFromUrl(url), dest, {
      url: url.trim(),
      kind: 'video',
      choice: quality,
      container,
      title: items?.length ? (playlist?.title || '') : (info?.title || ''),
      playlist: items?.length ? { count: items.length, title: playlist?.title || '' } : null,
    })
    patch({ url: '', savePath: '', playlist: null, selected: null, clipOn: false, clipFrom: '', clipTo: '', info: null, infoError: null })
  }

  /**
   * أوّلُ نقرةٍ تكشفُ القائمةَ إن كانت قائمةً، والثانيةُ تُنزّلُ المختار.
   * ولو نُزّلت من أوّلِ نقرةٍ لما رأى المستخدمُ ما يُنزَّلُ ولا اختارَ منه.
   */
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
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-red-600 to-red-500 flex items-center justify-center">
          <Film className="w-5 h-5 text-white" />
        </div>
        <h2 className="text-2xl font-bold">{t('video.title')}</h2>
      </div>

      <div className="glass-panel p-6 space-y-4">
        <label className="block text-sm font-medium text-dark-300 mb-2">{t('common.url')}</label>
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
        <label className="block text-sm font-medium text-dark-300 mb-2">{t('video.quality')}</label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {qualities.map(q => (
            <button key={q.id} onClick={() => patch({ quality: q.id })}
              className={`flex items-center gap-3 p-4 rounded-xl border transition-all disabled:opacity-50 ${
                quality === q.id ? 'border-gmd-500 bg-gmd-900/30' : 'border-dark-600 bg-dark-800/50 hover:border-dark-500'
              }`}>
              <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${quality === q.id ? 'border-gmd-500' : 'border-dark-500'}`}>
                {quality === q.id && <div className="w-2.5 h-2.5 rounded-full bg-gmd-500" />}
              </div>
              <span className="font-medium">{t(q.label)}</span>
            </button>
          ))}
        </div>

        {/* الحاوية: كانت مفروضةً بلا خيار، وWEBM أخفُّ وMKV تقبل كلَّ ترميز */}
        <label className="block text-sm font-medium text-dark-300 pt-2">{t('video.container')}</label>
        <div className="flex flex-wrap gap-2">
          {containers.map(c => (
            <button key={c.id} onClick={() => patch({ container: c.id })} title={t(c.label + 'Tip')}
              className={`px-4 py-2 rounded-xl border text-sm transition-all disabled:opacity-50 ${
                container === c.id ? 'border-gmd-500 bg-gmd-900/30 text-gmd-200'
                                   : 'border-dark-600 bg-dark-800/50 hover:border-dark-500'
              }`}>
              {t(c.label)}
            </button>
          ))}
        </div>
        <p className="text-xs text-dark-400">{t((containers.find(c => c.id === container) || containers[0]).label + 'Tip')}</p>
      </div>

      <div className="glass-panel p-6 space-y-4">
        <label className="block text-sm font-medium text-dark-300" title={t('shrink.tip')}>{t('shrink.title')}</label>
        <ShrinkPicker optional value={shrink} onChange={v => patch({ shrink: v })} />
      </div>

      <SavePath type="video" value={savePath} onChange={v => patch({ savePath: v })} />

      <div className="flex gap-3 pt-4">
        <button onClick={() => setCurrentView('menu')} className="btn-secondary flex-1">{t('common.back')}</button>
        <button onClick={handleRun} disabled={checking || !ready}
          className="btn-primary flex-1 flex items-center justify-center gap-2 disabled:opacity-40">
          {checking ? (
            <><Loader2 className="w-4 h-4 animate-spin" />{t('errors.playlistChecking')}</>
          ) : playlist ? t('playlist.downloadN', { n: selected?.length ?? 0 })
            : t('common.run')}
        </button>
      </div>

      <JobList jobs={jobs} />
    </motion.div>
  )
}

export default DownloadVideo
