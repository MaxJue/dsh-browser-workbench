import type { BrowserContext } from 'playwright-core'
import { fail } from '../domain/errors.ts'
import type { SessionState } from '../domain/types.ts'

/** Put a session back into a retryable disconnected state after a failed switch or restart. */
export function resetSessionProvider(session: SessionState): void {
  session.providerBinding = { kind: 'disconnected' }
  session.provider = 'disconnected'
  session.providerEndpoint = undefined
  session.providerBrowser = undefined
  session.persistentProfile = undefined
  session.loadedExtensions = []
  session.loadedExtensionIds = new Set()
  session.openingExtensionPopup = undefined
  session.extensionPopup = undefined
  session.activeViewId = ''
  session.splitView.enabled = false
  session.splitView.topViewId = undefined
  session.splitView.bottomViewId = undefined
  session.splitView.changedAt = Date.now()
}

export function providerState(session: SessionState) {
  return {
    active: session.provider,
    ...(session.providerEndpoint === undefined ? {} : { endpoint: session.providerEndpoint }),
    ...(session.persistentProfile === undefined ? {} : { persistentProfile: session.persistentProfile }),
    providers: [
      { provider: 'disconnected', isolation: 'none', connected: session.provider === 'disconnected' },
      { provider: 'managed', isolation: 'per-session', connected: session.provider === 'managed' },
      { provider: 'external-cdp', isolation: 'external-browser', connected: session.provider === 'external-cdp' },
    ],
  } as const
}

export function sessionContext(session: SessionState, sharedContext: BrowserContext | undefined): BrowserContext {
  if (session.providerBinding.kind === 'disconnected') {
    fail('BROWSER_NOT_CONNECTED', '浏览器尚未启动：调用浏览器工具会自动启动本 Session 独立的浏览器，也可以在 Provider 面板手动启动或连接现有 Chrome')
  }
  if (session.providerBinding.kind === 'shared-persistent') {
    if (sharedContext === undefined) fail('PROVIDER_UNAVAILABLE', 'shared persistent browser context is not available')
    return sharedContext
  }
  return session.providerBinding.context
}
