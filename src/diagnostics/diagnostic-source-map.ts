import { createHash } from 'node:crypto'
import type { BrowserContext } from 'playwright-core'
import { assertUrlAllowed, redactUrl } from '../domain/policy.ts'
import type { ResolvedConfig, SessionState, ViewState } from '../domain/types.ts'
import type { CdpState } from '../cdp/cdp-state.ts'
import { rawCdp, string } from '../cdp/cdp-raw.ts'
import type { ArtifactStore } from '../provider/artifact-store.ts'
import type { BuildRegistry } from './build-registry.ts'
import type { ConsoleJournalEvent } from './event-journal.ts'
import { parseGeneratedLocation, resolveSourceMap } from './source-map-resolver.ts'

export interface DiagnosticSourceMapDependencies {
  config: ResolvedConfig
  artifacts: ArtifactStore
  builds: BuildRegistry
  ensureDebugger: (session: SessionState, view: ViewState) => Promise<CdpState>
  sessionContext: (session: SessionState) => BrowserContext
}

export async function resolveDiagnosticSourceMap(
  dependencies: DiagnosticSourceMapDependencies,
  session: SessionState,
  view: ViewState,
  error: ConsoleJournalEvent,
) {
  if (error.documentGeneration !== view.documentGeneration || error.navigationId !== view.navigationId) {
    return {
      schemaVersion: 2 as const,
      confidence: 'unavailable' as const,
      errorEventId: error.eventId,
      errorFingerprint: error.fingerprint,
      reason: 'runtime error belongs to a different document or navigation; the current build cannot safely reinterpret it',
    }
  }
  const generated = parseGeneratedLocation(error.stack)
  if (generated === undefined) return { confidence: 'unavailable' as const, reason: 'error stack has no generated script location' }
  const state = await dependencies.ensureDebugger(session, view)
  const selected = dependencies.builds.selectScript(session.key, {
    viewId: view.viewId,
    documentGeneration: error.documentGeneration,
    url: generated.url,
    line: generated.line,
    ...(error.targetId === undefined ? {} : { targetId: error.targetId }),
    ...(error.frameId === undefined ? {} : { frameId: error.frameId }),
  })
  if (selected.status === 'ambiguous') return { confidence: 'unavailable' as const, generated, reason: 'ambiguous-build: more than one active script matches the error identity and generated location' }
  const script = selected.script === undefined ? undefined : state.scripts.get(selected.script.scriptId)
  if (script === undefined) return { confidence: 'unavailable' as const, generated, reason: 'generated script is not available in the current debugger session' }
  const client = rawCdp(state.session)
  const result = await client.send('Debugger.getScriptSource', { scriptId: script.scriptId })
  const source = string(result.scriptSource)
  const sourceMapMatch = /[#@]\s*sourceMappingURL\s*=\s*(\S+)\s*$/m.exec(source)
  const sourceMapReference = sourceMapMatch?.[1]
  if (sourceMapReference === undefined) return { confidence: 'unavailable' as const, generated, reason: 'generated script does not declare sourceMappingURL' }
  let sourceMapUrl: string
  let data: Buffer
  if (sourceMapReference.startsWith('data:')) {
    sourceMapUrl = `${generated.url}#inline-source-map`
    const match = /^data:([^,]*?),(.*)$/s.exec(sourceMapReference)
    if (match === null) return { confidence: 'unavailable' as const, generated, reason: 'inline source map URL is invalid' }
    data = /;base64(?:;|$)/i.test(match[1] ?? '') ? Buffer.from(match[2] ?? '', 'base64') : Buffer.from(decodeURIComponent(match[2] ?? ''))
  } else {
    const allowed = assertUrlAllowed(dependencies.config, new URL(sourceMapReference, script.url).href)
    sourceMapUrl = allowed.href
    const response = await dependencies.sessionContext(session).request.get(allowed.href, { failOnStatusCode: false })
    if (!response.ok()) return { confidence: 'unavailable' as const, generated, sourceMapUrl: redactUrl(sourceMapUrl), reason: `source map request failed with HTTP ${response.status()}` }
    data = await response.body()
  }
  if (data.byteLength > dependencies.config.maxArtifactBytes) {
    return { confidence: 'unavailable' as const, generated, sourceMapUrl: redactUrl(sourceMapUrl), reason: 'source map exceeds the configured artifact size limit' }
  }
  let sourceMap: unknown
  try {
    sourceMap = JSON.parse(data.toString('utf8'))
  } catch {
    return { confidence: 'unavailable' as const, generated, sourceMapUrl: redactUrl(sourceMapUrl), reason: 'source map is not valid JSON' }
  }
  const generatedContentSha256 = createHash('sha256').update(source).digest('hex')
  const build = dependencies.builds.bindSource(session.key, script.scriptId, { source, sourceMapUrl, sourceMap })
  const registered = dependencies.builds.script(session.key, script.scriptId)
  Object.assign(script, {
    buildId: build.buildId,
    ...(registered?.scriptSha256 === undefined ? {} : { scriptSha256: registered.scriptSha256 }),
    ...(registered?.sourceMapSha256 === undefined ? {} : { sourceMapSha256: registered.sourceMapSha256 }),
  })
  const resolution = resolveSourceMap(generated, sourceMapUrl, sourceMap, {
    documentUrl: redactUrl(view.page.url()),
    generatedContentSha256,
    buildId: build.buildId,
  })
  return {
    errorEventId: error.eventId,
    errorFingerprint: error.fingerprint,
    ...resolution,
    ...(resolution.workspace === undefined ? {} : {
      workspaceCandidate: {
        ...resolution.workspace,
        buildId: build.buildId,
        reasons: ['generated location matched one active Script Identity', 'Script content and Source Map hashes matched this Build Identity'],
      },
    }),
    ...(resolution.sourceMapUrl === undefined ? {} : { sourceMapUrl: redactUrl(resolution.sourceMapUrl) }),
  }
}
