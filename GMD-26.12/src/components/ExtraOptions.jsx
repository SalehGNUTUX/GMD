import React, { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { Link, Zap, ListVideo, Tv, Subtitles, Image, Package, Download } from 'lucide-react'
import UrlInput from './UrlInput'
import { JobList } from './JobCard'
import SavePath from './SavePath'
import { useDirs } from '../hooks'
import { nameFromUrl, videoStep } from '../requests'
import { videoFormatArgs } from '../quality'

const ytdlpOptions = [
  { id: 'PLAYLIST',      label: 'extra.playlist',      desc: 'extra.playlistDesc',      icon: ListVideo },
  { id: 'CHANNEL',       label: 'extra.channel',        desc: 'extra.channelDesc',       icon: Tv },
  { id: 'SUBS',          label: 'extra.subtitles',      desc: 'extra.subtitlesDesc',     icon: Subtitles },
  { id: 'THUMBS',        label: 'extra.thumbnails',     desc: 'extra.thumbnailsDesc',    icon: Image },
  { id: 'COMPLETE',      label: 'extra.complete',       desc: 'extra.completeDesc',      icon: Package },
]

function ExtraOptions({ setCurrentView, handleRunCommand, retryUrl, jobs }) {
  const { t } = useTranslation()
  const [url, setUrl] = useState('')
  const [savePath, setSavePath] = useState('')
  const [selectedOption, setSelectedOption] = useState('PLAYLIST')
  const dirs = useDirs()
  // الترجماتُ والصورُ ليست فيديو، فلكلٍّ مجلَّدُ نوعِه
  const type = { SUBS: 'documents', THUMBS: 'images' }[selectedOption] || 'video'

  // رابطٌ أُعيدت محاولتُه من السجلّ
  useEffect(() => {
    if (retryUrl?.url) setUrl(retryUrl.url)
  }, [retryUrl?.at])

  const handleRun = () => {
    const target = url.trim()
    if (!target) { alert(t('errors.noUrl')); return }
    const dest = savePath || dirs[type].path
    const side = (...args) => ({ bin: 'yt-dlp', args: [...args, '--skip-download', '-o', `${dest}/%(title).180B`, '--', target] })
    let step, folder = dest
    switch (selectedOption) {
      case 'PLAYLIST':
      case 'CHANNEL':
        step = videoStep({ url: target, dest, quality: '1080p', container: 'mp4', whole: true,
          out: selectedOption === 'CHANNEL' ? '%(uploader,channel|channel).120B/%(title).160B.%(ext)s' : '%(playlist_title,playlist_id|playlist).120B/%(title).160B.%(ext)s' })
        break
      case 'SUBS': step = side('--write-sub', '--write-auto-sub'); break
      case 'THUMBS': step = side('--write-thumbnail'); break
      case 'COMPLETE': {
        const stamp = new Date().toISOString().slice(0, 19).replace(/[^0-9]/g, '')
        folder = `${dest}/complete_${stamp}`
        step = { bin: 'yt-dlp', args: [...videoFormatArgs('1080p', 'mp4'),
          '--write-thumbnail', '--write-sub', '--write-auto-sub', '--all-subs', '--write-description', '--write-info-json',
          '-o', `${folder}/%(title).180B.%(ext)s`, '--', target] }
        break
      }
    }
    const label = t(ytdlpOptions.find(o => o.id === selectedOption).label)
    handleRunCommand(step, `${label} — ${nameFromUrl(target)}`, folder, { kind: 'extra', url: target, choice: selectedOption })
    setUrl(''); setSavePath('')
  }

  const displayOptions = [
    ...ytdlpOptions.slice(0, 5),
  ]

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="flex items-center gap-3 mb-8">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-yellow-600 to-orange-500 flex items-center justify-center">
          <Zap className="w-5 h-5 text-white" />
        </div>
        <h2 className="text-2xl font-bold">{t('extra.title')}</h2>
      </div>

      {/* URL */}
      <div className="glass-panel p-6 space-y-4">
        <label className="block text-sm font-medium text-dark-300">{t('common.url')}</label>
        <UrlInput value={url} onChange={setUrl} placeholder={t('common.enterUrl')} icon={Link} />
      </div>

      {/* Options */}
      <div className="glass-panel p-6 space-y-3">
        <label className="block text-sm font-medium text-dark-300 mb-2">{t('extra.title')}</label>

        {/* yt-dlp options */}
        <div className="space-y-2">
          {displayOptions.slice(0, 5).map((opt) => {
            const Icon = opt.icon
            return (
              <button key={opt.id} onClick={() => setSelectedOption(opt.id)}
                className={`w-full flex items-center gap-4 p-4 rounded-xl border transition-all text-start ${
                  selectedOption === opt.id ? 'border-gmd-500 bg-gmd-900/30' : 'border-dark-600 bg-dark-800/50 hover:border-dark-500'
                }`}>
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${
                  selectedOption === opt.id ? 'bg-gmd-600' : 'bg-dark-700'
                }`}>
                  <Icon className="w-5 h-5 text-white" />
                </div>
                <div className="text-start">
                  <div className="font-medium">{t(opt.label)}</div>
                  <div className="text-sm text-dark-400">{t(opt.desc)}</div>
                </div>
              </button>
            )
          })}
        </div>

        {/* التنزيلُ المباشرُ انتقلَ إلى قسمِ الملفّات: له سجلُّه وفرزُه هناك */}
        <button onClick={() => setCurrentView('files')}
          className="w-full flex items-center gap-4 p-4 rounded-xl border border-dashed border-dark-600 bg-dark-800/30 hover:border-dark-500 transition-all text-start">
          <div className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 bg-dark-700">
            <Download className="w-5 h-5 text-white" />
          </div>
          <div className="text-start flex-1">
            <div className="font-medium">{t('extra.directDownload')}</div>
            <div className="text-sm text-dark-400">{t('extra.directMoved')}</div>
          </div>
        </button>
      </div>

      <SavePath type={type} value={savePath} onChange={setSavePath} />

      <div className="flex gap-3 pt-4">
        <button onClick={() => setCurrentView('menu')} className="btn-secondary flex-1">{t('common.back')}</button>
        <button onClick={handleRun} disabled={!dirs} className="btn-primary flex-1 disabled:opacity-50">
          {t('common.run')}
        </button>
      </div>

      <JobList jobs={jobs} />
    </motion.div>
  )
}

export default ExtraOptions
