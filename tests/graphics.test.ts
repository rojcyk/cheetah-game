import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { Weather } from '../src/game/weather.ts'
import { balanced, presets, renderRatio } from '../src/render/graphics.ts'
import { Land } from '../src/render/land.ts'
import { graphicsControls, readGraphics } from '../src/ui/graphics.ts'

function fixture(t: TestContext, blocked = false) {
  const saved = new Map([['acacia.interface', '["fps"]']])
  const localStorage = {
    getItem(key: string) {
      if (blocked) throw new Error('Storage disabled')
      return saved.get(key) ?? null
    },
    setItem(key: string, value: string) {
      if (blocked) throw new Error('Storage disabled')
      saved.set(key, value)
    },
  }
  const grass = { id: 'grass', name: 'grass', type: 'range', value: '', setAttribute() {}, oninput() {} }
  const adaptive = { name: 'adaptive', type: 'checkbox', checked: false, oninput() {} }
  const buttons = new Map<string, HTMLButtonElement>()
  const reset = { onclick() {} }
  const warning = { hidden: true }
  const elements: Record<string, unknown> = {
    graphics: { querySelectorAll: () => [grass, adaptive] },
    presets: { append: (b: HTMLButtonElement) => buttons.set(b.textContent!, b) },
    'graphics-warning': warning,
    'reset-graphics': reset,
  }
  const document = {
    getElementById: (id: string) => elements[id] ?? {},
    createElement: () => ({
      setAttribute() {},
      click() {
        this.onclick()
      },
      onclick() {},
    }),
  }
  for (const [name, value] of Object.entries({ document, localStorage })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { value, configurable: true })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original)
      else Reflect.deleteProperty(globalThis, name)
    })
  }
  return { saved, grass, adaptive, buttons, reset, warning }
}

test('presets, custom edits and restoring defaults round-trip independently of the HUD', (t) => {
  const { saved, buttons, grass, adaptive, reset } = fixture(t)
  const change = t.mock.fn()
  graphicsControls(change)
  assert.deepEqual(change.mock.calls[0]!.arguments[0], balanced)
  assert.equal(saved.has('acacia.graphics'), false)
  for (const [name, preset] of Object.entries(presets)) {
    buttons.get(name)!.click()
    assert.deepEqual(readGraphics(), preset)
    assert.equal(grass.value, String(preset.grass))
    assert.equal(adaptive.checked, preset.adaptive)
  }
  grass.value = '0'
  grass.oninput()
  adaptive.checked = true
  adaptive.oninput()
  const custom = { ...presets.Quality, grass: 0, adaptive: true }
  assert.deepEqual(change.mock.calls.at(-1)!.arguments[0], custom)
  assert.deepEqual(readGraphics(), custom)
  reset.onclick()
  assert.deepEqual(readGraphics(), balanced)
  assert.equal(saved.get('acacia.interface'), '["fps"]')
})

test('corrupt settings fall back safely and invalid fields do not erase valid choices', (t) => {
  const { saved } = fixture(t)
  for (const value of ['{', 'null', '[]', 'false', '"high"']) {
    saved.set('acacia.graphics', value)
    assert.deepEqual(readGraphics(), balanced)
  }
  saved.set(
    'acacia.graphics',
    JSON.stringify({
      resolution: 500,
      grass: 22,
      shadows: -1,
      antialias: 16,
      bloom: 'false',
      reflections: false,
    }),
  )
  assert.deepEqual(readGraphics(), { ...balanced, reflections: false })
})

test('blocked storage keeps graphics controls working for this session', (t) => {
  const { buttons, warning } = fixture(t, true)
  const change = t.mock.fn()
  graphicsControls(change)
  assert.deepEqual(change.mock.calls[0]!.arguments[0], balanced)
  buttons.get('Performance')!.click()
  assert.deepEqual(change.mock.calls.at(-1)!.arguments[0], presets.Performance)
  assert.equal(warning.hidden, false)
})

test('render scale respects the adaptive budget, manual scale and fixed resolution', () => {
  assert.equal(renderRatio(1920, 1080, 1, 0.85, balanced), 0.85)
  assert.equal(renderRatio(1920, 1080, 1, 0.7, presets.Quality), 1.25)
  assert.equal(renderRatio(800, 600, 1, 0.7, presets.Performance), 0.75)
  assert.equal(renderRatio(800, 600, 3, 1, balanced), 1.6)
  assert.equal(renderRatio(3840, 2160, 2, 1, balanced), Math.sqrt(2350000 / (3840 * 2160)))
})

test('grass density can be reduced and restored without changing other instances', () => {
  const scene = new T.Scene()
  const land = new Land(scene)
  const weather = new Weather()
  land.update(0, 0, 0, weather)
  const counts = new Map<T.InstancedMesh, number>()
  scene.traverse((node) => {
    if (node instanceof T.InstancedMesh) counts.set(node, node.count)
  })
  land.grassDensity = 0.5
  land.update(0, 0, 0, weather)
  const changed = [...counts].filter(([mesh, count]) => mesh.count !== count)
  assert.ok(changed.length > 0)
  for (const [mesh, count] of changed) assert.equal(mesh.count, Math.round(count / 2))
  land.grassDensity = 0
  land.update(0, 0, 0, weather)
  for (const [mesh] of changed) assert.equal(mesh.visible, false)
  land.grassDensity = 1
  land.update(0, 0, 0, weather)
  for (const [mesh, count] of counts) assert.equal(mesh.count, count)
})
