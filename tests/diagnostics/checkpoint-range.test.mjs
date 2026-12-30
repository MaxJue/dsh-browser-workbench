import assert from 'node:assert/strict'
import test from 'node:test'
import { checkpointDiagnosticRange } from '../../src/diagnostics/diagnostic-range.ts'
import { DebugSessionStore } from '../../src/diagnostics/debug-session-store.ts'
import { EventJournal } from '../../src/diagnostics/event-journal.ts'

function consoleInput(sessionKey, viewId, text) {
  return {
    sessionId: 'session-a',
    sessionKey,
    viewId,
    contextGeneration: 0,
    documentGeneration: 1,
    navigationId: 'nav-a',
    source: 'console',
    level: 'error',
    text,
  }
}

test('checkpoint ranges stay cumulative from the debug session start', () => {
  const sessionKey = 'session-a@1'
  const viewId = 'v1'
  const journal = new EventJournal()
  journal.recordConsole(consoleInput(sessionKey, viewId, 'first error'))
  journal.recordConsole(consoleInput(sessionKey, viewId, 'second error'))

  const debugSessions = new DebugSessionStore()
  debugSessions.start({
    sessionKey,
    dshSessionId: 'session-a',
    viewId,
    contextGeneration: 0,
    documentGeneration: 1,
    navigationId: 'nav-a',
    startedAt: Date.now(),
    startedCursor: { sequence: 0 },
  })

  const session = { key: sessionKey, sessionId: 'session-a', contextGeneration: 0 }
  const view = { viewId }
  const range = checkpointDiagnosticRange(
    session,
    view,
    { action: 'checkpoint', sinceCursor: 1, sinceCheckpointId: 'cp1', untilActionId: 'a1' },
    journal,
    debugSessions,
  )
  assert.deepEqual(range.events.map(event => event.text), ['first error', 'second error'])
  assert.equal(range.range.afterSequence, 0)
})
