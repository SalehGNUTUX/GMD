import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import MiniJob from './components/MiniJob'
import BrowserSetup from './components/BrowserSetup'
import './index.css'
import i18n from './i18n'
import { readSettings } from './settings'
import { startTheme } from './theme'

startTheme()

// الصفحةُ نفسُها لثلاثِ نوافذ: الكبيرة، ونافذةِ تنزيلٍ بعينِه، ونافذةِ تثبيتِ الإضافة
const query = new URLSearchParams(window.location.search)
const mini = query.get('mini'), setup = query.get('setup')
if (mini || setup) {
  document.documentElement.dir = i18n.language === 'ar' ? 'rtl' : 'ltr'
  document.documentElement.lang = i18n.language
  document.documentElement.setAttribute('data-font', readSettings().fontFamily || 'noto')
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {mini ? <MiniJob id={mini} /> : setup ? <BrowserSetup id={setup} /> : <App />}
  </React.StrictMode>,
)
