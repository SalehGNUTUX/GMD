import React, { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { Link, Folder, Zap, ListVideo, Tv, Subtitles, Image, Package, Download } from 'lucide-react'
import UrlInput from './UrlInput'
import JobProgress from './JobProgress'
import { readSettings } from '../settings'

const ytdlpOptions = [
  { id: 'PLAYLIST',      label: 'extra.playlist',      desc: 'extra.playlistDesc',      icon: ListVideo },
  { id: 'CHANNEL',       label: 'extra.channel',        desc: 'extra.channelDesc',       icon: Tv },
  { id: 'SUBS',          label: 'extra.subtitles',      desc: 'extra.subtitlesDesc',     icon: Subtitles },
  { id: 'THUMBS',        label: 'extra.thumbnails',     desc: 'extra.thumbnailsDesc',    icon: Image },
  { id: 'COMPLETE',      label: 'extra.complete',       desc: 'extra.completeDesc',      icon: Package },
]

function ExtraOptions({ setCurrentView, handleRunCommand, retryUrl, job, onCancel }) {
  const { t } = useTranslation()
  const [url, setUrl] = useState('')
  const [savePath, setSavePath] = useState('')
  const [selectedOption, setSelectedOption] = useState('PLAYLIST')
  const running = !!job

  // رابطٌ أُعيدت محاولتُه من السجلّ
  useEffect(() => {
    if (retryUrl?.url) setUrl(retryUrl.url)
  }, [retryUrl?.at])

  useEffect(() => {
    const s = readSettings()
    if (s.defaultPaths?.enabled && s.defaultPaths?.downloads) {
      setSavePath(s.defaultPaths.downloads)
    } else if (s.lastSaveDirs?.extra) {
      setSavePath(s.lastSaveDirs.extra)
    }
  }, [])

  const chooseFolder = async () => {
    const folder = await window.electronAPI.selectFolder()
    if (folder) setSavePath(folder)
  }

  const handleRun = async () => {
    if (!url.trim()) { alert(t('errors.noUrl')); return }
    if (!savePath) { alert(t('errors.noFolder')); return }

    const homeDir = await window.electronAPI.getHomeDir()
    const ytdlp = `${homeDir}/.local/bin/yt-dlp`
    let cmd, title, text, finalSavePath = savePath

    switch (selectedOption) {
      case 'PLAYLIST':
        title = t('extra.playlist')
        text = t('common.processing')
        cmd = { bin: ytdlp, args: ['-o', `${savePath}/%(playlist_title)s/%(title)s.%(ext)s`, '--', url.trim()] }
        break
      case 'CHANNEL':
        title = t('extra.channel')
        text = t('common.processing')
        cmd = { bin: ytdlp, args: ['-o', `${savePath}/%(uploader)s/%(title)s.%(ext)s`, '--', url.trim()] }
        break
      case 'SUBS':
        title = t('extra.subtitles')
        text = t('common.processing')
        cmd = { bin: ytdlp, args: ['--write-auto-sub', '--skip-download',
                                   '-o', `${savePath}/%(title)s`, '--', url.trim()] }
        break
      case 'THUMBS':
        title = t('extra.thumbnails')
        text = t('common.processing')
        cmd = { bin: ytdlp, args: ['--write-thumbnail', '--skip-download',
                                   '-o', `${savePath}/%(title)s`, '--', url.trim()] }
        break
      case 'COMPLETE': {
        title = t('extra.complete')
        text = t('common.processing')
        const stamp = new Date().toISOString().slice(0,19).replace(/[^0-9]/g,'')
        const completeDir = `${savePath}/complete_${stamp}`
        cmd = { bin: ytdlp, args: [
          '-f', 'bestvideo+bestaudio/best',
          '--write-thumbnail', '--write-sub', '--write-auto-sub', '--all-subs',
          '--write-description', '--write-info-json',
          '-o', `${completeDir}/%(title)s.%(ext)s`, '--', url.trim()
        ] }
        finalSavePath = completeDir
        break
      }
    }

    // Remember last dir
    const s = readSettings()
    localStorage.setItem('gmd-settings', JSON.stringify({
      ...s, lastSaveDirs: { ...(s.lastSaveDirs || {}), extra: savePath }
    }))

    // بوصفٍ يدخلُ السجلَّ ويُتابَعُ في الشاشةِ والشريطِ السفليّ، لا صندوقاً يحجبُ البرنامج
    await handleRunCommand(cmd, title, text, finalSavePath,
      { kind: 'extra', url: url.trim(), choice: selectedOption })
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

      {/* Save path */}
      <div className="glass-panel p-6 space-y-4">
        <label className="block text-sm font-medium text-dark-300">{t('common.savePath')}</label>
        <div className="flex gap-3">
          <div className="relative flex-1">
            <Folder className="absolute start-4 top-1/2 -translate-y-1/2 w-5 h-5 text-dark-500 pointer-events-none z-10" />
            <input type="text" value={savePath} readOnly
              placeholder={t('common.chooseFolder')} className="input-field ps-12" />
          </div>
          <button onClick={chooseFolder} className="btn-secondary whitespace-nowrap">{t('common.chooseFolder')}</button>
        </div>
      </div>

      {running && <JobProgress job={job} onCancel={onCancel} />}

      <div className="flex gap-3 pt-4">
        <button onClick={() => setCurrentView('menu')} className="btn-secondary flex-1">{t('common.back')}</button>
        <button onClick={handleRun} disabled={running} className="btn-primary flex-1 disabled:opacity-50">
          {t('common.run')}
        </button>
      </div>
    </motion.div>
  )
}

export default ExtraOptions
