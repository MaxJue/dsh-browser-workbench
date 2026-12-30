import css from '../../panel.module.css'
import type { BrowserTranslate } from '../../locale.ts'

export interface SplitDividerProps {
  orientation: 'top-bottom' | 'left-right'
  splitRatio: number
  onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void
  onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => void
  t: BrowserTranslate
}

export function SplitDivider({ orientation, splitRatio, onPointerDown, onKeyDown, t }: SplitDividerProps) {
  return (
    <div
      className={css.splitDivider}
      data-orientation={orientation}
      role="separator"
      tabIndex={0}
      aria-label={orientation === 'left-right' ? t('split.leftRight') : t('split.topBottom')}
      aria-orientation={orientation === 'left-right' ? 'vertical' : 'horizontal'}
      aria-valuemin={40}
      aria-valuemax={60}
      aria-valuenow={Math.round(splitRatio * 100)}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
    />
  )
}
