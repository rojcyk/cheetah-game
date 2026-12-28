import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { Dungeon } from '../src/game/dungeon.ts'
import { cell, region } from '../src/game/terrain.ts'
import { clearCompanion, readCompanion, RescueCounter, saveCompanion } from '../src/ui/rescues.ts'
import { Wildlife, type Animal } from '../src/game/wildlife.ts'
import { distance } from '../src/game/math.ts'
import { Player } from '../src/game/player.ts'
import { rescueTiming } from '../src/render/rescueHeart.ts'

function fixture(t: TestContext, initial: string, blocked = false) {
  const count = { textContent: '' }
  const bounds = { left: 140, top: 85, width: 20, height: 20 }
  const icon = { getBoundingClientRect: () => bounds, animate: t.mock.fn() }
  const canvas = {
    getBoundingClientRect: () => ({ left: 50, top: 45, width: 800, height: 400 }),
  } as HTMLCanvasElement
  const saved = new Map([['acacia.rescues', initial]])
  const document = { getElementById: (id: string) => (id === 'rescue-icon' ? icon : count) }
  const localStorage = {
    getItem(key: string) {
      if (blocked) throw new Error('Storage disabled')
      return saved.get(key)
    },
    setItem(key: string, value: string) {
      if (blocked) throw new Error('Storage disabled')
      saved.set(key, value)
    },
    removeItem(key: string) {
      if (blocked) throw new Error('Storage disabled')
      saved.delete(key)
    },
  }
  for (const [name, value] of Object.entries({ document, localStorage })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { value, configurable: true })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original)
      else Reflect.deleteProperty(globalThis, name)
    })
  }
  const room = new Dungeon(region(0, 0).cave!, false)
  room.freed = true
  function advance(seconds: number) {
    for (let i = 0; i < Math.round(seconds * 60); i++) room.advance(1 / 60, [])
  }
  return { room, advance, bounds, icon, count, saved, create: () => new RescueCounter(canvas) }
}

test('reopening restores only the last companion and reserves its encounter without another reward', (t) => {
  const { saved } = fixture(t, '7')
  const player = new Player()
  const w = new Wildlife()
  const heal = (patient: Animal) => {
    player.relocate({ x: patient.x - 3, z: patient.z }, 0)
    w.update(1 / 60, player.focus, false)
    assert.equal(w.heal(player), patient)
    saveCompanion(patient)
    const reloaded = new Player()
    const world = new Wildlife(reloaded.focus, readCompanion())
    const friend = world.follower!
    assert.equal(friend.herd.species, patient.herd.species)
    assert.equal(friend.male, patient.male)
    assert.equal(friend.lying, 0)
    assert.equal(world.rescuedAnimal, undefined)
    assert.equal(saved.get('acacia.rescues'), '7')
    assert.ok(distance(friend, reloaded.focus) < 3)
    assert.ok(distance(friend, reloaded.focus) > friend.clearance + reloaded.focus.clearance)
    assert.equal(world.animals.filter((a) => a === friend).length, 1)
    reloaded.relocate({ x: 900, z: 0 }, 0)
    world.update(1 / 60, reloaded.focus, false)
    reloaded.relocate(patient, 0)
    world.update(1 / 60, reloaded.focus, false)
    assert.equal(world.healable(reloaded), undefined)
    assert.ok(distance(friend, reloaded.focus) < 30)
  }
  heal(w.animals.find((a) => a.action === 'sick' && cell(a.x) === 0 && cell(a.z) === 0)!)
  heal(w.animals.find((a) => a.action === 'sick' && a.herd.species !== 'zebra')!)
})

test('releasing a companion keeps the rescue total and the animal in the local wildlife', (t) => {
  const { saved } = fixture(t, '7')
  for (const species of ['zebra', 'gazelle', 'lion', 'hyena'] as const) {
    const p = new Player()
    const w = new Wildlife(p.cat, { species, male: false, ix: 0, iz: 0 })
    const animal = w.follower!
    saveCompanion(animal)
    assert.equal(w.freeCompanion(p), false)
    const input = { forward: 0, right: 0, mount: true, jump: false, sprint: false }
    p.update(1 / 60, input, w.animals)
    assert.equal(w.freeCompanion(p), false)
    for (let i = 0; i < 45; i++) p.update(1 / 60, { ...input, mount: false }, w.animals)
    assert.equal(w.releasable(p), animal)
    assert.equal(w.freeCompanion(p), true)
    clearCompanion()
    assert.equal(w.freeCompanion(p), false)
    assert.equal(w.follower, undefined)
    assert.equal(readCompanion(), undefined)
    assert.equal(saved.get('acacia.rescues'), '7')
    assert.equal(w.patientAt(0, 0), undefined)
    assert.equal(w.animals.filter((a) => a === animal).length, 1)
    for (let i = 0; i < 180; i++) w.update(1 / 60, p.focus, false, p.cat)
    assert.ok(distance(animal, p.focus) > 5)
    p.relocate({ x: 800, z: 800 }, 0)
    w.update(1 / 60, p.focus, false, p.cat)
    assert.ok(!w.animals.includes(animal))
  }
})

test('bad or unavailable companion storage leaves the game playable', (t) => {
  const { saved } = fixture(t, '3')
  for (const bad of [
    '{',
    'null',
    '[]',
    '{"species":"lion","male":true,"ix":1.5,"iz":0}',
    '{"species":"bat","male":true,"ix":1,"iz":0}',
  ]) {
    saved.set('acacia.companion', bad)
    assert.equal(readCompanion(), undefined)
  }
  assert.equal(saved.get('acacia.rescues'), '3')
})

test('rescue credit is durable before the counter pulses once at particle arrival', (t) => {
  const { create, room, advance, bounds, icon, count, saved } = fixture(t, '12')
  const counter = create()
  assert.equal(count.textContent, '12')
  counter.credit()
  advance(0.5)
  assert.equal(counter.update(room, false), undefined)
  assert.equal(saved.get('acacia.rescues'), '13')
  assert.equal(count.textContent, '12')
  advance(2)
  assert.deepEqual(counter.update(room, false), { x: -0.75, y: 0.75 })
  bounds.left += 100
  assert.deepEqual(counter.update(room, false), { x: -0.5, y: 0.75 })
  assert.equal(count.textContent, '12')
  advance(rescueTiming.collect - 2.5 + 0.05)
  counter.update(room, false)
  counter.update(room, false)
  assert.equal(count.textContent, '13')
  assert.equal(icon.animate.mock.callCount(), 1)
  counter.credit()
  assert.equal(count.textContent, '13')
  create()
  assert.equal(count.textContent, '14')
})

test('a hidden icon or reduced motion skips flight without losing rescue credit', (t) => {
  const { create, room, advance, bounds, icon, count } = fixture(t, 'invalid')
  const counter = create()
  assert.equal(count.textContent, '0')
  counter.credit()
  bounds.width = 0
  advance(3.8)
  assert.equal(counter.update(room, false), undefined)
  assert.equal(count.textContent, '1')
  bounds.width = 20
  counter.credit()
  assert.equal(counter.update(room, true), undefined)
  assert.equal(count.textContent, '2')
  assert.equal(icon.animate.mock.callCount(), 0)
})

test('blocked storage keeps a session total even if the player leaves immediately', (t) => {
  const { create, count } = fixture(t, '0', true)
  const world = new Wildlife(new Player().focus, readCompanion())
  assert.equal(world.follower, undefined)
  saveCompanion(world.animals.find((a) => a.action === 'sick')!)
  const counter = create()
  for (let i = 0; i < 2; i++) {
    counter.credit()
    counter.update(undefined, false)
  }
  assert.equal(count.textContent, '2')
})

test('spending and resetting hearts preserve purchases and earned rescue credit, even in flight', (t) => {
  const { create, count, saved, room } = fixture(t, '59')
  let counter = create()
  counter.credit()
  assert.equal(counter.buy('crown'), true)
  assert.equal(count.textContent, '10')
  counter = create()
  assert.equal(counter.hearts, 10)
  assert.equal(counter.buy('crown'), false)
  counter.credit()
  counter.resetHearts()
  counter.update(room, true)
  assert.equal(count.textContent, '0')
  counter = create()
  assert.equal(counter.hearts, 0)
  assert.equal(counter.wardrobe.look.hat, 'crown')
  assert.equal(saved.get('acacia.rescues'), '61')
  counter.credit()
  assert.equal(counter.hearts, 1)
})

test('adding 50 hearts stacks, saves, and funds purchases without awarding rescues', (t) => {
  const { create, count, saved } = fixture(t, '3')
  let counter = create()
  counter.addHearts()
  assert.equal(count.textContent, '53')
  counter.addHearts()
  assert.equal(count.textContent, '103')
  counter = create()
  assert.equal(counter.hearts, 103)
  assert.ok(counter.buy('crown'))
  assert.equal(create().hearts, 53)
  counter.resetHearts()
  assert.equal(create().hearts, 0)
  counter.addHearts()
  assert.equal(create().hearts, 50)
  assert.equal(saved.get('acacia.rescues'), '3')
  counter.credit()
  assert.equal(create().hearts, 51)
  assert.equal(create().wardrobe.look.hat, 'crown')
})
