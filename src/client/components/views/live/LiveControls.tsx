import css from '../../../panel.module.css'
import type { BrowserLiveViewMode, BrowserPanelSnapshot } from '../../../../domain/protocol.ts'
import type { BrowserTranslate } from '../../../locale.ts'

export interface LiveControlsProps {
  snapshot: BrowserPanelSnapshot
  splitOrientation: 'top-bottom' | 'left-right'
  shareDragArmed: boolean
  onSwitchLiveView: (mode: BrowserLiveViewMode) => void
  onOpenSplitView: (orientation: 'top-bottom' | 'left-right') => void
  onCloseSplitView: () => void
  onToggleSplitOrientation: () => void
  onSwapSplitPanes: () => void
  onResetSplitRatio: () => void
  onToggleShareDrag: () => void
  onClosePanel: () => void
  t: BrowserTranslate
}

// 实况控制只服务人：看画面、切显示、双页比对、拖拽分享。agent 向的诊断与
// 录制操作属于工具能力，不在这里重复。
export function LiveControls({
  snapshot,
  splitOrientation,
  shareDragArmed,
  onSwitchLiveView,
  onOpenSplitView,
  onCloseSplitView,
  onToggleSplitOrientation,
  onSwapSplitPanes,
  onResetSplitRatio,
  onToggleShareDrag,
  onClosePanel,
  t,
}: LiveControlsProps) {
  return (
    <details className={css.liveControls}>
      <summary>{t('live.controls')}</summary>
      <div className={css.liveControlPanel}>
        <div className={css.liveControlStatus}>
          <span>
            {snapshot.liveView === undefined
              ? t('live.waitingSize')
              : `${t('live.size', { width: snapshot.liveView.width, height: snapshot.liveView.height })}${snapshot.liveView.reflowed ? t('live.reflowSuffix', { count: snapshot.liveView.reflowedElements }) : ''}`}
          </span>
        </div>
        <div className={css.liveControlActions}>
          <button
            type="button"
            aria-label={t('live.standard.aria')}
            title={t('live.standard.title')}
            data-selected={snapshot.liveView?.mode === 'standard' || undefined}
            onClick={() => onSwitchLiveView('standard')}
          >
            {t('live.standard')}
          </button>
          <button
            type="button"
            aria-label={t('live.adaptive.aria')}
            title={t('live.adaptive.title')}
            data-selected={snapshot.liveView?.mode === 'adaptive' || undefined}
            onClick={() => onSwitchLiveView('adaptive')}
          >
            {t('live.adaptive')}
          </button>
          {!snapshot.splitView?.enabled ? (
            <>
              <button
                type="button"
                aria-label={t('live.openTopBottom.aria')}
                title={t('live.openTopBottom.title')}
                onClick={() => onOpenSplitView('top-bottom')}
              >
                {t('live.openTopBottom')}
              </button>
              <button
                type="button"
                aria-label={t('live.openLeftRight.aria')}
                title={t('live.openLeftRight.title')}
                onClick={() => onOpenSplitView('left-right')}
              >
                {t('live.openLeftRight')}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                aria-label={t('live.single.aria')}
                title={t('live.single.title')}
                onClick={onCloseSplitView}
              >
                {t('live.single')}
              </button>
              <button
                type="button"
                aria-label={splitOrientation === 'left-right' ? t('live.toggleToTopBottom.aria') : t('live.toggleToLeftRight.aria')}
                onClick={onToggleSplitOrientation}
              >
                {splitOrientation === 'left-right' ? t('live.toggleToTopBottom') : t('live.toggleToLeftRight')}
              </button>
              <button
                type="button"
                aria-label={splitOrientation === 'left-right' ? t('live.swapLeftRight.aria') : t('live.swapTopBottom.aria')}
                onClick={onSwapSplitPanes}
              >
                {splitOrientation === 'left-right' ? t('live.swapLeftRight') : t('live.swapTopBottom')}
              </button>
              <button
                type="button"
                aria-label={t('live.resetRatio.aria')}
                title={t('live.resetRatio.title')}
                onClick={onResetSplitRatio}
              >
                {t('live.resetRatio')}
              </button>
            </>
          )}
          <button
            type="button"
            aria-pressed={shareDragArmed}
            aria-label={shareDragArmed ? t('live.share.cancelAria') : t('live.share.armAria')}
            title={
              shareDragArmed
                ? t('live.share.armedTitle')
                : t('live.share.idleTitle')
            }
            data-selected={shareDragArmed || undefined}
            onClick={onToggleShareDrag}
          >
            {shareDragArmed ? t('live.share.armed') : t('live.share.idle')}
          </button>
          <button type="button" aria-label={t('live.closePanel')} title={t('live.closePanel')} onClick={onClosePanel}>
            {t('live.closePanel')}
          </button>
        </div>
      </div>
    </details>
  )
}
