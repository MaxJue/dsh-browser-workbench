import assert from 'node:assert/strict'
import test from 'node:test'
import { CdpContextAdapter } from '../../src/diagnostics/cdp-context-adapter.ts'
import { ContextIdentityRegistry } from '../../src/diagnostics/context-registry.ts'

function makeAdapter() {
  const registry = new ContextIdentityRegistry()
  registry.startSession('session-1', 'session-key', 1)
  const client = {
    send: async () => ({}),
    on() { return this },
    off() { return this },
  }
  const adapter = new CdpContextAdapter(client, registry, {
    sessionId: 'session-1',
    sessionKey: 'session-key',
    viewId: 'v1',
    browserContextGeneration: 1,
    owner: 'external',
  })
  registry.upsertFrame({
    sessionKey: 'session-key',
    viewId: 'v1',
    frameId: 'F1',
    targetId: 'T1',
    mainFrame: true,
    url: 'https://example.test/',
    loaderId: 'L1',
    documentCommitted: true,
  })
  registry.upsertExecutionContext('session-key', {
    executionContextId: 7,
    viewId: 'v1',
    targetId: 'T1',
    frameId: 'F1',
    worldType: 'main',
    attached: true,
    confidence: 'confirmed',
  })
  return { adapter, registry }
}

test('contextForUrl returns a script identity only while its context is attached', () => {
  const { adapter, registry } = makeAdapter()
  const identity = { targetId: 'T1', frameId: 'F1', frameDocumentGeneration: 1, executionContextId: 7, worldType: 'main' }
  adapter.registerScript('https://example.test/app.js', identity)
  assert.deepEqual(adapter.contextForUrl('https://example.test/app.js'), identity)

  registry.upsertFrame({
    sessionKey: 'session-key',
    viewId: 'v1',
    frameId: 'F1',
    targetId: 'T1',
    mainFrame: true,
    url: 'https://example.test/next',
    loaderId: 'L2',
    documentCommitted: true,
  })
  assert.deepEqual(adapter.contextForUrl('https://example.test/app.js'), {})
})
