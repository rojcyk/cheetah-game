import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CallScheduler, spatialCall } from '../src/audio/calls.ts'
import { Player } from '../src/game/player.ts'
import { populate } from '../src/game/wildlife.ts'

test('nearby wildlife calls earlier and alternates species during a short ride', () => {
  const calls = new CallScheduler(),
    player = new Player()
  const animals = populate(0, 0)
  const tick = (dt: number) => calls.update(player, animals, 0, 0, dt)
  assert.equal(tick(3.99), undefined)
  const first = tick(4.02)
  assert.ok(first)
  calls.end()
  assert.equal(tick(6.99), undefined)
  const next = tick(7.02)
  assert.ok(next)
  assert.notEqual(first.singer, next.singer)
})

test('a sustained sprint gets one growl, with a rest required to trigger another', () => {
  const calls = new CallScheduler()
  const p = new Player()
  p.cat.speed = 15
  const tick = (dt: number) => {
    p.cat.x += dt * 15
    return calls.update(p, [], 0, 0, dt)
  }
  tick(0.1)
  assert.equal(tick(11.9), undefined)
  assert.equal(tick(0.2)?.singer, 'cheetah')
  calls.end()
  assert.equal(tick(50), undefined)
  for (let i = 0; i < 20; i++) calls.update(p, [], 0, 0, 0.1)
  assert.equal(tick(12.1)?.singer, 'cheetah')
})
test('speed against a wall and disconnected short runs cannot earn a growl', () => {
  const calls = new CallScheduler(),
    p = new Player()
  p.cat.speed = 15
  for (let i = 0; i < 5; i++) {
    p.cat.x += 15 * 6
    assert.equal(calls.update(p, [], 0, 0, 6), undefined)
    assert.equal(calls.update(p, [], 0, 0, 4), undefined)
  }
})
test('an active animal call finishes before the cheetah growls', () => {
  const calls = new CallScheduler(),
    p = new Player()
  const animals = populate(0, 0)
  assert.ok(calls.update(p, animals, 0, 0, 17))
  p.cat.speed = 15
  p.cat.x += 15 * 13
  assert.equal(calls.update(p, animals, 0, 0, 13), undefined)
  calls.end()
  p.cat.x += 1.5
  assert.equal(calls.update(p, animals, 0, 0, 0.1)?.singer, 'cheetah')
})
test('nearby lions roar at double the usual gain and resting hyenas can cackle', () => {
  const p = new Player()
  const origin = { x: 2, z: 0 }
  const gain = (kind: 'lion' | 'elephant') => spatialCall(kind, origin, p.focus, 0).level
  assert.equal(gain('lion'), 2 * gain('elephant'))
  const resting = populate(0, 0).find((a) => a.action === 'rest')!
  const hyena = { ...resting, herd: { ...resting.herd, species: 'hyena' as const } }
  assert.equal(new CallScheduler().update(p, [hyena], 0, 0, 9)?.singer, 'hyena')
})

test('calls track the listener, fade with distance and exclude distant herds and resting lions', () => {
  const p = new Player()
  const animals = populate(0, 0)
  for (const a of animals) if (a.action !== 'rest') a.x = 300
  assert.equal(new CallScheduler().update(p, animals, 0, 0, 40), undefined)
  const east = { x: 7, z: 0 }
  const voice = spatialCall('elephant', east, p.focus, 0)
  assert.ok(voice.pan > 0)
  assert.ok(spatialCall('elephant', east, p.focus, Math.PI).pan < 0)
  assert.ok(spatialCall('elephant', { x: 40, z: 0 }, p.focus, 0).level < voice.level)
  assert.equal(spatialCall('elephant', { x: 90, z: 0 }, p.focus, 0).level, 0)
})
