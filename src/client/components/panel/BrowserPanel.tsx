import { useCallback, useEffect, useRef, useState } from 'react'
import css from '../../panel.module.css'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {
  BrowserLivePaneSnapshot,
  BrowserLiveViewInput,
  BrowserLiveViewMode,
  BrowserPanelTabInput,
  BrowserSplitViewInput,
  BrowserSplitViewPane,
  BrowserUserInput,
} from '../../../domain/protocol.ts'
import type { PanelController } from '../../panel-controller.ts'
import type { Port } from '../../port.ts'
import { saveLiveViewPreference } from '../../panel-model.ts'
import { calculatePointProjection } from '../../utils/geometry.ts'
import { useBrowserSnapshot } from '../../hooks/useBrowserSnapshot.ts'
import { useSplitResize } from '../../hooks/useSplitResize.ts'
import { useLiveViewport } from '../../hooks/useLiveViewport.ts'
import { usePointerGestures, type LiveIdentity } from '../../hooks/usePointerGestures.ts'
import { useImeProxy } from '../../hooks/useImeProxy.ts'
import type { BrowserTranslate } from '../../locale.ts'
import { TabBar } from '../common/TabBar.tsx'
import { NavigationBar } from '../common/NavigationBar.tsx'
import { ErrorAlert } from '../common/ErrorAlert.tsx'
import { LiveView } from '../views/live/LiveView.tsx'

const BROWSER_TAB_KIND = 'dsh-browser-workbench.browser'

type SessionSlotProps<K extends 'sidebar.right.pane.tab'> = PropsRuntime<K> & {
  sessionId: string
}

export function BrowserPanel({
  sessionId,
  port,
  controller,
  useTabInfo,
  t,
}: SessionSlotProps<'sidebar.right.pane.tab'> & {
  port: Port
  controller: PanelController
  t: BrowserTranslate
}) {
  const { tab } = useTabInfo()
  const onClose = tab.actions.close
  // 右侧面板只服务人：实况画面。agent 向的视图（console/network/debugger…）
  // 是工具能力的重复投影，已整体移除，面板不再承载视图路由。
  const LIVE = 'live' as const

  const reopenLiveTab = () => {
    tab.actions.openTab(BROWSER_TAB_KIND, { params: { view: 'live' } })
  }

  const closeTabRef = useRef(onClose)
  const openTabRef = useRef(reopenLiveTab)
  closeTabRef.current = onClose
  openTabRef.current = reopenLiveTab

  useEffect(
    () => {
      const detach = controller.attach(
        sessionId,
        tab.id,
        () => closeTabRef.current(),
        () => openTabRef.current(),
      )
      return () => {
        detach()
        if (!controller.getSnapshot(sessionId).open) {
          void port.close(sessionId, LIVE).catch(() => {})
        }
      }
    },
    [controller, sessionId, tab.id, port],
  )

  useEffect(() => {
    controller.update(sessionId, tab.id, LIVE)
  }, [controller, sessionId, tab.id])

  const { snapshot, error, setError, clearError } = useBrowserSnapshot(sessionId, LIVE, port)

  const [address, setAddress] = useState('')
  const addressEditingRef = useRef(false)
  const [shareDragArmed, setShareDragArmed] = useState(false)
  const suppressSharedFrameClick = useRef(false)
  const livePanelRef = useRef<HTMLDivElement>(null)
  const browserShellRef = useRef<HTMLDivElement>(null)
  const liveRef = useRef<HTMLImageElement>(null)
  const topLiveRef = useRef<HTMLImageElement>(null)
  const bottomLiveRef = useRef<HTMLImageElement>(null)

  const run = useCallback(async (operation: () => Promise<unknown>, fallback: string): Promise<unknown> => {
    try {
      const result = await operation()
      const output = result as { ok?: boolean; data?: { message?: string } }
      setError(output.ok === false ? output.data?.message ?? fallback : undefined)
      return result
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
      return undefined
    }
  }, [setError])

  const runTabs = useCallback((input: BrowserPanelTabInput) =>
    run(() => port.tabs(sessionId, input), t('errors.tabs')), [port, run, sessionId, t])
  const runLiveView = useCallback((input: BrowserLiveViewInput) =>
    run(() => port.liveView(sessionId, input), t('errors.liveView')), [port, run, sessionId, t])
  const runSplitView = useCallback((input: BrowserSplitViewInput) =>
    run(() => port.splitView(sessionId, input), t('errors.splitView')), [port, run, sessionId, t])
  // 输入端点只在较新的宿主上存在：客户端已升级而宿主没重启时，把 RPC 的原文换成可执行的提示。
  const runInput = useCallback(async (input: BrowserUserInput): Promise<unknown> => {
    try {
      const result = await port.userInput(sessionId, input)
      const output = result as { ok?: boolean; data?: { message?: string } }
      setError(output.ok === false ? output.data?.message ?? t('errors.input') : undefined)
      return result
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause)
      setError(
        message.includes('unknown browser tools endpoint')
          ? t('errors.oldHostInput')
          : message,
      )
      return undefined
    }
  }, [port, sessionId, setError, t])

  const activeTab = snapshot.tabs.find(item => item.viewId === snapshot.activeViewId)
  const splitOrientation = snapshot.splitView?.orientation ?? 'top-bottom'

  const paneSnapshot = (pane: BrowserSplitViewPane): BrowserLivePaneSnapshot | undefined =>
    snapshot.splitView?.panes?.find(item => item.pane === pane)

  // 输入绑定的是「按下那一刻的画面」：坐标、帧序号与 Viewport 代次一起送宿主，画面变了整次输入作废。
  const liveIdentity = (pane?: BrowserSplitViewPane): LiveIdentity | undefined => {
    const target = pane === undefined ? undefined : paneSnapshot(pane)
    const viewId = target?.viewId ?? snapshot.activeViewId
    const frame = target?.frame ?? snapshot.frame
    if (viewId === undefined || frame === undefined) return undefined
    return {
      viewId,
      streamGeneration: frame.streamGeneration,
      frameSequence: frame.sequence,
      viewportGeneration: frame.viewportGeneration,
    }
  }

  const point = (
    clientX: number,
    clientY: number,
    pane?: BrowserSplitViewPane,
    clamp = false,
  ): { x: number; y: number } | undefined => {
    const image = pane === 'top' ? topLiveRef.current : pane === 'bottom' ? bottomLiveRef.current : liveRef.current
    const frame = pane === undefined ? snapshot.frame : paneSnapshot(pane)?.frame
    if (image === null || frame === undefined) return undefined
    return calculatePointProjection(image.getBoundingClientRect(), frame, clientX, clientY, clamp)
  }

  const { splitRatio, splitContainerRef, dividerProps } = useSplitResize(
    snapshot.splitView?.ratio ?? 0.5,
    splitOrientation,
    runSplitView,
    t,
  )

  const { liveCanvasRef, topCanvasRef, bottomCanvasRef } = useLiveViewport(
    sessionId,
    LIVE,
    snapshot,
    splitRatio,
    runLiveView,
    runSplitView,
  )

  const { imeProxyRef, focusImeProxy, sendKey, imeProxyHandlers } = useImeProxy(
    livePanelRef,
    liveIdentity,
    runInput,
    setError,
    t,
  )

  const { livePointerHandlers } = usePointerGestures(
    shareDragArmed,
    point,
    liveIdentity,
    focusImeProxy,
    runInput,
    sendKey,
  )

  useEffect(() => {
    addressEditingRef.current = false
    setAddress(activeTab?.url ?? '')
  }, [snapshot.activeViewId])

  useEffect(() => {
    if (!addressEditingRef.current) setAddress(activeTab?.url ?? '')
  }, [activeTab?.url])

  const switchLiveView = async (mode: BrowserLiveViewMode) => {
    const canvas = liveCanvasRef.current
    const rect = canvas?.getBoundingClientRect()
    const result = (await runLiveView({
      action: mode,
      ...(snapshot.activeViewId === undefined ? {} : { viewId: snapshot.activeViewId }),
      ...(mode === 'adaptive' && rect !== undefined
        ? { width: Math.round(rect.width), height: Math.round(rect.height) }
        : {}),
      notifyAgent: true,
    })) as { ok?: boolean } | undefined
    if (result?.ok === true) saveLiveViewPreference(mode)
  }

  const navigateAddress = async () => {
    if (snapshot.activeViewId === undefined || address.trim() === '') return
    await runTabs({ action: 'navigate', viewId: snapshot.activeViewId, url: address.trim() })
  }

  const onDragStart = (event: React.DragEvent<HTMLImageElement>) => {
    if (!shareDragArmed) return
    const frame = snapshot.frame
    if (frame === undefined) {
      event.preventDefault()
      return
    }
    const transfer = event.dataTransfer
    if (!transfer) return
    try {
      const byteCharacters = atob(frame.data)
      const byteNumbers = new Array(byteCharacters.length)
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i)
      }
      const byteArray = new Uint8Array(byteNumbers)
      const blob = new Blob([byteArray], { type: frame.mediaType })
      const file = new File([blob], `browser-${snapshot.sessionId}-${frame.sequence}.jpg`, {
        type: frame.mediaType,
      })
      transfer.setData('DownloadURL', `${frame.mediaType}:${file.name}:data:${frame.mediaType};base64,${frame.data}`)
      if (transfer.items?.add) {
        transfer.items.add(file)
      }
      transfer.effectAllowed = 'copy'
    } catch {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    suppressSharedFrameClick.current = true
  }

  const onDragEnd = () => {
    setShareDragArmed(false)
    window.setTimeout(() => {
      suppressSharedFrameClick.current = false
    }, 0)
  }

  // 滚轮同样先映射坐标：页面把滚动绑在指针所在元素上，不传坐标就会滚错容器。
  const onWheel = (event: WheelEvent, pane?: BrowserSplitViewPane) => {
    event.preventDefault()
    const target = point(event.clientX, event.clientY, pane)
    const identity = liveIdentity(pane)
    const viewportHeight = pane === undefined ? snapshot.liveView?.height : paneSnapshot(pane)?.liveView.height
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? Math.max(viewportHeight ?? 720, 1) : 1
    if (target === undefined || identity === undefined) return
    void runInput({
      action: 'mouse_wheel',
      ...target,
      ...identity,
      deltaX: event.deltaX * unit,
      deltaY: event.deltaY * unit,
    })
  }

  return (
    <section className={css.panel} data-live={true}>
      <div ref={browserShellRef} className={css.browserShell}>
        <ErrorAlert error={error} onClose={clearError} t={t} />

        {!snapshot.available && (
          <div className={css.connectionRequired} role="status">
            <strong>{t('panel.notStarted.title')}</strong>
            <span>{t('panel.notStarted.description')}</span>
          </div>
        )}

        {snapshot.available && (
          <>
            <TabBar
              tabs={snapshot.tabs}
              t={t}
              onSelectTab={viewId => {
                void runTabs({ action: 'select', viewId, notifyAgent: true })
              }}
              onCloseTab={viewId => {
                void runTabs({ action: 'close', viewId })
              }}
              onNewTab={() => {
                void runTabs({ action: 'new' })
              }}
            />

            <NavigationBar
              activeViewId={snapshot.activeViewId}
              address={address}
              t={t}
              onAddressChange={setAddress}
              onAddressFocus={() => { addressEditingRef.current = true }}
              onAddressBlur={() => {
                addressEditingRef.current = false
                setAddress(activeTab?.url ?? '')
              }}
              onNavigate={() => {
                void navigateAddress()
              }}
              onBack={() => {
                if (snapshot.activeViewId !== undefined) {
                  void runTabs({ action: 'back', viewId: snapshot.activeViewId })
                }
              }}
              onForward={() => {
                if (snapshot.activeViewId !== undefined) {
                  void runTabs({ action: 'forward', viewId: snapshot.activeViewId })
                }
              }}
              onReload={() => {
                if (snapshot.activeViewId !== undefined) {
                  void runTabs({ action: 'reload', viewId: snapshot.activeViewId })
                }
              }}
            />

            <div className={css.browserContent}>
              {snapshot.tabs.length === 0 && (
                <div className={css.message}>{snapshot.message ?? t('panel.noTabs')}</div>
              )}

              {snapshot.activeViewId !== undefined && (
                <LiveView
                  snapshot={snapshot}
                  t={t}
                  shareDragArmed={shareDragArmed}
                  splitRatio={splitRatio}
                  splitOrientation={splitOrientation}
                  livePanelRef={livePanelRef}
                  liveCanvasRef={liveCanvasRef}
                  liveRef={liveRef}
                  topCanvasRef={topCanvasRef}
                  bottomCanvasRef={bottomCanvasRef}
                  topLiveRef={topLiveRef}
                  bottomLiveRef={bottomLiveRef}
                  splitContainerRef={splitContainerRef}
                  imeProxyRef={imeProxyRef}
                  imeProxyHandlers={imeProxyHandlers}
                  pointerHandlers={livePointerHandlers}
                  onWheel={onWheel}
                  dividerProps={dividerProps}
                  onDragStart={onDragStart}
                  onDragEnd={onDragEnd}
                  onFocusPane={pane => {
                    void runSplitView({ action: 'focus', pane, notifyAgent: true })
                  }}
                  onSwitchLiveView={mode => {
                    void switchLiveView(mode)
                  }}
                  onOpenSplitView={orientation => {
                    void runSplitView({ action: 'open', orientation, notifyAgent: true })
                  }}
                  onCloseSplitView={() => {
                    void runSplitView({ action: 'close', notifyAgent: true })
                  }}
                  onToggleSplitOrientation={() => {
                    void runSplitView({
                      action: 'orientation',
                      orientation: splitOrientation === 'left-right' ? 'top-bottom' : 'left-right',
                      notifyAgent: true,
                    })
                  }}
                  onSwapSplitPanes={() => {
                    void runSplitView({ action: 'swap', notifyAgent: true })
                  }}
                  onResetSplitRatio={() => {
                    void runSplitView({ action: 'ratio', ratio: 0.5, notifyAgent: true })
                  }}
                  onToggleShareDrag={() => setShareDragArmed(v => !v)}
                  onClosePanel={onClose}
                />
              )}
            </div>
          </>
        )}
      </div>
    </section>
  )
}
