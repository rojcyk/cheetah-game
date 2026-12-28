import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { enableUpdates } from '../src/ui/updates.ts'

async function fixture(t: TestContext, mode: 'current' | 'first' | 'installing' | 'offline' = 'current') {
  const document = Object.assign(new EventTarget(), {
    hidden: false,
    querySelector: () => ({ content: 'a' }),
  })
  const timers = new Map<number, () => void>()
  const window = Object.assign(new EventTarget(), {
    setInterval: t.mock.fn(),
    setTimeout(callback: () => void, delay: number) {
      timers.set(delay, callback)
      return delay
    },
    clearTimeout(id: number) {
      timers.delete(id)
    },
  })
  const navigator = { onLine: mode !== 'offline' }
  const location = { reload: t.mock.fn() }
  for (const [name, value] of Object.entries({ document, window, navigator, location })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { value, configurable: true })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original)
      else Reflect.deleteProperty(globalThis, name)
    })
  }
  t.after(() => assert.equal(location.reload.mock.callCount(), 0))

  const update = t.mock.fn(async () => {})
  const replacement = Object.assign(new EventTarget(), { state: 'installing', postMessage: t.mock.fn() })
  const registration = {
    active: mode === 'first' ? null : { state: 'activated' },
    installing: mode === 'installing' || mode === 'first' ? replacement : null,
    update,
  }
  const workers = Object.assign(new EventTarget(), {
    register: t.mock.fn(async () => registration),
    controller: mode === 'first' ? null : { postMessage: t.mock.fn() },
  })
  function report(version: string, source = workers.controller) {
    const data = { type: 'acacia:version', version }
    workers.dispatchEvent(Object.assign(new Event('message'), { source, data }))
  }
  function change(state: 'activated' | 'redundant') {
    if (state === 'activated') workers.controller = replacement
    replacement.state = state
    registration.installing = null
    replacement.dispatchEvent(new Event('statechange'))
  }
  const notices: boolean[] = []
  const selected = enableUpdates(workers as unknown as ServiceWorkerContainer, (active) =>
    notices.push(active),
  )
  await new Promise<void>((resolve) => setImmediate(resolve))
  return { window, document, navigator, workers, timers, report, update, change, notices, selected }
}

test('installing the initial offline cache never holds up the loading scene', async (t) => {
  const { selected, notices, change, timers } = await fixture(t, 'first')
  assert.equal(await selected, undefined)
  change('activated')
  assert.deepEqual(notices, [])
  assert.equal(timers.size, 0)
})

test('the current version loads normally and ignores unrelated workers', async (t) => {
  const { workers, report, selected, notices, timers } = await fixture(t)
  assert.deepEqual(workers.controller?.postMessage.mock.calls[0]?.arguments, ['acacia:version'])
  report('other', null)
  report('a')
  assert.equal(await selected, undefined)
  assert.deepEqual(notices, [])
  assert.equal(timers.size, 0)
})

test('a fresh launch can start a newer cached release without navigating', async (t) => {
  const { selected, report, notices } = await fixture(t)
  report('b')
  report('c')
  assert.equal(await selected, 'b')
  assert.deepEqual(notices, [true])
})

test('a replacement keeps the update notice visible until the game takes over', async (t) => {
  const { selected, notices, workers, change, report, timers } = await fixture(t, 'installing')
  assert.deepEqual(notices, [true])
  const previous = workers.controller
  change('activated')
  assert.deepEqual(workers.controller?.postMessage.mock.calls[0]?.arguments, ['acacia:version'])
  report('a', previous)
  report('b')
  assert.equal(await selected, 'b')
  assert.deepEqual(notices, [true])
  assert.equal(timers.size, 0)
})

test('an unsuccessful download clears the notice and keeps the current game', async (t) => {
  const { selected, notices, change } = await fixture(t, 'installing')
  change('redundant')
  assert.equal(await selected, undefined)
  assert.deepEqual(notices, [true, false])
})

test('a slow update check cannot delay or restart the game', async (t) => {
  const { timers, selected, notices, report } = await fixture(t)
  timers.get(1000)!()
  report('b')
  assert.equal(await selected, undefined)
  assert.deepEqual(notices, [])
})

test('a download that finishes after startup waits until the next launch', async (t) => {
  const { timers, selected, notices, change, report } = await fixture(t, 'installing')
  assert.equal(timers.has(1000), false)
  timers.get(5000)!()
  change('activated')
  report('b')
  assert.equal(await selected, undefined)
  assert.deepEqual(notices, [true, false])
})

test('automatic checks on resume leave the active game alone', async (t) => {
  const { selected, report, document, update, notices } = await fixture(t)
  report('a')
  assert.equal(await selected, undefined)
  document.hidden = true
  document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(update.mock.callCount(), 1)
  document.hidden = false
  document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(update.mock.callCount(), 2)
  report('b')
  assert.deepEqual(notices, [])
})

test('offline launches skip the update check and retry when reconnected', async (t) => {
  const { selected, workers, navigator, window, notices } = await fixture(t, 'offline')
  assert.equal(await selected, undefined)
  assert.equal(workers.register.mock.callCount(), 0)
  navigator.onLine = true
  window.dispatchEvent(new Event('online'))
  assert.equal(workers.register.mock.callCount(), 1)
  assert.deepEqual(notices, [])
})
