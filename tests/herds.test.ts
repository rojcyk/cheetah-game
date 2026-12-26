import { test } from 'node:test'
import assert from 'node:assert/strict'
import { distance, randomSeed } from '../src/game/math.ts'
import { leadHerd } from '../src/game/herds.ts'
import { Player } from '../src/game/player.ts'
import { Wildlife, populate, type Species } from '../src/game/wildlife.ts'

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

function resident(world: Wildlife, species: Species, x: number, z: number) {
  const a = world.animals.find((a) => a.herd.species === species && a.action !== 'sick')!
  Object.assign(a, { x, z, yaw: Math.PI, timer: 30 })
  return a
}

for (const predator of ['lion', 'hyena'] as const) {
  test(`all wild grazers move away from a resting ${predator}`, () => {
    const player = new Player()
    const species = ['elephant', 'rhino', 'buffalo', 'zebra', 'gazelle', 'giraffe', 'ostrich'] as const
    for (const kind of species) {
      const world = new Wildlife()
      const hunter = resident(world, predator, 0, 10)
      const grazer = resident(world, kind, 0, 16)
      world.animals = [hunter, grazer]
      world.update(dt, player.focus, false)
      assert.equal(grazer.action, 'flee', kind)
      assert.ok(grazer.target.z > grazer.z, kind)
      for (let frame = 0; frame < 60; frame++) world.update(dt, player.focus, false)
      assert.ok(distance(hunter, grazer) > 8, kind)
      assert.equal(hunter.action, 'rest')
    }
  })
}

test('a stalking predator raises the alarm earlier, without alarming another carnivore', () => {
  const world = new Wildlife()
  const player = new Player()
  const lion = resident(world, 'lion', 0, 11)
  const hyena = resident(world, 'hyena', 0, 7)
  const zebra = resident(world, 'zebra', 0, 23)
  zebra.action = 'graze'
  world.animals = [lion, hyena, zebra]
  world.update(dt, player.focus, false)
  assert.equal(zebra.action, 'graze')
  assert.equal(lion.action, 'rest')
  assert.equal(hyena.action, 'rest')
  lion.action = 'stalk'
  lion.target = zebra
  world.update(dt, player.focus, true)
  assert.equal(zebra.action, 'flee')
  assert.equal(hyena.action, 'rest')
  assert.equal(lion.action, 'stalk')
})

test('a herd splits away from a predator between its members', () => {
  const world = new Wildlife()
  const player = new Player()
  const lion = resident(world, 'lion', 0, 17)
  const left = resident(world, 'gazelle', -5, 17)
  const right = { ...left, x: 5 }
  world.animals = [lion, left, right]
  world.update(dt, player.focus, false)
  assert.ok(left.target.x < left.x && right.target.x > right.x)
})

test('a grazer pauses after fleeing and moves again if the hunter catches up', () => {
  const world = new Wildlife()
  const player = new Player()
  const lion = resident(world, 'lion', 0, 10)
  const zebra = resident(world, 'zebra', 0, 16)
  world.animals = [lion, zebra]
  for (let frame = 0; frame < 240; frame++) world.update(dt, player.focus, false)
  assert.equal(zebra.action, 'alert')
  assert.ok(zebra.speed < 0.3)
  lion.z = zebra.z - 10
  world.update(dt, player.focus, false)
  assert.equal(zebra.action, 'flee')
  assert.ok(zebra.target.z > zebra.z)
})

test('a flanked grazer escapes between two predators', () => {
  const world = new Wildlife()
  const player = new Player()
  const lion = resident(world, 'lion', -5, 17)
  const hyena = resident(world, 'hyena', 5, 17)
  const gazelle = resident(world, 'gazelle', 0, 17)
  world.animals = [lion, hyena, gazelle]
  for (let frame = 0; frame < 120; frame++) {
    world.update(dt, player.focus, false)
    assert.ok(distance(gazelle, lion) >= 5 && distance(gazelle, hyena) >= 5)
  }
  assert.ok(distance(gazelle, lion) > 11 && distance(gazelle, hyena) > 11)
})

test('an elephant steps away from a passing cheetah without being pushed by the rider', () => {
  const world = new Wildlife()
  const player = new Player()
  Object.assign(player.cat, { x: 0, z: 28, yaw: 0 })
  const elephant = resident(world, 'elephant', 1.1, 20)
  elephant.action = 'graze'
  world.animals = [elephant]
  const sprint = { forward: 1, right: 0, sprint: true, mount: false, jump: false }
  for (let i = 0; i < 120; i++) {
    const { x, z } = elephant
    player.update(dt, sprint, world.animals)
    assert.equal(elephant.x, x)
    assert.equal(elephant.z, z)
    world.update(dt, player.focus, false)
    assert.ok(distance(player.cat, elephant) >= elephant.clearance + player.cat.clearance - 1e-6)
  }
  assert.ok(elephant.stride > 0 && distance(elephant, { x: 1.1, z: 20 }) > 1)
  assert.ok(player.cat.z < 15 && player.cat.speed > 10)
})

test('large grazers distinguish the girl on foot from her following cheetah', () => {
  const world = new Wildlife()
  const player = new Player()
  player.mounted = false
  const buffalo = resident(world, 'buffalo', 0, 4)
  world.animals = [buffalo]
  player.cat.z = 16
  world.update(dt, player.focus, false, player.cat)
  assert.equal(buffalo.action, 'alert')
  player.cat.z = 8
  world.update(dt, player.focus, false, player.cat)
  assert.equal(buffalo.action, 'flee')
  assert.ok(buffalo.target.z < buffalo.z)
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
