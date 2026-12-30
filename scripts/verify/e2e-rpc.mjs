// RPC boundary verification against the sandboxed DSH instance.
//
// Checks the /api/browser-tools trust boundary over plain HTTP: token
// exchange, httpOnly auth cookie, anonymous and tampered-cookie rejection, the
// Connection RPC envelope contract, and an authenticated round trip through
// controller_overview / controller_status.
//
//   DSH_VERIFY_URL=... node --experimental-transform-types scripts/verify/e2e-rpc.mjs
//
// Env: DSH_VERIFY_URL (may carry the token), optional DSH_VERIFY_TOKEN
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { requireVerifyUrl, redactVerifyUrl } from './ui-sandbox.mjs'

const root = resolve(import.meta.dirname, '..', '..')
const reportDir = join(root, '.sandbox', 'reports')
await mkdir(reportDir, { recursive: true })

const pageUrl = requireVerifyUrl()
const origin = new URL(pageUrl).origin
const apiUrl = `${origin}/api/browser-tools`

const results = []
const startedAt = Date.now()
const record = (name, status, detail) => {
  results.push({ name, status, ms: Date.now() - startedAt, detail })
  console.log(`${status === 'PASS' ? 'PASS' : 'FAIL'} ${name}${detail === undefined ? '' : ` :: ${detail}`}`)
}
const check = (name, condition, detail) => record(name, condition ? 'PASS' : 'FAIL', detail)

const post = async (body, cookie) => {
  const headers = { 'content-type': 'application/json' }
  if (cookie !== undefined) headers.cookie = cookie
  const response = await fetch(apiUrl, {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
  const text = (await response.text()).slice(0, 1000)
  let parsed
  try { parsed = JSON.parse(text) } catch {}
  return { status: response.status, text, parsed }
}

const envelope = (endpoint, payload, rpcId = `verify-${endpoint}`) => ({
  type: 'client-request',
  rpcId,
  method: 'browser-tools',
  payload: { endpoint, payload },
})

let overview
{
  const anonymous = await fetch(`${origin}/`, { redirect: 'manual' })
  check('the UI is not readable without a token', anonymous.status === 401, String(anonymous.status))

  const wrongToken = await fetch(`${origin}/?token=not-a-real-token`, { redirect: 'manual' })
  check('a wrong token is rejected', wrongToken.status === 401, String(wrongToken.status))

  const landing = await fetch(pageUrl, { redirect: 'manual' })
  const setCookie = landing.headers.getSetCookie?.() ?? []
  const cookieHeader = setCookie.map(value => value.split(';')[0]).join('; ')
  check('a valid token issues the auth cookie', landing.status === 303 && /dsh-auth-/.test(cookieHeader), `${landing.status} · ${cookieHeader.split('=')[0] || 'no cookie'}`)

  const anonymousCall = await post(envelope('controller_overview', {}))
  check('anonymous RPC calls are refused', anonymousCall.status === 401, `${anonymousCall.status} ${anonymousCall.text}`)

  const garbage = await post('not json at all', cookieHeader)
  check('malformed bodies are refused before dispatch', garbage.status === 400 && /body is not JSON/.test(garbage.text), `${garbage.status} ${garbage.text.slice(0, 160)}`)

  const invalidEnvelope = await post({ endpoint: 'controller_overview', payload: {} }, cookieHeader)
  check('the RPC route only accepts Connection envelopes', invalidEnvelope.status === 400 && /invalid Connection RPC envelope/.test(invalidEnvelope.text), `${invalidEnvelope.status} ${invalidEnvelope.text.slice(0, 160)}`)

  const tampered = cookieHeader.replace(/=.*/, '=v1.tampered.signature')
  const tamperedCall = await post(envelope('controller_overview', {}), tampered)
  check('a tampered cookie is refused', tamperedCall.status === 401, `${tamperedCall.status} ${tamperedCall.text}`)

  const unknown = await fetch(`${origin}/api/not-a-route`, { headers: { cookie: cookieHeader } })
  check('unknown API routes 404 instead of leaking the RPC handler', unknown.status === 404, String(unknown.status))

  const authenticatedUi = await fetch(`${origin}/`, { headers: { cookie: cookieHeader }, redirect: 'manual' })
  const html = authenticatedUi.status === 200 ? await authenticatedUi.text() : ''
  check('the auth cookie alone grants the UI', authenticatedUi.status === 200 && html.includes('__DSH_BOOT__'), `${authenticatedUi.status} · ${html.length} bytes`)
  check('the auth cookie is httpOnly', setCookie.some(value => /HttpOnly/i.test(value)), String(setCookie.length > 0))

  const overviewCall = await post(envelope('controller_overview', {}), cookieHeader)
  const overviewResult = overviewCall.parsed?.result
  overview = overviewResult?.ok === true ? overviewResult.value : undefined
  check(
    'an authenticated Connection envelope reaches the dispatcher',
    overviewCall.status === 200
      && overviewCall.parsed?.type === 'server-response'
      && overviewResult?.ok === true
      && typeof overview?.registrationMode === 'string',
    `${overviewCall.status} · ${String(overview?.registrationMode ?? '')}`,
  )
  check(
    'controller_overview exposes the binding overview',
    typeof overview?.configuredMode === 'string'
      && typeof overview?.configurable === 'boolean'
      && Array.isArray(overview?.sessions),
    JSON.stringify(overview).slice(0, 240),
  )
  check(
    'global registration reports the runtime session count',
    overview?.registrationMode !== 'global' || Number.isInteger(overview?.activeSessionCount),
    String(overview?.activeSessionCount),
  )

  const statusCall = await post(envelope('controller_status', { sessionId: 'verify-rpc' }), cookieHeader)
  const statusResult = statusCall.parsed?.result
  check(
    'session-bound controller_status succeeds over the same route',
    statusCall.status === 200 && statusResult?.ok === true && typeof statusResult?.value?.status === 'string',
    JSON.stringify(statusResult?.value ?? statusResult?.error ?? null).slice(0, 200),
  )
}

const failed = results.filter(item => item.status === 'FAIL').length
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
await writeFile(join(reportDir, `rpc-${stamp}.json`), JSON.stringify({ stamp, origin, total: results.length, failed, results }, null, 2))
await writeFile(join(reportDir, `rpc-${stamp}.md`), [
  `# RPC verification (${stamp})`,
  '',
  `- page: ${redactVerifyUrl(pageUrl)}`,
  `- checks: ${results.length} · failed: ${failed}`,
  '',
  '| # | check | status | detail |',
  '| --- | --- | --- | --- |',
  ...results.map((item, index) => `| ${index + 1} | ${item.name} | ${item.status} | ${String(item.detail ?? '').replace(/\|/g, '\\|').slice(0, 160)} |`),
  '',
].join('\n'))
console.log(`\n${results.length - failed}/${results.length} RPC checks passed, ${failed} failed`)
process.exitCode = failed === 0 ? 0 : 1
