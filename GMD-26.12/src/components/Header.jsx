import React, { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Minus, Square, X, ChevronLeft, PanelLeft, Moon, Sun, SunMoon } from 'lucide-react'
import { THEMES, readTheme, setTheme } from '../theme'

const THEME_ICONS = { dark: Moon, light: Sun, auto: SunMoon }

function Header({ title, onBack, sidebar, onSidebar }) {
  const { t, i18n } = useTranslation()
  const [theme, setShown] = useState(readTheme)
  const ThemeIcon = THEME_ICONS[theme]
  const nextTheme = () => { const n = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]; setTheme(n); setShown(n) }
  // الزرُّ يعرضُ اللغةَ التي ينقلُ إليها، وباسمِها عندَ أهلِها
  const other = i18n.language === 'ar' ? { id: 'en', short: 'EN', name: 'English' } : { id: 'ar', short: 'ع', name: 'العربية' }

  const handleMinimize = () => window.electronAPI.minimize()
  const handleMaximize = () => window.electronAPI.maximize()
  const handleClose = () => window.electronAPI.close()

  return (
    <header className="h-14 bg-dark-900/90 backdrop-blur-md border-b border-dark-700/50 flex items-center justify-between px-4 drag-region"
      style={{ WebkitAppRegion: 'drag' }}
    >
      <div className="flex items-center gap-3" style={{ WebkitAppRegion: 'no-drag' }}>
        <button onClick={onSidebar} aria-pressed={sidebar} data-sidebar-toggle
          title={`${t(sidebar ? 'menu.hideSidebar' : 'menu.showSidebar')} (Ctrl+B)`} aria-label={t(sidebar ? 'menu.hideSidebar' : 'menu.showSidebar')}
          className={`p-2 hover:bg-dark-700 rounded-lg transition-colors hover:text-white ${sidebar ? 'text-gmd-300' : 'text-dark-300'}`}>
          <PanelLeft className="w-5 h-5 rtl:-scale-x-100" />
        </button>
        {onBack && (
          <button 
            onClick={onBack} title={t('common.back')} data-back
            className="p-2 hover:bg-dark-700 rounded-lg transition-colors text-dark-300 hover:text-white"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}
        <div className="flex items-center gap-2">
          <img src="./gmd-icon.png" alt="GMD" className="w-7 h-7 rounded-md" />
          <span className="font-bold text-gmd-100 text-sm tracking-wide">{title}</span>
        </div>
      </div>

      <div className="flex items-center gap-1" style={{ WebkitAppRegion: 'no-drag' }}>
        <button onClick={nextTheme} data-theme-toggle title={t(`theme.${theme}`)} aria-label={t(`theme.${theme}`)}
          className="p-2 hover:bg-dark-700 rounded-lg transition-colors text-dark-300 hover:text-white">
          <ThemeIcon className="w-4 h-4" />
        </button>
        <button onClick={() => i18n.changeLanguage(other.id)} data-lang-toggle title={other.name} aria-label={other.name}
          className="min-w-[2rem] h-8 px-2 hover:bg-dark-700 rounded-lg transition-colors text-sm font-bold text-dark-300 hover:text-white">
          {other.short}
        </button>
        <span className="w-px h-5 bg-dark-700 mx-1" />
        <button onClick={handleMinimize} className="p-2 hover:bg-dark-700 rounded-lg transition-colors text-dark-400 hover:text-white">
          <Minus className="w-4 h-4" />
        </button>
        <button onClick={handleMaximize} className="p-2 hover:bg-dark-700 rounded-lg transition-colors text-dark-400 hover:text-white">
          <Square className="w-4 h-4" />
        </button>
        <button onClick={handleClose} className="p-2 hover:bg-red-600/90 rounded-lg transition-colors text-dark-400 hover:text-white">
          <X className="w-4 h-4" />
        </button>
      </div>
    </header>
  )
}

export default Header