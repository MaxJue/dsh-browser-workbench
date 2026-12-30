import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ComponentType } from 'react'
import type { ConnectionHandle } from '@deepseek-ai/dsh-client-connection/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-session-status/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { BrowserPanelView } from '../domain/protocol.ts'
import { installAutoReveal } from './auto-reveal-watcher.ts'
import { createPanelController } from './panel-controller.ts'
import { createPort } from './port.ts'
import { BrowserGlyph } from './components/common/BrowserGlyph.tsx'
import { BrowserPanel } from './components/panel/BrowserPanel.tsx'
import { BrowserSettingsSection } from './components/settings/BrowserSettingsSection.tsx'
import { BROWSER_LOCALE_NAMESPACE, en, zh, type BrowserTranslate } from './locale.ts'

const BROWSER_TAB_ID = 'dsh-browser-workbench/browser'
const BROWSER_TAB_KIND = 'dsh-browser-workbench.browser'
interface CompatibleSidebarRightTab {
  id: string
  kind: string
}

interface CompatibleSidebarRight {
  openTab(kind: string, options?: { params?: BrowserTabParams }): void
  close(tabId: string): void
  active(): CompatibleSidebarRightTab | undefined
  /** DSH 0.4+: whether the right column is expanded; absent on older hosts. */
  isExpanded?(): boolean
  /** DSH 0.4+: the on-screen Session; absent on older hosts. */
  mounted?: { getSnapshot(): string | undefined }
}

/**
 * 右侧栏「开始」页上的入口卡。
 *
 * 宿主只在这里收 `title()`/`description()`（都是惰性文本）和可选图标组件，点击后按
 * `kind` 打开对应的标签页，所以面板的入口完全由这段声明决定。
 */
interface CompatibleSidebarRightGuideEntry {
  id: string
  order?: number
  title(): string
  description?(): string
  icon?: ComponentType<{ size?: number; className?: string }>
}

interface CompatibleSidebarRightTabs {
  register(definition: {
    id: string
    kind: string
    priority?: 'extension' | 'builtin' | 'fallback'
    title(address: string): string
    guide?: CompatibleSidebarRightGuideEntry[]
  }): () => void
}

interface CompatibleSlotRegistry {
  register(options: object, component: unknown): () => void
  inject(name: string, callback: () => (() => void) | Iterable<() => void>): () => void
}

interface CompatibleLocale {
  bind(namespace: string): BrowserTranslate
  register(namespace: string, dictionaries: { zh: Record<string, string>; en: Record<string, string> }): () => void
}

export type BrowserClientContext = ClientContext & {
  connection: ConnectionHandle
  sidebarRight: CompatibleSidebarRight
  sidebarRightTabs: CompatibleSidebarRightTabs
  slots: CompatibleSlotRegistry
  locale: CompatibleLocale
}

export interface BrowserTabParams {
  view?: BrowserPanelView
}

declare module '@deepseek-ai/dsh-client-ui-sidebar-right/client' {
  interface SidebarRightTabParamsMap {
    'dsh-browser-workbench.browser': BrowserTabParams
  }
}

export const inject = [
  'slots',
  'connection',
  'sidebarRight',
  'sidebarRightTabs',
  'uiSession',
  'uiSession:sessionStatus',
  'locale',
]

export function apply(ctx: BrowserClientContext): void {
  const t = ctx.locale.bind(BROWSER_LOCALE_NAMESPACE)
  ctx.effect(
    () => ctx.locale.register(BROWSER_LOCALE_NAMESPACE, { zh, en }),
    'browser scope dictionaries',
  )
  // BrowserWorkbench 的所有面板动作共用 Connection 已认证的精确 /api/browser-tools 路由。
  const port = createPort(ctx.connection)
  const controller = createPanelController(view => ctx.sidebarRight.openTab(BROWSER_TAB_KIND, { params: { view } }))

  // Agent 一用浏览器就展开右侧面板：只在回答进行中、出现还没看过的页面内容时打开；
  // 用户亲手关掉后本轮余下时间不再打扰，下一轮重新获得一次机会。
  ctx.effect(
    () =>
      installAutoReveal({
        sessions: {
          current: () => {
            const binding = ctx.uiSession.adapter.current.getSnapshot()
            return binding.key === undefined ? undefined : String(binding.key)
          },
          subscribe: listener => {
            const stopCurrent = ctx.uiSession.adapter.current.subscribe(listener)
            const stopStatus = ctx.uiSession.sessionStatus.subscribe(listener)
            return () => {
              stopCurrent()
              stopStatus()
            }
          },
          running: sessionId => ctx.uiSession.sessionStatus.getSnapshot().get(sessionId as never)?.running,
        },
        controller,
        probe: sessionId => port.activity(sessionId),
        view: 'live',
        panelVisible: sessionId => {
          // DSH 0.4 keeps the right sidebar's tab bodies mounted after the column is
          // collapsed, so the controller still reports the panel as open. Ask the
          // host whether the browser tab is actually on screen instead.
          if (typeof ctx.sidebarRight.isExpanded !== 'function') return undefined
          if (ctx.sidebarRight.mounted !== undefined
            && ctx.sidebarRight.mounted.getSnapshot() !== sessionId) return false
          return ctx.sidebarRight.isExpanded()
            && ctx.sidebarRight.active()?.kind === BROWSER_TAB_KIND
        },
      }),
    'browser scope auto reveal',
  )

  ctx.effect(
    () =>
      ctx.sidebarRightTabs.register({
        id: BROWSER_TAB_ID,
        kind: BROWSER_TAB_KIND,
        priority: 'extension',
        title: () => t('brand'),
        // 输入框下方不再有入口，右侧栏「开始」页的这张卡是面板唯一的显式入口。
        guide: [
          {
            id: 'live',
            order: 20,
            title: () => t('guide.title'),
            description: () => t('guide.description'),
            icon: BrowserGlyph,
          },
        ],
      }),
    'browser scope tab type',
  )

  ctx.effect(
    () =>
      ctx.slots.inject('sidebar.right.pane.tab', () =>
        ctx.slots.register(
          {
            name: 'sidebar.right.pane.tab',
            key: BROWSER_TAB_ID,
            locale: BROWSER_LOCALE_NAMESPACE,
            inject: () => ({ port, controller }),
          },
          BrowserPanel,
        ),
      ),
    'browser scope tab body',
  )

  // 绑定入口统一放在 DSH 设置页，输入框下方不再出现浏览器选择控件。
  // 注册模式通过宿主 configEditor 写回 Profile 补丁；服务缺失时该分区降级为只读说明。
  ctx.effect(
    () =>
      ctx.slots.inject('settings.section', () =>
        ctx.slots.register(
          {
            name: 'settings.section',
            id: 'browser',
            order: 60,
            locale: BROWSER_LOCALE_NAMESPACE,
            label: () => t('settings.label'),
            inject: () => ({ port }),
          },
          BrowserSettingsSection,
        ),
      ),
    'browser scope settings section',
  )

  ctx.effect(() => () => controller.close(), 'browser scope panel cleanup')
}
