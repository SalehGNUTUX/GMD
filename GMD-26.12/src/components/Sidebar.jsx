import React, { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Home, Activity } from 'lucide-react'
import { menuGroups } from '../menu'

/** القائمةُ الجانبيّة: أقسامُ البطاقاتِ نفسُها، وتبقى ظاهرةً والقسمُ يُفتَحُ بجانبِها. */
export default function Sidebar({ view, onSelect, running = 0, playerOpen = false }) {
  const { t } = useTranslation()
  // «رابط مباشر» و«الملفّات» بابانِ لشاشةٍ واحدة: يُبرَزُ ما نُقِرَ منهما
  const [picked, setPicked] = useState('')
  const inView = menuGroups.flatMap(g => g.items).filter(i => i.id === view).map(i => i.key || i.id)
  const active = inView.includes(picked) ? picked : inView[0] || view

  const Row = ({ id, name = id, icon: Icon, color, label, desc, badge = 0 }) => (
    <button onClick={() => { setPicked(name); onSelect(id) }} title={desc && t(desc)} data-side={name}
      aria-current={active === name ? 'page' : undefined}
      className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-sm text-start transition-colors ${
        active === name ? 'bg-dark-800 text-white font-semibold' : 'text-dark-300 hover:bg-dark-800/60 hover:text-white'}`}>
      <span className={`w-7 h-7 rounded-lg bg-gradient-to-br ${color} flex items-center justify-center flex-shrink-0`}>
        <Icon className="w-4 h-4 text-white" />
      </span>
      <span className="flex-1 truncate">{t(label)}</span>
      {badge > 0 && <span dir="ltr" className="min-w-[1.5rem] px-1.5 py-0.5 rounded-full bg-gmd-600 text-white text-xs text-center font-mono">{badge}</span>}
    </button>
  )

  return (
    <nav aria-label={t('menu.sidebar')} data-sidebar
      className={`w-60 flex-shrink-0 h-full overflow-y-auto border-e border-dark-700/50 bg-dark-900/60 p-3 space-y-4 ${playerOpen ? 'pb-24' : ''}`}>
      <div className="space-y-0.5">
        {Row({ id: 'menu', icon: Home, color: 'from-gmd-700 to-gmd-500', label: 'menu.home' })}
        {Row({ id: 'tasks', icon: Activity, color: 'from-rose-600 to-orange-500', label: 'menu.tasks', desc: 'descriptions.tasks', badge: running })}
      </div>
      {menuGroups.map(g => (
        <div key={g.title} className="space-y-0.5">
          <h3 className="px-2.5 pb-1 text-xs font-semibold text-dark-400">{t(g.title)}</h3>
          {g.items.map(i => <React.Fragment key={i.key || i.id}>{Row({ ...i, name: i.key || i.id })}</React.Fragment>)}
        </div>
      ))}
    </nav>
  )
}
