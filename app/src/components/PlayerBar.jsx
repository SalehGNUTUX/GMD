import React from 'react'
import { useTranslation } from 'react-i18next'
import { Pause, Play, RotateCcw, RotateCw, SkipBack, SkipForward, X } from 'lucide-react'
import Thumb from './Thumb'
import VolumeControl from './VolumeControl'
import { clockOf } from '../library'

/**
 * المشغّلُ الباقي في أسفلِ البرنامج.
 *
 * يظهرُ في كلِّ قسمٍ ما دامَ فيه مقطع، ولا يُغلِقُه إلّا صاحبُه: الاستماعُ لا يُلغي
 * التصفُّحَ ولا التنزيل. وهو في مجرى الصفحةِ لا عائمٌ فوقَها، فلا يحجبُ آخرَ القائمةِ
 * ولا شريطَ المهامِّ الجارية. والنقرةُ على الاسمِ تفتحُ المشغّلَ كاملاً.
 */
function PlayerBar({ player, onOpen }) {
  const { t } = useTranslation()
  const { queue, index, playing, position, duration, toggle, next, previous, stop, seek,
          volume, muted, setVolume, toggleMute } = player
  const track = queue[index]
  if (!track) return null
  const many = queue.length > 1
  const Key = ({ icon: Icon, label, ...rest }) => (
    <button title={label} aria-label={label} {...rest} className="p-2 rounded-lg text-dark-300 hover:text-white hover:bg-dark-700 disabled:opacity-30">
      <Icon className="w-4 h-4" />
    </button>
  )

  return (
    <div data-player={playing ? 'playing' : 'paused'} className="relative z-40 flex-shrink-0 bg-dark-900 border-t border-dark-700 px-4 pt-2 pb-2">
      <div dir="ltr" className="flex items-center gap-3 text-xs text-dark-300 tabular-nums">
        <span className="w-12 text-end">{clockOf(position)}</span>
        <input type="range" min={0} max={Math.max(1, duration)} step="1" value={position} aria-label={t('player.title')}
          onChange={e => seek(Number(e.target.value))} className="flex-1 h-1 accent-gmd-500 cursor-pointer" />
        <span className="w-12">{clockOf(duration)}</span>
      </div>
      <div className="flex items-center gap-3">
        <button onClick={onOpen} title={t('player.open')} data-open-player className="flex-1 min-w-0 flex items-center gap-3 text-start rounded-lg hover:bg-dark-800 p-1">
          <Thumb entry={track} className="w-10 h-10" />
          <span className="min-w-0 flex-1">
            <span dir="auto" className="block truncate text-sm text-start">{track.name}</span>
            {many && <span className="block text-xs text-dark-400">{t('player.itemOf', { i: index + 1, n: queue.length })}</span>}
          </span>
        </button>
        <div className="flex items-center gap-1 flex-shrink-0" dir="ltr">
          {many && <Key icon={SkipBack} label={t('player.previous')} onClick={previous} />}
          <Key icon={RotateCcw} label={t('player.back10')} onClick={() => seek(Math.max(0, position - 10))} />
          <button onClick={toggle} data-toggle title={t(playing ? 'player.pause' : 'player.play')} aria-label={t(playing ? 'player.pause' : 'player.play')}
            className="w-10 h-10 rounded-full bg-gmd-500 hover:bg-gmd-400 text-white flex items-center justify-center">
            {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>
          <Key icon={RotateCw} label={t('player.forward10')} onClick={() => seek(Math.min(duration || position, position + 10))} />
          {many && <Key icon={SkipForward} label={t('player.next')} onClick={next} disabled={index + 1 >= queue.length} />}
          <VolumeControl volume={volume} muted={muted} onVolume={setVolume} onToggleMute={toggleMute} up />
          <Key icon={X} label={t('player.stop')} data-stop onClick={stop} />
        </div>
      </div>
    </div>
  )
}

export default PlayerBar
