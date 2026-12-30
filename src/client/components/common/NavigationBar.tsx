import css from '../../panel.module.css'
import type { BrowserTranslate } from '../../locale.ts'

export interface NavigationBarProps {
  activeViewId?: string
  address: string
  onAddressChange: (address: string) => void
  onNavigate: () => void
  onBack: () => void
  onForward: () => void
  onReload: () => void
  onAddressFocus?: () => void
  onAddressBlur?: () => void
  t: BrowserTranslate
}

export function NavigationBar({
  activeViewId,
  address,
  onAddressChange,
  onNavigate,
  onBack,
  onForward,
  onReload,
  onAddressFocus,
  onAddressBlur,
  t,
}: NavigationBarProps) {
  const disabled = activeViewId === undefined

  return (
    <form
      className={css.navigationBar}
      onSubmit={event => {
        event.preventDefault()
        onNavigate()
      }}
    >
      <button type="button" aria-label={t('nav.back')} disabled={disabled} onClick={onBack}>
        ←
      </button>
      <button type="button" aria-label={t('nav.forward')} disabled={disabled} onClick={onForward}>
        →
      </button>
      <button type="button" aria-label={t('nav.reload')} disabled={disabled} onClick={onReload}>
        ↻
      </button>
      <input
        value={address}
        disabled={disabled}
        aria-label={t('nav.address')}
        placeholder={disabled ? t('nav.placeholder.noTab') : t('nav.placeholder.url')}
        onChange={event => onAddressChange(event.currentTarget.value)}
        onFocus={onAddressFocus}
        onBlur={onAddressBlur}
      />
    </form>
  )
}
