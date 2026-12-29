import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera } from 'three'
import { Caves, Dungeon } from '../src/game/dungeon.ts'
import { Merchant } from '../src/game/merchant.ts'
import { Player } from '../src/game/player.ts'
import { region } from '../src/game/terrain.ts'
import { Wildlife } from '../src/game/wildlife.ts'
import { Actions } from '../src/ui/actions.ts'

function fixture(t: TestContext) {
  class Element {
    id = ''
    textContent = ''
    hidden = false
    dataset: Record<string, string> = {}
    attributes = new Map<string, string>()
    style = { setProperty: (name: string, value: string) => this.attributes.set(name, value) }
    children: Element[] = []
    setAttribute(name: string, value: string) {
      this.attributes.set(name, value)
    }
    append(...children: Element[]) {
      this.children.push(...children)
    }
    onclick(_e: { detail: number }) {}
    click() {
      this.onclick({ detail: 0 })
    }
  }
  const dock = new Element(),
    hud = new Element()
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document')
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement: () => new Element(),
      createElementNS: () => new Element(),
      getElementById: (id: string) => (id === 'hud' ? hud : dock),
    },
  })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'document', original)
    else Reflect.deleteProperty(globalThis, 'document')
  })
  const pressed: string[] = []
  const actions = new Actions({
    mount: () => pressed.push('mount'),
    camp: () => pressed.push('camp'),
    interact: () => pressed.push('interact'),
    release: () => pressed.push('release'),
    sleep: () => pressed.push('sleep'),
    tent: () => pressed.push('tent'),
  })
  function visible(parent: Element) {
    return parent.children
      .filter((button) => !button.hidden)
      .map((button) => {
        const letter = button.children[1]!.textContent
        assert.equal(button.attributes.get('aria-keyshortcuts'), letter)
        const art = button.children[0]!.children[0]!
        assert.equal(art.attributes.get('href'), '#i-' + button.dataset.icon)
        return [button.dataset.icon, letter]
      })
  }
  return { actions, pressed, buttons: () => visible(dock), pins: () => visible(hud), pin: hud.children[0]! }
}

test('dismount stays visible through a jump and works again on landing', (t) => {
  const { actions, pressed, buttons } = fixture(t)
  const p = new Player()
  const step = (jump = false) => {
    p.update(1 / 60, { forward: 0, right: 0, jump, sprint: false, mount: false })
    actions.update(p, undefined, false)
    assert.deepEqual(buttons(), [['walk', 'E']])
  }
  step()
  step(true)
  assert.ok(p.lift > 0)
  for (let frame = 0; frame < 120 && p.lift > 0; frame++) {
    assert.equal(actions.press('E'), false)
    step()
  }
  assert.equal(p.lift, 0)
  assert.equal(actions.press('E'), true)
  assert.deepEqual(pressed, ['mount'])
})

test('the illustrated dock follows the one-press camp sequence and only binds available actions', (t) => {
  const { actions, pressed, buttons } = fixture(t)
  const p = new Player()
  const step = (input = {}) => {
    p.update(1 / 60, { forward: 0, right: 0, jump: false, sprint: false, mount: false, ...input })
    actions.update(p, undefined, false)
  }
  step()
  assert.deepEqual(buttons(), [['walk', 'E']])
  assert.equal(actions.press('C'), false)
  actions.press('E')
  step({ mount: true })
  for (let i = 0; i < 45; i++) step()
  assert.deepEqual(buttons(), [
    ['pitch', 'C'],
    ['ride', 'E'],
  ])
  actions.press('C')
  step({ camp: true })
  assert.ok(p.camp)
  assert.equal(buttons()[0]?.[0], 'fire')
  actions.press('C')
  step({ camp: true })
  assert.ok(buttons().some(([icon, key]) => icon === 'enter' && key === 'Q'))
  assert.equal(actions.press('Enter'), false)
  actions.press('Q')
  step({ tent: true })
  assert.deepEqual(buttons(), [
    ['exit', 'Q'],
    ['sleep', 'Z'],
  ])
  assert.equal(actions.press('E'), false)
  actions.press('Z')
  actions.press('Q')
  assert.deepEqual(pressed, ['mount', 'camp', 'camp', 'tent', 'sleep', 'tent'])
})

test('Nia shares the interaction key with rescues and releases it when the player leaves', (t) => {
  const { actions, pressed, pins, pin } = fixture(t)
  const player = new Player()
  const merchant = new Merchant()
  const camera = new PerspectiveCamera(50, 1, 0.1, 100)
  camera.position.set(merchant.x, 2, merchant.z + 6)
  camera.updateMatrixWorld()
  const track = () => {
    merchant.update(1 / 60, player)
    actions.track(player, camera, undefined, undefined, 0, merchant)
  }
  track()
  assert.equal(actions.press('Q'), false)
  player.relocate({ x: merchant.x, z: merchant.z + 3 }, 0)
  track()
  assert.deepEqual(pins(), [['trade', 'Q']])
  assert.equal(pin.attributes.get('aria-label'), 'Talk to Nia')
  assert.equal(actions.press('Q'), true)
  actions.track(player, camera, undefined, undefined, 0, undefined)
  assert.deepEqual(pins(), [])
  assert.equal(actions.press('Q'), false)
  const patient = new Wildlife().animals.find((a) => a.action === 'sick')!
  Object.assign(patient, { x: merchant.x + 1, z: merchant.z })
  actions.track(player, camera, patient, undefined, 1.25, merchant)
  assert.deepEqual(pins(), [['heal', 'Q']])
  track()
  assert.deepEqual(pins(), [['trade', 'Q']])
  pin.click()
  player.relocate({ x: merchant.x, z: merchant.z + 6 }, 0)
  track()
  assert.deepEqual(pins(), [])
  assert.equal(actions.press('Q'), false)
  assert.deepEqual(pressed, ['interact', 'interact'])
})

test('the Talk pin follows the camera without restyling it for subpixel drift', (t) => {
  const { actions, pin } = fixture(t)
  const player = new Player()
  const merchant = new Merchant()
  player.relocate({ x: merchant.x, z: merchant.z + 3 }, 0)
  merchant.update(1 / 60, player)
  const camera = new PerspectiveCamera(50, 1, 0.1, 100)
  camera.position.set(merchant.x, player.elevation(merchant.x, merchant.z) + 1.92, merchant.z + 6)
  const writes = t.mock.method(pin.style, 'setProperty')
  const track = () => {
    camera.updateMatrixWorld()
    actions.track(player, camera, undefined, undefined, 0, merchant)
  }
  track()
  assert.equal(pin.attributes.get('--pin-x'), '50cqw')
  assert.equal(pin.attributes.get('--pin-y'), '50cqh')
  camera.position.x += 0.001
  for (let frame = 0; frame < 60; frame++) track()
  assert.equal(writes.mock.callCount(), 2)
  camera.position.x += 1
  track()
  assert.equal(writes.mock.callCount(), 3)
  assert.notEqual(pin.attributes.get('--pin-x'), '50cqw')
  camera.rotateY(Math.PI)
  track()
  assert.equal(pin.attributes.get('--pin-x'), '50cqw')
  assert.equal(pin.attributes.get('--pin-y'), '77cqh')
  assert.equal(pin.hidden, false)
})

test('the rescue key follows the animal in both worlds and returns to the dock at the cave exit', (t) => {
  const { actions, pressed, buttons, pins, pin } = fixture(t)
  const p = new Player(),
    w = new Wildlife(),
    caves = new Caves()
  const patient = w.animals.find((a) => a.action === 'sick')!
  assert.ok(patient)
  const camera = new PerspectiveCamera(50, 1, 0.1, 100)
  camera.position.set(patient.x, 2, patient.z + 6)
  camera.updateMatrixWorld()
  actions.track(p, camera, patient, undefined, 1.25)
  assert.deepEqual(pins(), [['heal', 'Q']])
  assert.deepEqual(buttons(), [])
  const x = pin.attributes.get('--pin-x')
  camera.position.x += 1
  camera.updateMatrixWorld()
  actions.track(p, camera, patient, undefined, 1.25)
  assert.notEqual(pin.attributes.get('--pin-x'), x)
  actions.press('Q')
  actions.track(p, camera, undefined, undefined, 0)
  assert.deepEqual(pins(), [])
  assert.equal(actions.press('Q'), false)
  const room = new Dungeon(region(0, 0).cave!, false)
  const gate = room.plan.gate
  p.relocate({ x: gate.x, z: gate.z + 3 }, 0, room)
  camera.position.set(gate.x, 1, gate.z + 7)
  camera.updateMatrixWorld()
  actions.track(p, camera, undefined, caves.prompt(p), 1.8)
  assert.deepEqual(pins(), [['heart', 'Q']])
  pin.click()
  room.freed = true
  actions.track(p, camera, undefined, caves.prompt(p), 0)
  assert.deepEqual(pins(), [])
  p.relocate({ x: 0, z: -1 }, Math.PI, room)
  actions.track(p, camera, undefined, caves.prompt(p), 0)
  assert.deepEqual(buttons(), [['outside', 'Q']])
  actions.press('Q')
  assert.deepEqual(pressed, ['interact', 'interact', 'interact'])
})
