import type { BrowserPanelView } from '../domain/protocol.ts'

export interface PanelController {
  open(sessionId: string, view: BrowserPanelView): { ok: boolean; message?: string }
  close(sessionId?: string): void
  attach(sessionId: string, tabId: string, closeTab: () => void, openTab: (view: BrowserPanelView) => void): () => void
  update(sessionId: string, tabId: string, view: BrowserPanelView): void
  subscribe(sessionId: string, listener: (state: { open: boolean; view?: BrowserPanelView }) => void): () => void
  getSnapshot(sessionId: string): { open: boolean; view?: BrowserPanelView }
}

interface MountedTab {
  tabId: string
  view?: BrowserPanelView
  closeTab(): void
  openTab(view: BrowserPanelView): void
  token: object
}

export function createPanelController(openUnattached: (view: BrowserPanelView) => void): PanelController {
  const mountedTabs = new Map<string, Map<string, MountedTab>>()
  const currentTabs = new Map<string, string>()
  const listeners = new Map<string, Set<(state: { open: boolean; view?: BrowserPanelView }) => void>>()
  // useSyncExternalStore compares snapshots by identity, so a session must keep
  // returning the same object until its mount state really changes; a fresh
  // literal per read re-renders forever (React error #185).
  const closedSnapshot: { open: boolean; view?: BrowserPanelView } = Object.freeze({ open: false })
  const snapshots = new Map<string, { open: boolean; view?: BrowserPanelView }>()
  const snapshot = (sessionId: string): { open: boolean; view?: BrowserPanelView } => {
    const mounts = mountedTabs.get(sessionId)
    if (mounts === undefined || mounts.size === 0) return closedSnapshot
    const mounted = mounts.get(currentTabs.get(sessionId) ?? '') ?? mounts.values().next().value
    if (mounted === undefined) return closedSnapshot
    const previous = snapshots.get(sessionId)
    if (previous !== undefined && previous.view === mounted.view) return previous
    const next = Object.freeze({ open: true, view: mounted.view })
    snapshots.set(sessionId, next)
    return next
  }
  const notify = (sessionId: string) => {
    const state = snapshot(sessionId)
    for (const listener of listeners.get(sessionId) ?? []) listener(state)
  }

  return {
    open(sessionId, view) {
      try {
        const mounts = mountedTabs.get(sessionId)
        if (mounts === undefined || mounts.size === 0) openUnattached(view)
        else {
          const mounted = mounts.get(currentTabs.get(sessionId) ?? '') ?? mounts.values().next().value
          mounted?.openTab(view)
        }
        return { ok: true }
      } catch (cause) {
        return { ok: false, message: cause instanceof Error ? cause.message : String(cause) }
      }
    },
    close(sessionId) {
      const targets = sessionId === undefined
        ? [...mountedTabs.keys()]
        : mountedTabs.has(sessionId) ? [sessionId] : []
      for (const mountedSessionId of targets) {
        const mounts = mountedTabs.get(mountedSessionId)
        mountedTabs.delete(mountedSessionId)
        currentTabs.delete(mountedSessionId)
        for (const mounted of mounts?.values() ?? []) mounted.closeTab()
        notify(mountedSessionId)
      }
    },
    attach(sessionId, tabId, closeTab, openTab) {
      const token = {}
      let mounts = mountedTabs.get(sessionId)
      if (mounts === undefined) {
        mounts = new Map()
        mountedTabs.set(sessionId, mounts)
      }
      mounts.set(tabId, { tabId, closeTab, openTab, token })
      currentTabs.set(sessionId, tabId)
      notify(sessionId)
      return () => {
        const current = mountedTabs.get(sessionId)
        if (current?.get(tabId)?.token !== token) return
        current.delete(tabId)
        if (currentTabs.get(sessionId) === tabId) {
          const next = current.keys().next().value
          if (next === undefined) currentTabs.delete(sessionId)
          else currentTabs.set(sessionId, next)
        }
        if (current.size === 0) mountedTabs.delete(sessionId)
        notify(sessionId)
      }
    },
    update(sessionId, tabId, view) {
      const mounted = mountedTabs.get(sessionId)?.get(tabId)
      if (mounted === undefined || mounted.view === view) return
      mounted.view = view
      currentTabs.set(sessionId, tabId)
      notify(sessionId)
    },
    subscribe(sessionId, listener) {
      let sessionListeners = listeners.get(sessionId)
      if (sessionListeners === undefined) {
        sessionListeners = new Set()
        listeners.set(sessionId, sessionListeners)
      }
      sessionListeners.add(listener)
      // No synchronous listener(...) call here: useSyncExternalStore reads the snapshot
      // right after subscribing, and a notify-on-subscribe turns any re-subscribe into an
      // infinite render loop (React error #185) when the subscriber re-renders.
      return () => {
        sessionListeners?.delete(listener)
        if (sessionListeners?.size === 0) {
          listeners.delete(sessionId)
          snapshots.delete(sessionId)
        }
      }
    },
    getSnapshot: snapshot,
  }
}
