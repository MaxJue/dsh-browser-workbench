// Instance-level verification: loads the sandboxed DSH Web UI that mounts
// dsh-browser-workbench and checks that the client bundle registers its
// right-sidebar guide card, browser panel, settings section and localized copy.
//
//   DSH_VERIFY_URL=... node --experimental-transform-types scripts/verify/e2e-instance.mjs
//
// Env: DSH_VERIFY_URL (may carry the token), optional DSH_VERIFY_TOKEN
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import {
  launchSandboxPage,
  openGuideCard,
  openBrowserSettings,
  ensureRightSidebar,
  GUIDE_TITLE,
  NOT_STARTED,
  BROWSER_PANEL_TITLE,
  redactVerifyUrl,
} from './ui-sandbox.mjs'

const root = resolve(import.meta.dirname, '..', '..')
const reportDir = join(root, '.sandbox', 'reports')
await mkdir(reportDir, { recursive: true })

const results = []
const startedAt = Date.now()
const record = (name, status, detail) => {
  results.push({ name, status, ms: Date.now() - startedAt, detail })
  console.log(`${status === 'PASS' ? 'PASS' : 'FAIL'} ${name}${detail === undefined ? '' : ` :: ${detail}`}`)
}
const check = (name, condition, detail) => record(name, condition ? 'PASS' : 'FAIL', detail)

const session = await launchSandboxPage()
let lang = ''
try {
  const { page, consoleErrors, pageErrors } = session
  const boot = await page.evaluate(() => typeof window.__DSH_BOOT__ === 'object' && window.__DSH_BOOT__ !== null)
  check('DSH Web boot data is present', boot === true)

  const styles = await page.evaluate(() => [...document.querySelectorAll('style[data-plugin="dsh-browser-workbench"]')]
    .map(node => node.getAttribute('data-plugin-css') ?? ''))
  check('client bundle injected plugin styles', styles.length > 0, styles.join(', '))

  lang = await page.evaluate(() => document.documentElement.lang)
  const zh = lang.toLowerCase().startsWith('zh')
  const expectedGuide = zh ? '浏览器实况' : 'Browser live view'
  const expectedNotStarted = zh ? '浏览器尚未启动' : 'Browser not started'

  await ensureRightSidebar(page)
  await page.getByText(GUIDE_TITLE).first().waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {})
  const guideTitleVisible = await page.getByText(GUIDE_TITLE).first().isVisible().catch(() => false)
  check('right-sidebar guide card is present', guideTitleVisible)
  check('guide copy follows active locale', await page.getByText(expectedGuide, { exact: true }).count() > 0, `${lang} -> ${expectedGuide}`)

  await openGuideCard(page)
  const panelText = await page.evaluate(() => document.body.innerText)
  const readyState = zh
    ? ['新标签页', '实况控制']
    : ['New tab', 'Live controls']
  check('right-sidebar guide card opens BrowserWorkbench', BROWSER_PANEL_TITLE.test(panelText))
  check(
    'panel renders localized state',
    (NOT_STARTED.test(panelText) && panelText.includes(expectedNotStarted)) || readyState.some(text => panelText.includes(text)),
    zh ? '浏览器尚未启动 / 新标签页 / 实况控制' : 'Browser not started / New tab / Live controls',
  )

  await openBrowserSettings(page)
  const dialogText = await page.evaluate(() => [...document.querySelectorAll('[role="dialog"]')]
    .map(node => node.innerText).join(' ').replace(/\s+/g, ' '))
  check(
    'settings browser section renders binding cards',
    dialogText.includes('DSH BrowserWorkbench')
      && /连接现有 Chrome|Connect to existing Chrome/.test(dialogText)
      && /自动启动|automatic/.test(dialogText),
  )
  check(
    'settings browser section shows session usage',
    /浏览器会话|Browser sessions/.test(dialogText) && /暂无|None|个会话正在使用|sessions in use/.test(dialogText),
  )
  check('no client console errors', consoleErrors.length === 0, JSON.stringify(consoleErrors.slice(0, 3)).slice(0, 400))
  check('no client page errors', pageErrors.length === 0, JSON.stringify(pageErrors.slice(0, 3)).slice(0, 400))
} catch (error) {
  record('instance verification', 'FAIL', String(error?.stack ?? error).slice(0, 800))
} finally {
  await session.close()
}

const failed = results.filter(item => item.status === 'FAIL').length
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const report = {
  generatedAt: new Date().toISOString(),
  pageUrl: redactVerifyUrl(session.pageUrl),
  locale: lang,
  total: results.length,
  passed: results.length - failed,
  failed,
  results,
}
await writeFile(join(reportDir, `instance-${stamp}.json`), `${JSON.stringify(report, null, 2)}\n`, 'utf8')
await writeFile(join(reportDir, `instance-${stamp}.md`), [
  `# Instance verification (${stamp})`,
  '',
  `- page: ${report.pageUrl}`,
  `- locale: ${lang || 'unknown'}`,
  `- checks: ${report.total} · failed: ${failed}`,
  '',
  '| # | check | status | detail |',
  '| --- | --- | --- | --- |',
  ...results.map((item, index) => `| ${index + 1} | ${item.name} | ${item.status} | ${String(item.detail ?? '').replace(/\|/g, '\\|').slice(0, 160)} |`),
  '',
].join('\n'))
console.log(`\n${report.passed}/${report.total} instance checks passed, ${failed} failed`)
process.exitCode = failed === 0 ? 0 : 1
