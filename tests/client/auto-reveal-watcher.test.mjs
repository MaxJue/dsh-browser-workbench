import assert from 'node:assert/strict'
import test from 'node:test'
import { installAutoReveal } from '../../src/client/auto-reveal-watcher.ts'
import { createPanelController } from '../../src/client/panel-controller.ts'

const page = { available: true, tabCount: 1, activeViewId: 'view-a', activeUrl: 'https://example.com' }

function createSessions(sessionId = 'session-a') {
  let current = sessionId
  const running = new Map()
  const listeners = new Set()
  return {
    source: {
      current: () => current,
      subscribe: listener => {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      },
      running: id => running.get(id),
    },
    setRunning(value) {
      running.set(current, value)
      for (const listener of listeners) listener()
    },
    switchTo(next) {
      current = next
      for (const listener of listeners) listener()
    },
    notify() {
      for (const listener of listeners) listener()
    },
  }
}

function createTimer() {
  let task
  let stopped = 0
  return {
    timer: {
      repeat(next) {
        task = next
        return () => { stopped += 1; task = undefined }
      },
    },
    /** 手动跑一轮轮询，并等 tick 的异步探测落定。 */
    async flush() {
      if (task === undefined) throw new Error('no polling timer is running')
      task()
      await new Promise(resolve => setImmediate(resolve))
      await new Promise(resolve => setImmediate(resolve))
    },
    get polling() { return task !== undefined },
    get stopped() { return stopped },
  }
}

function createHarness({ sessionId = 'session-a', activity = page, probe, panelVisible } = {}) {
  const opened = []
  const attached = []
  const controller = createPanelController(view => opened.push(view))
  const sessions = createSessions(sessionId)
  const clock = createTimer()
  const probes = []
  const dispose = installAutoReveal({
    sessions: sessions.source,
    controller,
    probe: async id => {
      probes.push(id)
      if (probe !== undefined) return probe(id, probes.length)
      return activity
    },
    view: 'live',
    panelVisible,
    timer: clock.timer,
  })
  const mount = (openTab = view => attached.push(view)) =>
    controller.attach(sessionId, 'tab-a', () => {}, openTab)
  return { controller, sessions, clock, opened, attached, probes, dispose, mount }
}

test('auto reveal opens the live panel for new content during a running turn', async () => {
  const harness = createHarness()
  try {
    // 没有回答进行中时不轮询，也不打开面板。
    assert.equal(harness.clock.polling, false)
    harness.sessions.setRunning(true)
    assert.equal(harness.clock.polling, true)

    await harness.clock.flush()
    assert.deepEqual(harness.probes, ['session-a'])
    assert.deepEqual(harness.opened, ['live'])
    assert.equal(harness.clock.polling, true, 'the watcher stays armed while the turn is running')

    // 面板挂载并显示后仍未运行结束：不再探测，但保留定时器以便发现侧栏被收起。
    harness.controller.attach('session-a', 'tab-a', () => {}, () => {})
    await harness.clock.flush()
    assert.deepEqual(harness.probes, ['session-a'])
  } finally {
    harness.dispose()
  }
})

test('auto reveal stays quiet without a running turn or with the panel already open', async () => {
  const idle = createHarness()
  try {
    idle.sessions.setRunning(false)
    assert.equal(idle.clock.polling, false)
    assert.deepEqual(idle.opened, [])
  } finally {
    idle.dispose()
  }

  const open = createHarness()
  try {
    open.controller.attach('session-a', 'tab-a', () => {}, () => {})
    open.sessions.setRunning(true)
    await open.clock.flush()
    assert.deepEqual(open.probes, [])
    assert.deepEqual(open.opened, [])
  } finally {
    open.dispose()
  }
})

test('a probe without a page never opens the panel', async () => {
  const harness = createHarness({ activity: { available: true, tabCount: 0 } })
  try {
    harness.sessions.setRunning(true)
    await harness.clock.flush()
    assert.deepEqual(harness.opened, [])
    assert.equal(harness.clock.polling, true, 'empty probes keep watching for the first page')
  } finally {
    harness.dispose()
  }
})

test('closing an auto-revealed panel dismisses the rest of the turn and the next turn wakes up', async () => {
  let activity = page
  const harness = createHarness({ probe: () => activity })
  try {
    harness.sessions.setRunning(true)
    await harness.clock.flush()
    assert.deepEqual(harness.opened, ['live'])

    const detach = harness.controller.attach('session-a', 'tab-a', () => {}, () => {})
    detach()
    assert.equal(harness.clock.polling, false, 'the user closed the panel; stop watching this turn')

    // 同一轮内浏览器继续变化也不再展开。
    activity = { ...page, activeUrl: 'https://iana.org' }
    harness.sessions.setRunning(true)
    harness.sessions.notify()
    assert.equal(harness.clock.polling, false)

    // 本轮结束，下一轮回答重新获得一次自动展开机会。
    harness.sessions.setRunning(false)
    harness.sessions.setRunning(true)
    assert.equal(harness.clock.polling, true)
    await harness.clock.flush()
    assert.deepEqual(harness.opened, ['live', 'live'])
  } finally {
    harness.dispose()
  }
})

test('a probe failure is swallowed and retried on the next tick', async () => {
  const harness = createHarness({
    probe: (_id, attempt) => {
      if (attempt === 1) throw new Error('host unavailable')
      return page
    },
  })
  try {
    harness.sessions.setRunning(true)
    await harness.clock.flush()
    assert.deepEqual(harness.opened, [])
    assert.equal(harness.clock.polling, true)

    await harness.clock.flush()
    assert.deepEqual(harness.opened, ['live'])
    assert.equal(harness.probes.length, 2)
  } finally {
    harness.dispose()
  }
})

test('switching the main session re-targets the probe and stops on dispose', async () => {
  const harness = createHarness()
  harness.sessions.setRunning(true)
  await harness.clock.flush()
  assert.deepEqual(harness.opened, ['live'])

  harness.sessions.switchTo('session-b')
  assert.equal(harness.clock.polling, false, 'the new session has no running baseline yet')
  harness.sessions.setRunning(true)
  assert.equal(harness.clock.polling, true)
  await harness.clock.flush()
  assert.deepEqual(harness.probes, ['session-a', 'session-b'])
  assert.deepEqual(harness.opened, ['live', 'live'])

  harness.dispose()
  assert.equal(harness.clock.polling, false)
})

test('auto reveal reopens the browser when the right sidebar was collapsed but its tab stayed mounted', async () => {
  const harness = createHarness({ panelVisible: () => false })
  try {
    // DSH 0.4 keeps the browser tab mounted after the right sidebar collapses, so
    // the controller already reports it as open. The host's visibility is false.
    const detach = harness.mount()
    harness.sessions.setRunning(true)
    assert.equal(harness.clock.polling, true)
    await harness.clock.flush()
    assert.deepEqual(harness.opened, [])
    assert.deepEqual(harness.attached, ['live'])
    detach()
  } finally {
    harness.dispose()
  }
})

test('collapsing an auto-revealed sidebar suppresses the rest of the turn; the next turn opens again', async () => {
  let visible = false
  let activity = page
  const harness = createHarness({ panelVisible: () => visible, probe: () => activity })
  try {
    harness.sessions.setRunning(true)
    await harness.clock.flush()
    assert.deepEqual(harness.opened, ['live'])

    // The tab mounts and the column is expanded.
    const detach = harness.mount()
    visible = true
    await harness.clock.flush()
    assert.equal(harness.probes.length, 1, 'a visible panel is never probed')

    // The user collapses the right sidebar; the panel body stays mounted.
    visible = false
    await harness.clock.flush()
    assert.equal(harness.clock.polling, false, 'collapsing an auto-revealed panel dismisses the turn')
    activity = { ...page, activeUrl: 'https://iana.org' }
    harness.sessions.notify()
    assert.equal(harness.clock.polling, false)
    assert.deepEqual(harness.attached, [], 'no second reveal in the same turn')

    // The next turn gets a fresh chance, even though the sidebar is still collapsed.
    harness.sessions.setRunning(false)
    harness.sessions.setRunning(true)
    assert.equal(harness.clock.polling, true)
    await harness.clock.flush()
    assert.deepEqual(harness.attached, ['live'])
    detach()
  } finally {
    harness.dispose()
  }
})
