// Shared driver for the current DSH Web UI verification scripts.
import { chromium } from 'playwright-core'
import { findBrowserExecutable } from './browser.mjs'

const RELEASE_NOTE_LABELS = ['继续', '知道了', '关闭', 'Continue', 'Got it', 'Close']
const GUIDE_TITLE = /浏览器实况|Browser live view/i
const GUIDE_DESCRIPTION = /查看 Agent|See the browser the agent/i
const BROWSER_PANEL_TITLE = /BrowserWorkbench/
const NOT_STARTED = /浏览器尚未启动|Browser not started/i
const APP_NAME = /DSH BrowserWorkbench|连接现有 Chrome|Connect to existing Chrome/i

export function requireVerifyUrl() {
  const raw = process.env.DSH_VERIFY_URL ?? ''
  const token = process.env.DSH_VERIFY_TOKEN ?? ''
  if (raw === '') {
    console.error('DSH_VERIFY_URL is required (see the sandbox boot log)')
    process.exit(2)
  }
  const url = new URL(raw)
  if (!url.searchParams.has('token') && token !== '') url.searchParams.set('token', token)
  return url.href
}

export function createPageState() {
  const consoleErrors = []
  const pageErrors = []
  return {
    consoleErrors,
    pageErrors,
    attach(page) {
      page.on('console', message => {
        if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 500))
      })
      page.on('pageerror', error => pageErrors.push(String(error?.stack ?? error).slice(0, 900)))
    },
  }
}

export async function launchSandboxPage({ url = requireVerifyUrl() } = {}) {
  const executable = findBrowserExecutable()
  if (executable === undefined) throw new Error('no Chrome/Edge executable found')
  const browser = await chromium.launch({
    executablePath: executable,
    headless: process.env.DSH_VERIFY_HEADED === '1' ? false : true,
    args: ['--no-sandbox', '--disable-gpu', '--no-first-run', '--disable-breakpad'],
  })
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: process.env.DSH_VERIFY_LOCALE ?? 'zh-CN',
  })
  const page = await context.newPage()
  const state = createPageState()
  state.attach(page)
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page.waitForTimeout(3000)
  for (const label of RELEASE_NOTE_LABELS) {
    const button = page.getByRole('button', { name: label, exact: true })
    if (await button.count() > 0) await button.first().click().catch(() => {})
  }
  return {
    browser,
    context,
    page,
    pageUrl: url,
    consoleErrors: state.consoleErrors,
    pageErrors: state.pageErrors,
    async close() {
      await context.close().catch(() => {})
      await browser.close().catch(() => {})
    },
  }
}

export async function ensureRightSidebar(page) {
  const guide = page.getByText(GUIDE_TITLE).first()
  if (await guide.isVisible().catch(() => false)) return
  const open = page.getByRole('button', { name: /打开右侧边栏|Open right sidebar/i })
  if (await open.count() > 0) {
    await open.first().click({ timeout: 5000 }).catch(() => {})
    await page.waitForTimeout(800)
  }
}

export async function openGuideCard(page) {
  await ensureRightSidebar(page)
  const guideTitle = page.getByText(GUIDE_TITLE).first()
  await guideTitle.waitFor({ state: 'visible', timeout: 15_000 })
  await guideTitle.click()
  await page.getByText(BROWSER_PANEL_TITLE).first().waitFor({ state: 'visible', timeout: 15_000 })
  // The host paints the tab before the panel's first snapshot response arrives.
  await page.waitForTimeout(900)
}

export async function openBrowserSettings(page) {
  const account = page.getByRole('button', { name: /账号菜单|Account menu/i })
  if (await account.count() > 0) await account.first().click({ timeout: 5000 }).catch(() => {})
  await page.waitForTimeout(500)
  const settings = page.getByText(/^设置$|^Settings$/).first()
  await settings.waitFor({ state: 'visible', timeout: 10_000 })
  await settings.click()
  await page.getByRole('dialog').waitFor({ state: 'visible', timeout: 15_000 })
  const browserTab = page.getByText(/^浏览器$|^Browser$/).first()
  await browserTab.waitFor({ state: 'visible', timeout: 10_000 })
  await browserTab.click()
  await page.getByText(/DSH BrowserWorkbench/).first().waitFor({ state: 'visible', timeout: 10_000 })
}

export async function waitForLiveImage(page, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const ready = await page.evaluate(() => [...document.querySelectorAll('img')]
      .some(image => image.src.startsWith('data:image/') && image.naturalWidth > 0 && image.naturalHeight > 0))
    if (ready) return true
    await page.waitForTimeout(250)
  }
  return false
}

export function createRpcCapture(page) {
  const state = { sessionId: undefined, rpcRequests: [] }
  page.on('request', request => {
    if (!request.url().includes('/api/browser-tools')) return
    try {
      const body = JSON.parse(request.postData() ?? '{}')
      const endpoint = body?.payload?.endpoint
      if (typeof endpoint === 'string') state.rpcRequests.push(endpoint)
      const sessionId = body?.payload?.payload?.sessionId
      if (typeof sessionId === 'string' && state.sessionId === undefined) state.sessionId = sessionId
    } catch {}
  })
  return state
}

export async function waitForSessionId(state, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (state.sessionId !== undefined) return state.sessionId
    await new Promise(done => setTimeout(done, 200))
  }
  throw new Error('browser panel did not issue an authenticated RPC with a sessionId')
}

export async function browserRpc(page, endpoint, payload) {
  return page.evaluate(async ({ endpoint, payload }) => {
    const response = await fetch('/api/browser-tools', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        type: 'client-request',
        rpcId: crypto.randomUUID(),
        method: 'browser-tools',
        payload: { endpoint, payload },
      }),
    })
    const text = await response.text()
    let body
    try { body = JSON.parse(text) } catch {}
    return { status: response.status, body, text: text.slice(0, 300) }
  }, { endpoint, payload })
}

export function rpcValue(response, label) {
  if (response.status !== 200) {
    throw new Error(`${label} returned HTTP ${response.status}: ${response.text}`)
  }
  if (response.body?.type !== 'server-response' || response.body?.result?.ok !== true) {
    throw new Error(`${label} failed: ${response.text}`)
  }
  return response.body.result.value
}

export function redactVerifyUrl(value) {
  return value.replace(/token=[^&]+/, 'token=***')
}

export { GUIDE_TITLE, GUIDE_DESCRIPTION, BROWSER_PANEL_TITLE, NOT_STARTED, APP_NAME }
