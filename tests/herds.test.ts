import { test } from 'node:test'
import assert from 'node:assert/strict'
import { distance, randomSeed } from '../src/game/math.ts'
import { leadHerd } from '../src/game/herds.ts'
import { Player } from '../src/game/player.ts'
import { Wildlife, populate } from '../src/game/wildlife.ts'

const dt = 1 / 60

for (const encounter of ['head-on', 'crossing', 'grazing']) {
  test(`a gazelle and elephant make room for each other when ${encounter}`, () => {
    const wildlife = new Wildlife(),
      player = new Player()
    const animals = populate(0, 0)
    const gazelle = animals.find((a) => a.herd.species === 'gazelle')!
    const elephant = animals.find((a) => a.herd.species === 'elephant')!
    wildlife.animals = [gazelle, elephant]
    const goal = { x: 7, z: 20 }
    Object.assign(gazelle, { x: -7, z: 20, yaw: -Math.PI / 2, target: goal, timer: 30, action: 'walk' })
    Object.assign(elephant, {
      x: 7,
      z: 20,
      yaw: Math.PI / 2,
      target: { x: -7, z: 20 },
      timer: 30,
      action: 'walk',
    })
    if (encounter === 'crossing')
      Object.assign(elephant, { x: 0, z: 13, yaw: Math.PI, target: { x: 0, z: 27 } })
    if (encounter === 'grazing') Object.assign(elephant, { x: 0, action: 'graze' })
    const end = encounter === 'grazing' ? { x: 0, z: 20 } : elephant.target
    for (let frame = 0; frame < 60 * 18; frame++) {
      wildlife.update(dt, player.focus, false)
      assert.ok(distance(gazelle, elephant) > gazelle.clearance + elephant.clearance + 0.1)
      if (encounter === 'grazing') assert.equal(distance(elephant, end), 0)
    }
    assert.ok(distance(gazelle, goal) < 0.5)
    assert.ok(distance(elephant, end) < 0.5)
  })
}

test('grazers take staggered turns following a leader to distinct spots in one patch', () => {
  const wildlife = new Wildlife(),
    player = new Player()
  const group = wildlife.animals.filter(
    (a) => a.herd.species === 'zebra' && a.x < 0 && a.z > 40 && a.z < 60 && a.x > -22,
  )
  assert.equal(group.length, 5)
  const leader = group[0]!
  const goal = { x: -5, z: 20 }
  for (const [i, a] of group.entries()) Object.assign(a, { x: -5 + i * 3, z: 30, yaw: 0 })
  wildlife.animals = group
  leadHerd(leader, goal, group, randomSeed(115))
  const delays = new Set<number>()
  for (const follower of group.slice(1)) {
    assert.ok(follower.follow && distance(follower.follow, goal) < 7)
    assert.ok(distance(follower.follow, goal) > follower.clearance + leader.clearance)
    assert.equal(follower.action, 'graze')
    delays.add(follower.timer)
  }
  assert.equal(delays.size, group.length - 1)
  for (let i = 0; i < 360; i++) wildlife.update(dt, player.focus, false)
  assert.ok(group.every((a) => a.z < 28 && a.action === 'walk'))
  assert.ok(new Set(group.map((a) => Math.round(a.speed * 100))).size > 2)
})

test('an alarm spreads beyond the nearest grazer with a short reaction delay', () => {
  const wildlife = new Wildlife(),
    p = new Player()
  const group = populate(0, 0).filter((a) => a.herd.species === 'gazelle')
  const [near, far] = group
  assert.ok(near && far)
  wildlife.animals = group
  Object.assign(p.cat, { x: 0, z: 14 })
  Object.assign(near, { x: 0, z: 19, yaw: Math.PI })
  Object.assign(far, { x: 3, z: 23, yaw: Math.PI })
  wildlife.update(dt, p.focus, false)
  assert.ok(near.speed > 0 && far.speed === 0)
  for (let i = 0; i < 60; i++) wildlife.update(dt, p.focus, false)
  assert.ok(near.z > 24 && far.z > 26)
  assert.ok(Math.cos(near.yaw - far.yaw) > 0.8)
  assert.notEqual(near.speed, far.speed)
})

test('mixed herds retain body clearance through grazing, movement and night-time stalking', () => {
  const wildlife = new Wildlife(),
    p = new Player()
  for (let i = 0; i < 1800; i++) {
    wildlife.update(1 / 30, p.focus, i > 900)
    if (i % 6) continue
    const group = wildlife.animals.filter((a) => distance(p.focus, a) < 105)
    for (const [index, a] of group.entries()) {
      assert.ok(distance(a, p.focus) >= a.clearance + p.focus.clearance - 1e-6)
      for (let j = 0; j < index; j++) {
        const b = group[j]!
        assert.ok(distance(a, b) >= a.clearance + b.clearance - 1e-6)
      }
    }
  }
})
