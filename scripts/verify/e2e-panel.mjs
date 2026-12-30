// Panel verification against the current live-only BrowserWorkbench UI.
//
// The panel itself has no "start browser" button by design; a browser starts
// when a browser tool is called. This harness starts one through the same
// authenticated /api/browser-tools RPC the panel uses, then drives the real
// Web UI for the remaining checks (live frame, address bar, display mode).
//
//   DSH_VERIFY_URL=... node --experimental-transform-types scripts/verify/e2e-panel.mjs
//
// Env: DSH_VERIFY_URL (may carry the token), optional DSH_VERIFY_TOKEN
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { startFixtureServer } from './fixtures.mjs'
import {
  launchSandboxPage,
  openGuideCard,
  createRpcCapture,
  waitForSessionId,
  waitForLiveImage,
  browserRpc,
  rpcValue,
  redactVerifyUrl,
  BROWSER_PANEL_TITLE,
} from './ui-sandbox.mjs'

const root = resolve(import.meta.dirname, '..', '..')
const reportDir = join(root, '.sandbox', 'reports')
const artifactRoot = join(root, '.sandbox', 'artifacts')
await mkdir(reportDir, { recursive: true })
await mkdir(artifactRoot, { recursive: true })

const results = []
const startedAt = Date.now()
const record = (name, status, detail) => {
  results.push({ name, status, ms: Date.now() - startedAt, detail })
  console.log(`${status === 'PASS' ? 'PASS' : 'FAIL'} ${name}${detail === undefined ? '' : ` :: ${detail}`}`)
}
const check = (name, condition, detail) => record(name, condition ? 'PASS' : 'FAIL', detail)

const sleep = ms => new Promise(done => setTimeout(done, ms))
const waitUntil = async (predicate, timeoutMs, label) => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await predicate()) return true
    await sleep(250)
  }
  throw new Error(`timed out waiting for ${label}`)
}

const fixture = await startFixtureServer()
const session = await launchSandboxPage()
try {
  const { page, consoleErrors, pageErrors } = session
  const capture = createRpcCapture(page)
  await openGuideCard(page)
  const panelText = await page.evaluate(() => document.body.innerText)
  check('right-sidebar guide card opens BrowserWorkbench panel', BROWSER_PANEL_TITLE.test(panelText))

  const sessionId = await waitForSessionId(capture)
  check('panel issued an authenticated session RPC', typeof sessionId === 'string' && sessionId !== '', sessionId)

  const opened = rpcValue(await browserRpc(page, 'tabs', { sessionId, action: 'new' }), 'tabs new')
  check('authenticated panel tab RPC creates a browser tab', opened.ok === true && typeof opened.viewId === 'string', JSON.stringify(opened).slice(0, 200))

  const liveReady = await waitForLiveImage(page, 30_000)
  check('live frame renders in the panel', liveReady)

  const address = page.getByRole('textbox', { name: /浏览器地址|Browser address/i }).first()
  await address.waitFor({ state: 'visible', timeout: 10_000 })
  await address.fill(`${fixture.base}/second.html`)
  await address.press('Enter')
  await waitUntil(async () => {
    const value = rpcValue(await browserRpc(page, 'snapshot', { sessionId, view: 'live' }), 'snapshot')
    return value?.tabs?.some(tab => tab.active === true && String(tab.url).endsWith('/second.html') && tab.title === 'Second Page')
  }, 20_000, 'fixture navigation through the address bar')
  check('address bar navigates the active panel tab', true)
  await page.getByText('Second Page', { exact: true }).first().waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {})

  const controls = page.locator('summary').filter({ hasText: /实况控制|Live controls/ }).first()
  await controls.click()
  const standardButton = page.getByRole('button', { name: /切换为标准显示|Switch to standard display/i }).first()
  await standardButton.waitFor({ state: 'visible', timeout: 10_000 })
  await standardButton.click()
  await waitUntil(async () => (await standardButton.getAttribute('data-selected')) !== null, 10_000, 'standard display selection')
  const snapshot = rpcValue(await browserRpc(page, 'snapshot', { sessionId, view: 'live' }), 'snapshot')
  check('live display mode switch reaches the host', snapshot?.liveView?.mode === 'standard', JSON.stringify(snapshot?.liveView ?? null).slice(0, 200))
  check('no client console errors', consoleErrors.length === 0, JSON.stringify(consoleErrors.slice(0, 3)).slice(0, 400))
  check('no client page errors', pageErrors.length === 0, JSON.stringify(pageErrors.slice(0, 3)).slice(0, 400))

  await browserRpc(page, 'provider', { sessionId, action: 'disconnect' }).catch(() => {})
} catch (error) {
  record('panel verification', 'FAIL', String(error?.stack ?? error).slice(0, 800))
} finally {
  await session.close()
  await fixture.close()
}

const failed = results.filter(item => item.status === 'FAIL').length
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const report = {
  generatedAt: new Date().toISOString(),
  pageUrl: redactVerifyUrl(session.pageUrl),
  total: results.length,
  passed: results.length - failed,
  failed,
  results,
}
await writeFile(join(reportDir, `panel-${stamp}.json`), `${JSON.stringify(report, null, 2)}\n`, 'utf8')
await writeFile(join(reportDir, `panel-${stamp}.md`), [
  `# Panel verification (${stamp})`,
  '',
  `- page: ${report.pageUrl}`,
  `- checks: ${report.total} · failed: ${failed}`,
  '',
  '| # | check | status | detail |',
  '| --- | --- | --- | --- |',
  ...results.map((item, index) => `| ${index + 1} | ${item.name} | ${item.status} | ${String(item.detail ?? '').replace(/\|/g, '\\|').slice(0, 160)} |`),
  '',
].join('\n'))
console.log(`\n${report.passed}/${report.total} panel checks passed, ${failed} failed`)
process.exitCode = failed === 0 ? 0 : 1
