import css from '../../panel.module.css'
import type { BrowserPanelSnapshot } from '../../../domain/protocol.ts'
import type { BrowserTranslate } from '../../locale.ts'

export interface TabBarProps {
  tabs: BrowserPanelSnapshot['tabs']
  onSelectTab: (viewId: string) => void
  onCloseTab: (viewId: string) => void
  onNewTab: () => void
  t: BrowserTranslate
}

export function TabBar({ tabs, onSelectTab, onCloseTab, onNewTab, t }: TabBarProps) {
  return (
    <div className={css.tabBar}>
      <div className={css.tabList} role="tablist" aria-label={t('tabs.list')}>
        {tabs.map(item => (
          <div className={css.tab} data-active={item.active || undefined} key={item.viewId} title={`${item.title || t('tabs.newTab')}\n${item.url}`}>
            <button
              type="button"
              role="tab"
              aria-selected={item.active}
              className={css.tabSelect}
              onClick={() => onSelectTab(item.viewId)}
            >
              <span>{item.title || (item.url === 'about:blank' ? t('tabs.newTab') : item.url)}</span>
            </button>
            <button
              type="button"
              className={css.tabClose}
              aria-label={t('tabs.close', { name: item.title || item.url })}
              onClick={() => onCloseTab(item.viewId)}
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <button type="button" className={css.newTab} aria-label={t('tabs.new')} onClick={onNewTab}>
        +
      </button>
    </div>
  )
}
