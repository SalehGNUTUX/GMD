import React, { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { ArrowUpCircle } from 'lucide-react'
import UpdateManager from './UpdateManager'

/** رسالةُ الإصدارِ الجديد، ومنها يُنزَّلُ ويُثبَّتُ ويُعادُ التشغيلُ بلا ذهابٍ إلى الإعدادات. */
export default function UpdateDialog({ info, onLater }) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <motion.div role="dialog" aria-modal="true" data-update-dialog
        initial={{ scale: 0.95 }} animate={{ scale: 1 }} exit={{ scale: 0.95 }}
        className="glass-panel !bg-dark-900 p-6 max-w-lg w-full space-y-4 max-h-full overflow-y-auto">
        <div className="flex items-center gap-3">
          <ArrowUpCircle className="w-6 h-6 text-emerald-400 flex-shrink-0" />
          <h3 className="text-lg font-bold">{t('update.dialogTitle')}</h3>
        </div>
        <UpdateManager compact initial={info} onBusy={setBusy} />
        <button onClick={onLater} disabled={busy} className="btn-secondary w-full disabled:opacity-40">{t('update.later')}</button>
      </motion.div>
    </motion.div>
  )
}
