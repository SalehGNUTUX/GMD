import React, { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { Link, Brain, FileAudio, Film } from 'lucide-react'
import UrlInput from './UrlInput'
import { JobList } from './JobCard'
import SavePath from './SavePath'
import { qualities } from '../quality'
import { useDirs } from '../hooks'
import { audioStep, nameFromUrl, videoStep } from '../requests'

const formats = [
  { id: 'mp3', label: 'MP3', type: 'audio', ext: 'mp3' },
  { id: 'm4a', label: 'M4A', type: 'audio', ext: 'm4a' },
  { id: 'ogg', label: 'OGG', type: 'audio', ext: 'ogg' },
  { id: 'wav', label: 'WAV', type: 'audio', ext: 'wav' },
  { id: 'flac', label: 'FLAC', type: 'audio', ext: 'flac' },
  { id: 'mp4', label: 'MP4', type: 'video', ext: 'mp4' },
  { id: 'webm', label: 'WEBM', type: 'video', ext: 'webm' },
]

/**
 * تنزيلٌ يُحوَّلُ إلى صيغةٍ يختارُها المستخدم.
 *
 * كانَ يجري بلا وصفٍ (`meta`) فيُعامَلُ عمليّةً محلّيّة: صندوقُ تقدُّمٍ يحجبُ
 * البرنامجَ كلَّه طوالَ التنزيل، ولا يُكتَبُ في السجلِّ فلا تُعادُ محاولتُه. وهو
 * الآنَ كقسمَي الفيديو والصوت: تقدُّمٌ في الشاشةِ وشريطٌ سفليٌّ وسجلّ.
 */
function DownloadConvert({ setCurrentView, handleRunCommand, retryUrl, jobs }) {
  const { t } = useTranslation()
  const [url, setUrl] = useState('')
  const [savePath, setSavePath] = useState('')
  const [selectedFormat, setSelectedFormat] = useState('mp3')
  const [selectedQuality, setSelectedQuality] = useState('1080p')
  const [showQuality, setShowQuality] = useState(false)
  const dirs = useDirs()
  const type = formats.find(f => f.id === selectedFormat).type

  // رابطٌ أُعيدت محاولتُه من السجلّ
  useEffect(() => {
    if (retryUrl?.url) setUrl(retryUrl.url)
  }, [retryUrl?.at])

  const handleFormatChange = (fmtId) => {
    setSelectedFormat(fmtId)
    const fmt = formats.find(f => f.id === fmtId)
    setShowQuality(fmt.type === 'video')
  }

  const handleDownload = () => {
    const target = url.trim()
    if (!target) { alert(t('errors.noUrl')); return }
    const dest = savePath || dirs[type].path
    const step = type === 'video'
      ? videoStep({ url: target, dest, quality: selectedQuality, container: selectedFormat })
      : audioStep({ url: target, dest, format: selectedFormat })
    handleRunCommand(step, nameFromUrl(target), dest, { kind: 'convert', url: target, choice: selectedFormat })
    setUrl(''); setSavePath('')
  }

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="flex items-center gap-3 mb-8">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-purple-600 to-pink-500 flex items-center justify-center">
          <Brain className="w-5 h-5 text-white" />
        </div>
        <h2 className="text-2xl font-bold">{t('menu.downloadConvert')}</h2>
      </div>

      <div className="glass-panel p-6 space-y-4">
        <label className="block text-sm font-medium text-dark-300">{t('common.url')}</label>
        <UrlInput value={url} onChange={setUrl} placeholder={t('common.enterUrl')} icon={Link} />
      </div>

      <div className="glass-panel p-6 space-y-4">
        <label className="block text-sm font-medium text-dark-300">{t('convert.outputFormat')}</label>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {formats.map((f) => (
            <button key={f.id} onClick={() => handleFormatChange(f.id)}
              className={`flex flex-col items-center gap-2 p-4 rounded-xl border transition-all ${
                selectedFormat === f.id ? 'border-gmd-500 bg-gmd-900/30' : 'border-dark-600 bg-dark-800/50 hover:border-dark-500'
              }`}>
              {f.type === 'video' ? <Film className="w-6 h-6" /> : <FileAudio className="w-6 h-6" />}
              <span className="font-medium text-sm">{f.label}</span>
            </button>
          ))}
        </div>
      </div>

      {showQuality && (
        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="glass-panel p-6 space-y-4">
          <label className="block text-sm font-medium text-dark-300">{t('video.quality')}</label>
          <div className="grid grid-cols-2 gap-3">
            {qualities.map((q) => (
              <button key={q.id} onClick={() => setSelectedQuality(q.id)}
                className={`flex items-center gap-3 p-3 rounded-xl border transition-all ${
                  selectedQuality === q.id ? 'border-gmd-500 bg-gmd-900/30' : 'border-dark-600 bg-dark-800/50'
                }`}>
                <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${selectedQuality === q.id ? 'border-gmd-500' : 'border-dark-500'}`}>
                  {selectedQuality === q.id && <div className="w-2 h-2 rounded-full bg-gmd-500" />}
                </div>
                <span className="text-sm">{t(q.label)}</span>
              </button>
            ))}
          </div>
        </motion.div>
      )}

      <SavePath type={type} value={savePath} onChange={setSavePath} />

      <div className="flex gap-3 pt-4">
        <button onClick={() => setCurrentView('menu')} className="btn-secondary flex-1">{t('common.back')}</button>
        <button onClick={handleDownload} disabled={!dirs} className="btn-primary flex-1 disabled:opacity-50">{t('common.run')}</button>
      </div>

      <JobList jobs={jobs} />
    </motion.div>
  )
}

export default DownloadConvert