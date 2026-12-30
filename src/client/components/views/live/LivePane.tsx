import css from '../../../panel.module.css'
import type { BrowserDiagnosticPanelSnapshot, BrowserLivePaneSnapshot, BrowserSplitViewPane } from '../../../../domain/protocol.ts'
import { DiagnosticOverlay } from './DiagnosticOverlay.tsx'
import type { usePointerGestures } from '../../../hooks/usePointerGestures.ts'
import { useNativeWheel } from '../../../hooks/useNativeWheel.ts'
import type { BrowserTranslate } from '../../../locale.ts'

type LivePointerHandlers = ReturnType<typeof usePointerGestures>['livePointerHandlers']

export interface LivePaneProps {
  pane: BrowserSplitViewPane
  paneState?: BrowserLivePaneSnapshot
  orientation: 'top-bottom' | 'left-right'
  imageRef: React.RefObject<HTMLImageElement | null>
  canvasRef: React.RefObject<HTMLDivElement | null>
  shareDragArmed: boolean
  inspect?: BrowserDiagnosticPanelSnapshot['latestInspect']
  onFocusPane: () => void
  onDragStart: (event: React.DragEvent<HTMLImageElement>) => void
  onDragEnd: () => void
  onWheel: (event: WheelEvent) => void
  pointerHandlers: LivePointerHandlers
  t: BrowserTranslate
}

export function LivePane({
  pane,
  paneState,
  orientation,
  imageRef,
  canvasRef,
  shareDragArmed,
  inspect,
  onFocusPane,
  onDragStart,
  onDragEnd,
  onWheel,
  pointerHandlers,
  t,
}: LivePaneProps) {
  const fullLabel =
    orientation === 'left-right'
      ? pane === 'top'
        ? t('pane.left')
        : t('pane.right')
      : pane === 'top'
        ? t('pane.top')
        : t('pane.bottom')
  useNativeWheel(imageRef, onWheel, paneState?.frame !== undefined)

  return (
    <div
      className={css.livePane}
      data-focused={paneState?.focused || undefined}
      aria-label={`${fullLabel}${paneState?.focused ? t('pane.focusCurrent') : t('pane.focusHint')}`}
    >
      <div
        ref={canvasRef}
        className={css.liveCanvas}
        onPointerDown={() => {
          if (paneState?.focused !== true) onFocusPane()
        }}
      >
        {paneState?.frame === undefined ? (
          <div className={css.empty}>{t('pane.waiting', { name: fullLabel })}</div>
        ) : (
          <img
            ref={imageRef}
            className={css.live}
            src={`data:${paneState.frame.mediaType};base64,${paneState.frame.data}`}
            alt={t('pane.alt', { name: fullLabel })}
            draggable={shareDragArmed}
            data-share-drag={shareDragArmed || undefined}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
            {...pointerHandlers(pane)}
          />
        )}
        {paneState?.frame === undefined || paneState.viewId === undefined ? null : (
          <DiagnosticOverlay frame={paneState.frame} viewId={paneState.viewId} inspect={inspect} />
        )}
      </div>
    </div>
  )
}
