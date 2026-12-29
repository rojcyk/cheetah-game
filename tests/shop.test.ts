import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import type { Look } from '../src/game/wardrobe.ts'
import { RescueCounter } from '../src/ui/rescues.ts'
import { FittingRoom } from '../src/ui/wardrobe.ts'

function shop(t: TestContext, equipped: Partial<Look> = {}) {
  class Element {
    children: Element[] = []
    dataset: Record<string, string> = {}
    attributes = new Map<string, string>()
    style = { setProperty() {} }
    classList = { toggle() {} }
    textContent = ''
    disabled = false
    onclick() {}
    append(...children: Element[]) {
      this.children.push(...children)
    }
    replaceChildren() {
      this.children = []
    }
    setAttribute(key: string, value: string) {
      this.attributes.set(key, value)
    }
    querySelectorAll() {
      return this.children
    }
    querySelector() {
      return this.children.at(-1)
    }
  }
  const elements = new Map<string, Element>()
  function get(id: string) {
    if (!elements.has(id)) elements.set(id, new Element())
    return elements.get(id)!
  }
  const document = {
    getElementById: get,
    querySelector: (selector: string) => get(selector.slice(1)),
    createElement: () => new Element(),
  }
  const record = JSON.stringify({ owned: Object.values(equipped), look: equipped, bonus: 100 })
  const localStorage = { getItem: (key: string) => (key === 'acacia.wardrobe' ? record : null), setItem() {} }
  for (const [name, value] of Object.entries({ document, localStorage })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { value, configurable: true })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original)
      else Reflect.deleteProperty(globalThis, name)
    })
  }
  const rescues = new RescueCounter({} as HTMLCanvasElement)
  const noop = () => {}
  const room = new FittingRoom(rescues, noop, noop, noop)
  const wear = t.mock.fn((look: Look) => ({ ...look }))
  Object.assign(room, { portrait: { wear, hide: noop } })
  const tiles = () => get('stock').children
  const selected = () =>
    tiles()
      .filter((tile) => tile.attributes.get('aria-pressed') === 'true')
      .map((tile) => tile.dataset.id)
  const choose = (id: string) =>
    tiles()
      .find((tile) => tile.dataset.id === id)!
      .onclick()
  room.show(true, true)
  return { get, room, rescues, selected, choose, wear }
}

test('a new player starts on the starter items in both tabs', (t) => {
  const { get, selected } = shop(t)
  assert.deepEqual(selected(), ['rancher'])
  get('shop-outfit').onclick()
  assert.deepEqual(selected(), ['trail'])
  get('shop-hat').onclick()
  assert.deepEqual(selected(), ['rancher'])
})

test('Nia opens on equipped gear and keeps both previews while switching categories', (t) => {
  const { get, room, rescues, selected, choose, wear } = shop(t, { hat: 'velvet', outfit: 'lagoon' })
  assert.deepEqual(selected(), ['velvet'])
  assert.ok(get('buy').disabled)
  choose('crown')
  get('shop-outfit').onclick()
  assert.deepEqual(selected(), ['lagoon'])
  choose('royal')
  get('shop-hat').onclick()
  assert.deepEqual(selected(), ['crown'])
  get('shop-outfit').onclick()
  assert.deepEqual(selected(), ['royal'])
  assert.deepEqual(wear.mock.calls.at(-1)!.result, { hat: 'crown', outfit: 'royal', skin: 'amber' })
  assert.equal(rescues.hearts, 100)
  get('buy').onclick()
  assert.equal(rescues.hearts, 50)
  assert.deepEqual(rescues.wardrobe.look, { hat: 'velvet', outfit: 'royal', skin: 'amber' })
  room.hide()
  room.show(true, true)
  assert.deepEqual(selected(), ['velvet'])
  get('shop-outfit').onclick()
  assert.deepEqual(selected(), ['royal'])
  assert.ok(get('buy').disabled)
})

test('equipped savanna finds stay on the rider without selecting a shop substitute', (t) => {
  const { get, selected, wear } = shop(t, { hat: 'bloom', outfit: 'clay' })
  assert.deepEqual(selected(), [])
  assert.equal(get('selected-item').textContent, 'Wildflower')
  get('shop-outfit').onclick()
  assert.deepEqual(selected(), [])
  assert.equal(get('selected-item').textContent, 'Red earth')
  assert.ok(get('buy').disabled)
  assert.deepEqual(wear.mock.calls.at(-1)!.result, { hat: 'bloom', outfit: 'clay', skin: 'amber' })
})
