import React from 'react'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { countJobs } from '../hooks'
import { LogOut, ExternalLink, Activity } from 'lucide-react'
import { menuGroups } from '../menu'

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.08 } }
}

const item = {
  hidden: { opacity: 0, y: 20 },
  show:   { opacity: 1, y: 0 }
}

/** بطاقةُ المهامِّ فوقَ الأقسام: من أغلقَ النوافذَ المصغَّرةَ يتابعُ منها كلَّ ما يجري. */
function TasksCard({ jobs, onOpen }) {
  const { t } = useTranslation()
  const n = countJobs(jobs)
  const tone = { running: 'border-gmd-500 text-gmd-100', done: 'border-emerald-800 text-emerald-400', stopped: 'border-amber-800 text-amber-300' }
  return (
    <button onClick={onOpen} title={t('descriptions.tasks')} data-tasks-card
      className="w-full mb-8 glass-panel p-5 flex flex-wrap items-center gap-4 text-start border border-dark-700/50 hover:border-gmd-500/40 hover:bg-dark-800/80 transition-colors">
      <span className="w-11 h-11 rounded-xl bg-gradient-to-br from-rose-600 to-orange-500 flex items-center justify-center shadow-lg flex-shrink-0">
        <Activity className={`w-5 h-5 text-white ${n.running ? 'animate-pulse' : ''}`} />
      </span>
      <span className="flex-1 min-w-[12rem]">
        <span className="block font-bold text-base text-white">{t('menu.tasks')}</span>
        <span className="block text-xs text-dark-400">{t('descriptions.tasks')}</span>
      </span>
      <span className="flex flex-wrap gap-2">
        {Object.keys(tone).map(k => (
          <span key={k} className={`px-3 py-1 rounded-full border text-sm ${n[k] ? tone[k] : 'border-dark-700 text-dark-400'}`}>
            {t(`job.${k}`)} <span dir="ltr" className="font-mono">{n[k]}</span>
          </span>
        ))}
      </span>
    </button>
  )
}

function MainMenu({ setCurrentView, onExit, jobs = [] }) {
  const { t, i18n } = useTranslation()
  const isAr = i18n.language === 'ar'

  return (
    <div className="py-4">
      {/* Welcome */}
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        className="text-center mb-10"
      >
        <motion.div
          animate={{ y: [0, -10, 0] }}
          transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
          className="inline-block mb-4"
        >
          <img src="./gmd-icon.png" alt="GMD" className="w-20 h-20 rounded-2xl shadow-2xl shadow-gmd-900/50" />
        </motion.div>
        <h1 className="text-3xl font-bold bg-gradient-to-r from-gmd-300 to-gmd-100 bg-clip-text text-transparent mb-2">
          {t('app.welcome')}
        </h1>
        <p className="text-dark-400">{t('app.subtitle')}</p>
      </motion.div>

      <TasksCard jobs={jobs} onOpen={() => setCurrentView('tasks')} />

      {/* Menu: grouped sections */}
      <div className="space-y-8">
        {menuGroups.map(group => (
          <section key={group.title}>
            <h2 className="text-sm font-semibold text-dark-400 mb-3 flex items-center gap-3">
              <span>{t(group.title)}</span>
              <span className="flex-1 h-px bg-dark-800" />
            </h2>
            <motion.div
              variants={container}
              initial="hidden"
              animate="show"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
            >
              {group.items.map((menuItem) => {
                const Icon = menuItem.icon
                return (
                  <motion.button
                    key={menuItem.key || menuItem.id}
                    variants={item}
                    whileHover={{ scale: 1.03, y: -4 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => setCurrentView(menuItem.id)}
                    title={t(menuItem.desc)}
                    className="group relative glass-panel p-5 text-start hover:bg-dark-800/80 transition-all duration-300
                               border border-dark-700/50 hover:border-gmd-500/30 overflow-hidden"
                  >
                    <div className={`absolute inset-0 bg-gradient-to-br ${menuItem.color} opacity-0 group-hover:opacity-10 transition-opacity duration-500`} />
                    <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${menuItem.color} flex items-center justify-center mb-3 shadow-lg`}>
                      <Icon className="w-5 h-5 text-white" />
                    </div>
                    <h3 className="font-bold text-base text-white mb-1 group-hover:text-gmd-200 transition-colors">
                      {t(menuItem.label)}
                    </h3>
                    <p className="text-xs text-dark-400 group-hover:text-dark-300 transition-colors line-clamp-2">
                      {t(menuItem.desc)}
                    </p>
                  </motion.button>
                )
              })}
            </motion.div>
          </section>
        ))}
      </div>

      {/* Exit Button */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.8 }}
        className="mt-6 text-center"
      >
        <button
          onClick={onExit}
          className="inline-flex items-center gap-2 px-6 py-3 text-dark-400 hover:text-red-400
                     hover:bg-red-900/20 rounded-xl transition-all duration-300"
        >
          <LogOut className="w-5 h-5" />
          <span>{t('menu.exit')}</span>
        </button>
      </motion.div>

      {/* Footer */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1 }}
        className="mt-8 pt-6 border-t border-dark-800/60 text-center space-y-2"
      >
        <p className="text-xs text-dark-500">
          {t('footer.freeOpenSource')} · {t('footer.license')} · {t('footer.year')}
        </p>
        <p className="text-xs text-dark-600">
          {isAr ? 'المطور: ' : 'Developer: '}<span className="text-gmd-600">GNUTUX</span>
          {' · '}
          {t('footer.platform')}
        </p>
        <div className="flex items-center justify-center gap-4 pt-1">
          <a
            href="https://github.com/SalehGNUTUX/GMD"
            target="_blank"
            rel="noreferrer"
            onClick={(e) => { e.preventDefault(); window.electronAPI.openExternal('https://github.com/SalehGNUTUX/GMD') }}
            className="flex items-center gap-1 text-xs text-dark-600 hover:text-gmd-400 transition-colors"
          >
            <ExternalLink className="w-3 h-3" />
            GitHub
          </a>
          <span className="text-dark-700">·</span>
          <a
            href="https://salehgnutux.github.io/GMD"
            target="_blank"
            rel="noreferrer"
            onClick={(e) => { e.preventDefault(); window.electronAPI.openExternal('https://salehgnutux.github.io/GMD') }}
            className="flex items-center gap-1 text-xs text-dark-600 hover:text-gmd-400 transition-colors"
          >
            <ExternalLink className="w-3 h-3" />
            {isAr ? 'الموقع' : 'Website'}
          </a>
        </div>
      </motion.div>
    </div>
  )
}

export default MainMenu
