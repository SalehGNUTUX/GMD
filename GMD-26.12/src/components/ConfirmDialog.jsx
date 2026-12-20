import React from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

/**
 * سؤالٌ قبلَ فعلٍ لا رجعةَ فيه أو لا يُقصَدُ غالباً.
 *
 * ولا يُستعمَلُ `confirm()` الأصليّ: نافذةُ Chromium لا تُترجَمُ ولا تُلوَّنُ ولا
 * تتّبعُ اتّجاهَ الواجهة، وتُجمّدُ العمليّةَ كلَّها ما دامت مفتوحة.
 * وفي `body` لا في موضعِه: ما فيه `transform` من آبائِه يحبسُ `fixed` داخلَه.
 */
function ConfirmDialog({ open, title, message, confirmLabel, cancelLabel, onConfirm, onCancel }) {
  const { t } = useTranslation()
  if (!open) return null

  return createPortal(
    <div role="dialog" aria-modal="true" data-confirm className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-6"
         onClick={e => { e.stopPropagation(); onCancel() }} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') onCancel() }}>
      <div className="glass-panel !bg-dark-900 p-6 w-full max-w-md space-y-4" onClick={e => e.stopPropagation()}>
        <h3 className="font-bold text-lg">{title}</h3>
        <p className="text-sm text-dark-300 whitespace-pre-wrap">{message}</p>
        <div className="flex gap-2">
          <button autoFocus data-confirm-yes className="btn-primary flex-1" onClick={onConfirm}>
            {confirmLabel || t('common.confirm')}
          </button>
          <button data-confirm-no className="btn-secondary flex-1" onClick={onCancel}>
            {cancelLabel || t('common.cancel')}
          </button>
        </div>
      </div>
    </div>, document.body)
}

export default ConfirmDialog
