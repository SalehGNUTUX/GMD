import React, { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import {
  Link, FolderOpen, Download, FileText, Archive, Image, Package, Film, Music, File,
  Search, ArrowDownWideNarrow, ArrowUpNarrowWide, RefreshCw, Trash2, Copy, Layers,
  X,
} from 'lucide-react'
import UrlInput from './UrlInput'
import { JobList } from './JobCard'
import { FolderField } from './SavePath'
import ConfirmDialog from './ConfirmDialog'
import { formatSize } from '../library'
import { CATEGORIES, categoryOf, extOf, sortFiles } from '../fileKinds'
import { fileStep, nameFromUrl } from '../requests'

const CAT_ICON = {
  documents: FileText, archives: Archive, images: Image,
  packages: Package, video: Film, audio: Music, other: File,
}

/** المخطَّطاتُ التي تفهمُها الأداتان؛ وما عداها يُرَدُّ قبلَ أن يصلَ إليهما. */
function validUrl(raw) {
  try {
    const u = new URL(raw.trim())
    return ['http:', 'https:', 'ftp:', 'ftps:'].includes(u.protocol)
  } catch { return false }
}

/**
 * قسمُ الملفّات: تنزيلُ رابطٍ مباشرٍ وعرضُ ما نزلَ به.
 *
 * المعرضُ للمرئيِّ والصوتيِّ، وهذا لما نزلَ برابطٍ مباشرٍ أيّاً كانَ نوعُه: يُنزَّلُ
 * مقسَّماً (`electron/segments.js`) ويُحفَظُ في مجلَّدِ نوعِه. والمصدرُ سجلٌّ في عمليّةِ main لا قراءةُ مجلَّد: مجلَّدُ
 * التنزيلاتِ عندَ أكثرِ الناسِ `~/Downloads` نفسُه، فقراءتُه تجعلُ القسمَ مستكشفاً
 * لكلِّ ما فيه.
 *
 * وحالةُ النموذجِ في [section] المرفوعِ إلى `App` كقسمَي التنزيل، فلا يضيعُ الرابطُ
 * بالتنقُّل، ويُتابَعُ التنزيلُ من الشريطِ السفليِّ في أيِّ شاشة.
 */
function Files({ setCurrentView, handleRunCommand, retryUrl, section, patch, jobs }) {
  const { t, i18n } = useTranslation()
  const { url, savePath } = section

  const [items, setItems] = useState(null)
  const [query, setQuery] = useState('')
  const [sortKey, setSortKey] = useState('date')
  const [asc, setAsc] = useState(false)
  const [category, setCategory] = useState('all')
  const [ext, setExt] = useState('all')
  const [grouped, setGrouped] = useState(true)
  const [confirm, setConfirm] = useState(null)   // { entry, trash }

  const reload = async () => setItems(await window.electronAPI.filesList())

  // ما اكتملَ وأنتَ في الشاشةِ يظهرُ حالَ انتهاءِ التنزيل
  useEffect(() => {
    reload()
    return window.electronAPI.onFilesChanged(reload)
  }, [])

  useEffect(() => {
    if (retryUrl?.url) patch({ url: retryUrl.url })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryUrl?.at])

  const urlOk = validUrl(url || '')
  /** النوعُ من الرابطِ إن دلَّ عليه، وإلّا فحينَ يُسمّي الخادمُ الملفّ. */
  const guess = urlOk ? categoryOf(extOf(nameFromUrl(url.trim()))) : 'other'
  const type = guess === 'other' ? null : guess

  const runDownload = () => {
    if (!urlOk) { alert(t(url.trim() ? 'files.badUrl' : 'errors.noUrl')); return }
    const target = url.trim(), name = nameFromUrl(target)
    handleRunCommand(fileStep({ url: target, dest: savePath }), name, savePath, { kind: 'files', url: target, title: name })
    patch({ url: '', savePath: '' })
  }

  // ── العرض ────────────────────────────────────────────────────────────────
  const enriched = useMemo(() => (items || []).map(e => {
    const x = extOf(e.name)
    return { ...e, ext: x, category: categoryOf(x) }
  }), [items])

  const searched = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return enriched
    return enriched.filter(e => e.name.toLowerCase().includes(q) || e.url.toLowerCase().includes(q))
  }, [enriched, query])

  const catCounts = useMemo(() => {
    const m = {}
    for (const e of searched) m[e.category] = (m[e.category] || 0) + 1
    return m
  }, [searched])

  const inCategory = category === 'all' ? searched : searched.filter(e => e.category === category)

  const extCounts = useMemo(() => {
    const m = new Map()
    for (const e of inCategory) m.set(e.ext, (m.get(e.ext) || 0) + 1)
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [inCategory])

  // تبويبُ امتدادٍ لم يبقَ له ملفٌّ بعدَ بحثٍ أو حذفٍ يعودُ إلى «الكلّ»
  useEffect(() => {
    if (ext !== 'all' && !extCounts.some(([x]) => x === ext)) setExt('all')
  }, [extCounts, ext])

  const shown = sortFiles(ext === 'all' ? inCategory : inCategory.filter(e => e.ext === ext), sortKey, asc)

  const groups = grouped && category === 'all' && ext === 'all'
    ? CATEGORIES.map(c => ({ cat: c, entries: shown.filter(e => e.category === c) })).filter(g => g.entries.length)
    : [{ cat: null, entries: shown }]

  const fmtDate = ms => new Date(ms).toLocaleString(i18n.language === 'ar' ? 'ar-MA' : 'en-GB',
    { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', numberingSystem: 'latn' })

  const doConfirm = async () => {
    const { entry, trash } = confirm
    setConfirm(null)
    if (trash) {
      const r = await window.electronAPI.filesTrash([entry.path])
      if (r?.error) alert(r.error)
    } else {
      await window.electronAPI.filesForget([entry.path])
    }
    reload()
  }

  const Chip = ({ active, onClick, children }) => (
    <button onClick={onClick}
      className={`px-3 py-1.5 rounded-lg text-sm border transition-colors whitespace-nowrap ${
        active ? 'border-gmd-500 bg-gmd-900/40 text-white' : 'border-dark-600 bg-dark-800/50 text-dark-300 hover:border-dark-500'}`}>
      {children}
    </button>
  )

  const Row = ({ e }) => {
    const Icon = CAT_ICON[e.category]
    return (
      <div className="glass-panel p-3 flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg bg-dark-700 flex items-center justify-center flex-shrink-0">
          <Icon className="w-5 h-5 text-gmd-300" />
        </div>
        <button className="min-w-0 flex-1 text-start" onClick={() => window.electronAPI.galleryOpen(e.path)}
          title={t('files.open')}>
          <div dir="auto" className="text-sm text-white break-words">{e.name}</div>
          <div className="text-xs text-dark-400 flex flex-wrap gap-x-2 mt-0.5">
            <span dir="ltr" className="font-mono uppercase text-gmd-300">{e.ext || '—'}</span>
            <span dir="ltr">{formatSize(e.size)}</span>
            <span dir="ltr">{fmtDate(e.at || e.mtime)}</span>
          </div>
        </button>
        <div className="flex items-center gap-1 flex-shrink-0">
          <button onClick={() => window.electronAPI.galleryReveal(e.path)} title={t('gallery.reveal')}
            className="p-2 rounded-lg text-dark-400 hover:text-white hover:bg-dark-700"><FolderOpen className="w-4 h-4" /></button>
          {e.url && (
            <button onClick={() => navigator.clipboard.writeText(e.url)} title={t('history.copyUrl')}
              className="p-2 rounded-lg text-dark-400 hover:text-white hover:bg-dark-700"><Copy className="w-4 h-4" /></button>
          )}
          <button onClick={() => setConfirm({ entry: e, trash: false })} title={t('files.forget')}
            className="p-2 rounded-lg text-dark-400 hover:text-white hover:bg-dark-700"><X className="w-4 h-4" /></button>
          <button onClick={() => setConfirm({ entry: e, trash: true })} title={t('gallery.trash')}
            className="p-2 rounded-lg text-dark-400 hover:text-red-400 hover:bg-red-900/20"><Trash2 className="w-4 h-4" /></button>
        </div>
      </div>
    )
  }

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6 pb-16">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-lime-600 to-green-500 flex items-center justify-center">
          <Download className="w-5 h-5 text-white" />
        </div>
        <h2 className="text-2xl font-bold">{t('files.title')}</h2>
      </div>

      {/* النموذج */}
      <div className="glass-panel p-6 space-y-4">
        <label className="block text-sm font-medium text-dark-300">{t('files.directUrl')}</label>
        <UrlInput value={url} onChange={v => patch({ url: v })} placeholder="https://…" icon={Link} />
        {url && !urlOk && <p className="text-xs text-amber-400">{t('files.badUrl')}</p>}

        <FolderField type={type} value={savePath} onChange={v => patch({ savePath: v })} placeholder={t('folder.byType')} />

        <button onClick={runDownload} disabled={!urlOk} className="btn-primary w-full disabled:opacity-50">
          <Download className="w-4 h-4 inline me-2" />{t('files.download')}
        </button>
      </div>

      <JobList jobs={jobs} />

      {/* أدواتُ البحثِ والفرز */}
      <div className="glass-panel p-4 space-y-3">
        <div className="flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-[12rem]">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-500 pointer-events-none" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder={t('files.search')}
              className="input-field ps-10 py-2" />
          </div>
          <select value={sortKey} onChange={e => setSortKey(e.target.value)} title={t('files.sortBy')}
            className="input-field py-2 w-auto">
            <option value="date">{t('files.sortDate')}</option>
            <option value="size">{t('files.sortSize')}</option>
            <option value="name">{t('files.sortName')}</option>
          </select>
          <button onClick={() => setAsc(a => !a)} title={asc ? t('files.ascending') : t('files.descending')}
            className="btn-secondary py-2 px-3">
            {asc ? <ArrowUpNarrowWide className="w-4 h-4" /> : <ArrowDownWideNarrow className="w-4 h-4" />}
          </button>
          <button onClick={() => setGrouped(g => !g)} title={t('files.groupByCategory')}
            className={`btn-secondary py-2 px-3 ${grouped ? 'border-gmd-500 text-white' : ''}`}>
            <Layers className="w-4 h-4" />
          </button>
          <button onClick={reload} title={t('gallery.refresh')} className="btn-secondary py-2 px-3">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>

        {/* الفئات */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          <Chip active={category === 'all'} onClick={() => { setCategory('all'); setExt('all') }}>
            {t('files.cat_all')} <span dir="ltr" className="text-dark-400">({searched.length})</span>
          </Chip>
          {CATEGORIES.filter(c => catCounts[c]).map(c => (
            <Chip key={c} active={category === c} onClick={() => { setCategory(c); setExt('all') }}>
              {t(`files.cat_${c}`)} <span dir="ltr" className="text-dark-400">({catCounts[c]})</span>
            </Chip>
          ))}
        </div>

        {/* الامتدادات */}
        {extCounts.length > 1 && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            <Chip active={ext === 'all'} onClick={() => setExt('all')}>{t('files.allExt')}</Chip>
            {extCounts.map(([x, n]) => (
              <Chip key={x || '-'} active={ext === x} onClick={() => setExt(x)}>
                <span dir="ltr" className="font-mono">{x ? '.' + x : t('files.noExt')}</span>
                {' '}<span dir="ltr" className="text-dark-400">({n})</span>
              </Chip>
            ))}
          </div>
        )}
      </div>

      {/* القائمة */}
      {items === null ? (
        <p className="text-center text-dark-400">{t('gallery.loading')}</p>
      ) : !items.length ? (
        <div className="glass-panel p-8 text-center space-y-2">
          <Download className="w-10 h-10 text-dark-600 mx-auto" />
          <p className="font-medium">{t('files.empty')}</p>
          <p className="text-sm text-dark-400">{t('files.emptyHint')}</p>
        </div>
      ) : !shown.length ? (
        <p className="text-center text-dark-400">{t('files.noMatch')}</p>
      ) : (
        <div className="space-y-5">
          {groups.map(g => (
            <div key={g.cat || 'flat'} className="space-y-2">
              {g.cat && (
                <h3 className="text-sm font-medium text-dark-300 flex items-center gap-2">
                  {React.createElement(CAT_ICON[g.cat], { className: 'w-4 h-4' })}
                  {t(`files.cat_${g.cat}`)} <span dir="ltr" className="text-dark-500">({g.entries.length})</span>
                </h3>
              )}
              {g.entries.map(e => <Row key={e.path} e={e} />)}
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={!!confirm}
        title={confirm?.trash ? t('gallery.trash') : t('files.forget')}
        message={confirm ? (confirm.trash ? t('files.trashConfirm', { name: confirm.entry.name })
                                          : t('files.forgetConfirm', { name: confirm.entry.name })) : ''}
        onConfirm={doConfirm}
        onCancel={() => setConfirm(null)}
      />
    </motion.div>
  )
}

export default Files
