import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { Dungeon } from '../src/game/dungeon.ts'
import { region } from '../src/game/terrain.ts'
import { RescueCounter } from '../src/ui/rescues.ts'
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
  const counter = create()
  for (let i = 0; i < 2; i++) {
    counter.credit()
    counter.update(undefined, false)
  }
  assert.equal(count.textContent, '2')
})
