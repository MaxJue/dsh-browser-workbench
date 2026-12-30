import css from '../../panel.module.css'
import type { BrowserTranslate } from '../../locale.ts'

export interface ErrorAlertProps {
  error?: string
  onClose: () => void
  t: BrowserTranslate
}

export function ErrorAlert({ error, onClose, t }: ErrorAlertProps) {
  if (error === undefined) return null

  return (
    <div className={css.errorMessage} role="alert">
      <span>{error}</span>
      <button type="button" aria-label={t('errors.dismissAria')} onClick={onClose}>
        ×
      </button>
    </div>
  )
}
