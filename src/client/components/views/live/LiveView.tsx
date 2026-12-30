import css from '../../../panel.module.css'
import type { BrowserLiveViewMode, BrowserPanelSnapshot, BrowserSplitViewPane } from '../../../../domain/protocol.ts'
import { LivePane } from './LivePane.tsx'
import { LiveControls } from './LiveControls.tsx'
import { DiagnosticOverlay } from './DiagnosticOverlay.tsx'
import { SplitDivider } from '../../common/SplitDivider.tsx'
import type { usePointerGestures } from '../../../hooks/usePointerGestures.ts'
import type { useImeProxy } from '../../../hooks/useImeProxy.ts'
import { useNativeWheel } from '../../../hooks/useNativeWheel.ts'
import type { BrowserTranslate } from '../../../locale.ts'

type LivePointerHandlers = ReturnType<typeof usePointerGestures>['livePointerHandlers']
type ImeProxyHandlers = ReturnType<typeof useImeProxy>['imeProxyHandlers']

export interface LiveViewProps {
  snapshot: BrowserPanelSnapshot
  shareDragArmed: boolean
  splitRatio: number
  splitOrientation: 'top-bottom' | 'left-right'
  livePanelRef: React.RefObject<HTMLDivElement | null>
  liveCanvasRef: React.RefObject<HTMLDivElement | null>
  liveRef: React.RefObject<HTMLImageElement | null>
  topCanvasRef: React.RefObject<HTMLDivElement | null>
  bottomCanvasRef: React.RefObject<HTMLDivElement | null>
  topLiveRef: React.RefObject<HTMLImageElement | null>
  bottomLiveRef: React.RefObject<HTMLImageElement | null>
  splitContainerRef: React.RefObject<HTMLDivElement | null>
  imeProxyRef: React.RefObject<HTMLTextAreaElement | null>
  imeProxyHandlers: ImeProxyHandlers
  pointerHandlers: LivePointerHandlers
  onWheel: (event: WheelEvent, pane?: BrowserSplitViewPane) => void
  dividerProps: {
    onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void
    onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => void
  }
  onDragStart: (event: React.DragEvent<HTMLImageElement>) => void
  onDragEnd: () => void
  onFocusPane: (pane: BrowserSplitViewPane) => void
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

export function LiveView({
  snapshot,
  shareDragArmed,
  splitRatio,
  splitOrientation,
  livePanelRef,
  liveCanvasRef,
  liveRef,
  topCanvasRef,
  bottomCanvasRef,
  topLiveRef,
  bottomLiveRef,
  splitContainerRef,
  imeProxyRef,
  imeProxyHandlers,
  pointerHandlers,
  onWheel,
  dividerProps,
  onDragStart,
  onDragEnd,
  onFocusPane,
  onSwitchLiveView,
  onOpenSplitView,
  onCloseSplitView,
  onToggleSplitOrientation,
  onSwapSplitPanes,
  onResetSplitRatio,
  onToggleShareDrag,
  onClosePanel,
  t,
}: LiveViewProps) {
  const paneSnapshot = (pane: BrowserSplitViewPane) =>
    snapshot.splitView?.panes?.find(item => item.pane === pane)
  useNativeWheel(liveRef, event => onWheel(event), snapshot.frame !== undefined)

  return (
    <div ref={livePanelRef} className={css.livePanel}>
      {/* 实况是图片，没有可聚焦的输入框；这颗 1px 透明 textarea 代收键盘、输入法与粘贴。 */}
      <textarea
        ref={imeProxyRef}
        className={css.imeProxy}
        aria-label={t('live.imeProxyAria')}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        {...imeProxyHandlers}
      />

      <LiveControls
        snapshot={snapshot}
        splitOrientation={splitOrientation}
        shareDragArmed={shareDragArmed}
        onSwitchLiveView={onSwitchLiveView}
        onOpenSplitView={onOpenSplitView}
        onCloseSplitView={onCloseSplitView}
        onToggleSplitOrientation={onToggleSplitOrientation}
        onSwapSplitPanes={onSwapSplitPanes}
        onResetSplitRatio={onResetSplitRatio}
        onToggleShareDrag={onToggleShareDrag}
        onClosePanel={onClosePanel}
        t={t}
      />

      {snapshot.splitView?.enabled ? (
        <div
          ref={splitContainerRef}
          className={css.splitLive}
          data-orientation={splitOrientation}
          style={
            splitOrientation === 'left-right'
              ? { gridTemplateColumns: `minmax(0, ${splitRatio}fr) 8px minmax(0, ${1 - splitRatio}fr)` }
              : { gridTemplateRows: `minmax(0, ${splitRatio}fr) 8px minmax(0, ${1 - splitRatio}fr)` }
          }
        >
          <LivePane
            pane="top"
            paneState={paneSnapshot('top')}
            orientation={splitOrientation}
            imageRef={topLiveRef}
            canvasRef={topCanvasRef}
            shareDragArmed={shareDragArmed}
            inspect={snapshot.diagnostic?.latestInspect}
            onFocusPane={() => onFocusPane('top')}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
            onWheel={event => onWheel(event, 'top')}
            pointerHandlers={pointerHandlers}
            t={t}
          />
          <SplitDivider
            orientation={splitOrientation}
            splitRatio={splitRatio}
            onPointerDown={dividerProps.onPointerDown}
            onKeyDown={dividerProps.onKeyDown}
            t={t}
          />
          <LivePane
            pane="bottom"
            paneState={paneSnapshot('bottom')}
            orientation={splitOrientation}
            imageRef={bottomLiveRef}
            canvasRef={bottomCanvasRef}
            shareDragArmed={shareDragArmed}
            inspect={snapshot.diagnostic?.latestInspect}
            onFocusPane={() => onFocusPane('bottom')}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
            onWheel={event => onWheel(event, 'bottom')}
            pointerHandlers={pointerHandlers}
            t={t}
          />
        </div>
      ) : (
        <div ref={liveCanvasRef} className={css.liveCanvas}>
          {snapshot.frame === undefined ? (
            <div className={css.empty}>{t('live.empty')}</div>
          ) : (
            <img
              ref={liveRef}
              className={css.live}
              src={`data:${snapshot.frame.mediaType};base64,${snapshot.frame.data}`}
              alt={t('live.alt')}
              draggable={shareDragArmed}
              data-share-drag={shareDragArmed || undefined}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
              {...pointerHandlers()}
            />
          )}
          {snapshot.frame === undefined || snapshot.activeViewId === undefined ? null : (
            <DiagnosticOverlay
              frame={snapshot.frame}
              viewId={snapshot.activeViewId}
              inspect={snapshot.diagnostic?.latestInspect}
            />
          )}
          {snapshot.diagnostic?.recorder.deepVisible && (
            <div className={css.deepRecordingBanner} role="status">
              {t('live.deepRecording')}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
