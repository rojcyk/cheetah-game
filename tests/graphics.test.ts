import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { Weather } from '../src/game/weather.ts'
import {
  balanced,
  mobileBalanced,
  presets,
  renderRatio,
  shadowSize,
  supportedAntialias,
} from '../src/render/graphics.ts'
import { Film } from '../src/render/film.ts'
import { range, setViewDistance } from '../src/render/fade.ts'
import { Land } from '../src/render/land.ts'
import { Sky } from '../src/render/sky.ts'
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
  const grass = {
    id: 'grass',
    name: 'grass',
    type: 'range',
    min: '0',
    max: '100',
    value: '',
    style: { setProperty: t.mock.fn() },
    setAttribute() {},
    oninput() {},
  }
  const distance = {
    ...grass,
    id: 'view-distance',
    name: 'viewDistance',
    min: '80',
    max: '200',
    style: { setProperty: t.mock.fn() },
  }
  const readout = { textContent: '' }
  const adaptive = { name: 'adaptive', type: 'checkbox', checked: false, oninput() {} }
  const row = { hidden: false }
  const antialias = [0, 2, 4].map((value) => ({
    name: 'antialias',
    type: 'radio',
    value: String(value),
    checked: false,
    disabled: false,
    label: { hidden: false },
    closest(selector: string) {
      return selector === 'label' ? this.label : row
    },
    oninput() {},
  }))
  const buttons = new Map<string, HTMLButtonElement>()
  const reset = { onclick() {} }
  const warning = { hidden: true }
  const elements: Record<string, unknown> = {
    graphics: { querySelectorAll: () => [grass, distance, adaptive, ...antialias] },
    'view-distance-value': readout,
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
  return { saved, grass, distance, readout, adaptive, antialias, row, buttons, reset, warning }
}

test('only exact sample counts shared by the scene colour and depth formats are offered', () => {
  const samples = new Map<number, Int32Array>()
  const gl = {
    RGBA16F: 1,
    RGBA8: 2,
    DEPTH_COMPONENT24: 3,
    getInternalformatParameter: (_target: number, format: number) => samples.get(format) ?? null,
  } as unknown as WebGL2RenderingContext
  samples.set(gl.RGBA16F, Int32Array.of(4))
  samples.set(gl.RGBA8, Int32Array.of(8, 4, 2))
  assert.deepEqual(supportedAntialias(gl, gl.RGBA16F), [0])
  samples.set(gl.DEPTH_COMPONENT24, Int32Array.of(4, 2))
  assert.deepEqual(supportedAntialias(gl, gl.RGBA16F), [0, 4])
  assert.deepEqual(supportedAntialias(gl, gl.RGBA8), [0, 2, 4])
  samples.set(gl.DEPTH_COMPONENT24, Int32Array.of(2))
  assert.deepEqual(supportedAntialias(gl, gl.RGBA16F), [0])
  assert.deepEqual(supportedAntialias(gl, gl.RGBA8), [0, 2])
})

test('a 4×-only device hides 2× and never upgrades a saved 2× preference or desktop default', (t) => {
  const { saved, antialias, row, buttons, reset } = fixture(t)
  const original = JSON.stringify({ ...balanced, grass: 35 })
  saved.set('acacia.graphics', original)
  const change = t.mock.fn()
  graphicsControls(change, balanced, [0, 4])
  assert.equal(row.hidden, false)
  assert.deepEqual(
    antialias.map((a) => a.label.hidden),
    [false, true, false],
  )
  assert.deepEqual(
    antialias.map((a) => a.disabled),
    [false, true, false],
  )
  assert.deepEqual(
    antialias.map((a) => a.checked),
    [true, false, false],
  )
  assert.deepEqual(change.mock.calls[0]!.arguments[0], { ...balanced, grass: 35, antialias: 0 })
  assert.equal(saved.get('acacia.graphics'), original)
  antialias[2]!.oninput()
  assert.deepEqual(readGraphics(), { ...balanced, grass: 35, antialias: 4 })
  buttons.get('Balanced')!.click()
  assert.equal(readGraphics().antialias, 0)
  buttons.get('Quality')!.click()
  assert.equal(readGraphics().antialias, 4)
  reset.onclick()
  assert.deepEqual(readGraphics(), { ...balanced, antialias: 0 })
})

for (const levels of [[0, 2], [0]]) {
  const best = levels.at(-1)!
  test(`Quality falls back to ${best} samples and hides the entire row when only Off is available`, (t) => {
    const { antialias, row, buttons, reset } = fixture(t)
    graphicsControls(() => {}, mobileBalanced, levels)
    assert.equal(row.hidden, best === 0)
    assert.ok(antialias[2]!.label.hidden)
    buttons.get('Quality')!.click()
    assert.deepEqual(readGraphics(), { ...presets.Quality, antialias: best })
    assert.equal(antialias.find((a) => a.checked)?.value, String(best))
    reset.onclick()
    assert.deepEqual(readGraphics(), mobileBalanced)
  })
}

test('presets, custom edits and restoring defaults round-trip independently of the HUD', (t) => {
  const { saved, buttons, grass, distance, readout, adaptive, reset } = fixture(t)
  const change = t.mock.fn()
  graphicsControls(change)
  assert.deepEqual(change.mock.calls[0]!.arguments[0], balanced)
  assert.equal(saved.has('acacia.graphics'), false)
  for (const [name, preset] of Object.entries(presets)) {
    buttons.get(name)!.click()
    assert.deepEqual(readGraphics(), preset)
    assert.equal(grass.value, String(preset.grass))
    assert.equal(readout.textContent, preset.viewDistance + ' m')
    assert.equal(adaptive.checked, preset.adaptive)
  }
  grass.value = '0'
  grass.oninput()
  distance.value = '170'
  distance.oninput()
  assert.equal(readout.textContent, '170 m')
  assert.deepEqual(distance.style.setProperty.mock.calls.at(-1)!.arguments, ['--level', '75%'])
  assert.deepEqual(grass.style.setProperty.mock.calls.at(-1)!.arguments, ['--level', '0%'])
  adaptive.checked = true
  adaptive.oninput()
  const custom = { ...presets.Quality, grass: 0, viewDistance: 170, adaptive: true }
  assert.deepEqual(change.mock.calls.at(-1)!.arguments[0], custom)
  assert.deepEqual(readGraphics(), custom)
  reset.onclick()
  assert.deepEqual(readGraphics(), balanced)
  assert.equal(saved.get('acacia.interface'), '["fps"]')
})

test('mobile startup, Balanced and restore use low shadows and no MSAA without changing desktop', (t) => {
  const { saved, buttons, reset } = fixture(t)
  const change = t.mock.fn()
  graphicsControls(change, mobileBalanced)
  assert.equal(balanced.antialias, 2)
  assert.equal(balanced.shadows, 2048)
  assert.deepEqual(change.mock.calls[0]!.arguments[0], { ...balanced, antialias: 0, shadows: 1024 })
  assert.equal(saved.has('acacia.graphics'), false)
  buttons.get('Quality')!.click()
  assert.deepEqual(readGraphics(mobileBalanced), presets.Quality)
  buttons.get('Balanced')!.click()
  assert.deepEqual(readGraphics(mobileBalanced), mobileBalanced)
  buttons.get('Performance')!.click()
  assert.deepEqual(readGraphics(mobileBalanced), presets.Performance)
  reset.onclick()
  assert.deepEqual(readGraphics(mobileBalanced), mobileBalanced)
})

test('mobile defaults fill missing or invalid fields while preserving saved graphics choices', (t) => {
  const { saved } = fixture(t)
  saved.set('acacia.graphics', JSON.stringify({ grass: 75, shadows: 512 }))
  assert.deepEqual(readGraphics(mobileBalanced), { ...mobileBalanced, grass: 75 })
  saved.set('acacia.graphics', JSON.stringify({ antialias: 2, shadows: 2048, grass: 75 }))
  const change = t.mock.fn()
  graphicsControls(change, mobileBalanced)
  assert.deepEqual(change.mock.calls[0]!.arguments[0], { ...balanced, grass: 75 })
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
      viewDistance: 205,
      grass: 22,
      shadows: -1,
      antialias: 16,
      bloom: 'false',
      reflections: false,
    }),
  )
  assert.deepEqual(readGraphics(), { ...balanced, reflections: false })
  saved.set('acacia.graphics', JSON.stringify({ grass: 75, bloom: false }))
  assert.deepEqual(readGraphics(), { ...balanced, grass: 75, bloom: false })
})

test('clear-weather fog follows the selected distance and closes in with rain or dust', (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { matchMedia: () => ({ matches: true }) },
  })
  t.after(() => {
    setViewDistance(balanced.viewDistance)
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  const scene = new T.Scene()
  const sky = new Sky(scene)
  const camera = new T.PerspectiveCamera()
  const weather = new Weather()
  const fog = scene.fog
  assert.ok(fog instanceof T.Fog)
  const update = () => sky.update(12, camera, { x: 0, z: 0 }, weather, 0)
  const limits = range.landscape
  for (const metres of [80, 130, 200]) {
    setViewDistance(metres)
    update()
    assert.equal(fog.far, metres)
    assert.equal(fog.near, metres / 4)
    assert.equal(limits.y, metres)
    assert.ok(limits.x < limits.y && range.wildlife.y <= 112)
  }
  weather.dust = 1
  update()
  const windy = fog.far
  assert.ok(windy < 200)
  weather.dust = 0
  weather.rain = 1
  update()
  assert.ok(fog.near < fog.far && fog.far < windy)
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

test('the drawing buffer and scene use the same rounded dimensions at fractional scales', (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const screen = { devicePixelRatio: 3 }
  Object.defineProperty(globalThis, 'window', { configurable: true, value: screen })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  const canvas = { width: 300, height: 150 }
  const renderer = {
    domElement: canvas,
    setDrawingBufferSize(w: number, h: number, ratio: number) {
      canvas.width = Math.floor(w * ratio)
      canvas.height = Math.floor(h * ratio)
    },
  }
  const hdr = new T.WebGLRenderTarget()
  const graphics = { ...balanced }
  const film = Object.assign(Object.create(Film.prototype), {
    graphics,
    renderer,
    hdr,
    horizontal: hdr.clone(),
    vertical: hdr.clone(),
    finish: { uniforms: { texel: { value: new T.Vector2() } } },
  }) as Film
  for (const [w, h, dpr, resolution, scale, width, height] of [
    [393, 659, 3, 100, 1, 629, 1054],
    [393, 659, 3, 75, 1, 472, 791],
    [659, 393, 3, 100, 0.7, 738, 440],
    [1280, 800, 1, 115, 1, 1472, 920],
  ] as const) {
    screen.devicePixelRatio = dpr
    graphics.resolution = resolution
    film.resize(w, h, scale)
    assert.deepEqual(canvas, { width, height })
    assert.deepEqual([hdr.width, hdr.height], [width, height])
  }
})

test('only adaptive touch views under pressure reduce the shadow buffer', () => {
  assert.equal(shadowSize(balanced, 1, true), 2048)
  assert.equal(shadowSize(balanced, 0.85, true), 1024)
  assert.equal(shadowSize(balanced, 0.7, false), 2048)
  assert.equal(shadowSize(presets.Quality, 0.7, true), 2048)
  assert.equal(shadowSize(presets.Performance, 0.7, true), 0)
  assert.equal(shadowSize(balanced, 1, true), 2048)
})

test('adaptive resolution has two usable steps on phones in either orientation and at desktop 720p', () => {
  for (const [width, height, dpr] of [
    [390, 844, 3],
    [440, 956, 3],
    [320, 568, 2],
    [1280, 720, 1],
    [1024, 600, 1],
  ] as const) {
    const sizes = [1, 0.85, 0.7].map((scale) => {
      const ratio = renderRatio(width, height, dpr, scale, balanced)
      assert.equal(renderRatio(height, width, dpr, scale, balanced), ratio)
      assert.equal(renderRatio(width, height, dpr, scale, presets.Performance), ratio * 0.75)
      assert.equal(renderRatio(width, height, dpr, scale, presets.Quality), Math.min(1.6, dpr) * 1.25)
      return Math.floor(width * ratio)
    })
    assert.ok(sizes[0]! > sizes[1]! && sizes[1]! > sizes[2]!)
  }
  assert.ok(Math.abs(renderRatio(390, 844, 3, 0.7, balanced) - 1.12) < 1e-8)
  assert.equal(renderRatio(1024, 600, 1, 0.7, balanced), Math.sqrt(800 / 1024))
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
