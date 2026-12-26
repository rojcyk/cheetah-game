import { test } from 'node:test'
import assert from 'node:assert/strict'
import { distance } from '../src/game/math.ts'
import { Player } from '../src/game/player.ts'
import { pursuing } from '../src/game/pursuit.ts'
import { ground, soil } from '../src/game/terrain.ts'
import { Wildlife, populate, type Animal, type Species } from '../src/game/wildlife.ts'

const dt = 1 / 60

function place(world: Wildlife, species: Species, x: number, z: number): Animal {
  const sample = world.animals.find((a) => a.herd.species === species && a.action !== 'sick')!
  return {
    ...sample,
    x,
    z,
    yaw: 0,
    lying: 0,
    herd: { species, x, z, count: 1, range: 7 },
    action: sample.predator ? 'alert' : 'graze',
    timer: sample.predator ? 0 : 30,
  }
}

for (const kind of ['lion', 'hyena'] as const) {
  test(`a ${kind} stalks, sprints, then lets the prey escape while its group takes a break`, () => {
    const world = new Wildlife()
    const player = new Player()
    const hunter = place(world, kind, -4, 28)
    const other = { ...hunter, x: -9 }
    const prey = place(world, kind === 'lion' ? 'zebra' : 'gazelle', -4, 10)
    world.animals = [hunter, other, prey]
    let sprint = 0,
      fastest = 0
    for (let frame = 0; frame < 60 * 16; frame++) {
      world.update(dt, player.focus, true)
      if (frame === 0) assert.equal(hunter.action, 'stalk')
      assert.ok(!pursuing(other))
      if (hunter.action === 'chase') {
        assert.equal(hunter.target, prey)
        assert.ok(distance(hunter, prey) > 6)
        sprint += dt
        fastest = Math.max(fastest, hunter.speed)
      }
      assert.equal(world.animals.length, 3)
      assert.notEqual(prey.action, 'sick')
    }
    assert.ok(sprint > 2.9 && sprint < 4.3)
    assert.ok(fastest > 7)
    assert.ok(distance(prey, prey.herd) > 10)
    assert.ok(!pursuing(hunter))
    assert.notEqual(hunter.target, prey)
    assert.ok((hunter.herd.huntCooldown ?? 0) > 0)
  })
}

for (const [obstacle, x, z] of [
  ['lake', -13, -7],
  ['outcrop', 14, -16],
  ['marula', 3.8, 12.5],
] as const) {
  test(`a hunter leaves room for a stationary gazelle beside the ${obstacle}`, () => {
    const world = new Wildlife()
    const player = new Player()
    const hunter = place(world, 'lion', x, z + 17)
    const prey = place(world, 'gazelle', x, z)
    // Hold the reaction delay through the entire chase to simulate a blocked exit.
    Object.assign(prey, { action: 'flee', reaction: 30 })
    world.animals = [prey, hunter]
    let closest = Infinity,
      sprinted = false
    for (let i = 0; i < 6 / dt; i++) {
      world.update(dt, player.focus, true)
      if (hunter.action === 'chase' && hunter.speed > 5) sprinted = true
      closest = Math.min(closest, distance(prey, hunter))
    }
    assert.ok(sprinted)
    assert.ok(closest >= 6 && closest <= 8, String(closest))
    assert.equal(distance(prey, { x, z }), 0)
    assert.ok(hunter.speed < 0.1 && !pursuing(hunter))
  })
}

test('predators pass over sick and recovering animals, companions and other carnivores', () => {
  const player = new Player()
  const world = new Wildlife(player.focus, { species: 'zebra', male: false, ix: 0, iz: 0 })
  const hunter = place(world, 'hyena', 0, 20)
  const sick = place(world, 'gazelle', 0, 7)
  sick.action = 'sick'
  const recovering = place(world, 'zebra', 4, 7)
  recovering.action = 'recover'
  recovering.timer = 0
  const lion = place(world, 'lion', 9, 8)
  lion.timer = 30
  const ostrich = place(world, 'ostrich', 0, -6)
  world.animals = [hunter, world.follower!, sick, recovering, lion, ostrich]
  world.update(dt, player.focus, true)
  assert.equal(hunter.action, 'stalk')
  assert.equal(hunter.target, ostrich)
})

for (const [kind, cell] of [
  ['lion', 0],
  ['hyena', 1],
] as const) {
  test(`a ${kind} returns to its own outcrop and lies down with its group after a chase`, () => {
    const group = populate(cell, cell).filter((a) => a.herd.species === kind)
    const [hunter, patrol] = group
    assert.ok(hunter && patrol)
    const hill = hunter.herd.kopje!
    const player = new Player()
    Object.assign(player.cat, { x: hill.x + 10, z: hill.z + 11 })
    const world = new Wildlife(player.focus)
    const prey = place(world, 'gazelle', hill.x + 33, hill.z + 32)
    Object.assign(hunter, {
      x: hill.x + 20,
      z: hill.z + 21,
      action: 'stalk',
      timer: 0,
      target: prey,
      lying: 0,
    })
    Object.assign(patrol, { x: hill.x - 9, action: 'walk', timer: 15, target: hill, lying: 0 })
    world.animals = [...group, prey]
    world.update(dt, player.focus, true)
    assert.equal(group[0]?.action, 'chase')
    let returning = false,
      rested = 0
    for (let frame = 0; frame < 60 * 45; frame++) {
      world.update(dt, player.focus, true)
      if (hunter.action === 'return') returning = true
      if (returning) assert.ok(!group.some(pursuing))
      if (returning && group.every((a) => a.lying > 0.96 && a.action === 'rest')) {
        rested += dt
        if (rested >= 6) break
      }
    }
    assert.ok(returning && rested >= 6)
    for (const a of group) {
      assert.ok(distance(a, hill) < hill.r)
      assert.ok(ground(a.x, a.z) > soil(a.x, a.z) + 0.4)
      for (const b of group) if (a !== b) assert.ok(distance(a, b) >= a.clearance + b.clearance - 1e-6)
    }
  })
}

function splitHerd() {
  const world = new Wildlife()
  const player = new Player()
  const lion = place(world, 'lion', 0, 26)
  const stray = place(world, 'zebra', 15, 26)
  const first = place(world, 'zebra', -15, 26)
  const second = place(world, 'zebra', -17, 30)
  first.herd = second.herd = stray.herd
  stray.herd.count = 3
  Object.assign(lion, { action: 'chase', target: stray, timer: 0.35 })
  world.animals = [lion, stray, first, second]
  for (const a of world.animals) a.yaw = Math.PI
  const tick = () => world.update(dt, player.focus, false)
  return { tick, lion, stray, first, second }
}

test('a scattered zebra goes around the hunter to rejoin its herd and graze', () => {
  const { tick, lion, stray, first, second } = splitHerd()
  let separated = false,
    returned = false
  for (let frame = 0; frame < 60 * 23; frame++) {
    tick()
    if (stray.action === 'flee' && distance(stray, first) > 40) separated = true
    if (stray.action === 'regroup') {
      assert.ok(separated && !pursuing(lion))
      assert.ok(distance(stray, lion) > 11)
      assert.ok(distance(stray.target, first) < 8)
      returned = true
    }
    for (const peer of [first, second]) {
      assert.ok(distance(stray, peer) >= stray.clearance + peer.clearance - 1e-6)
    }
    if (returned && [first, second, stray].every((a) => a.action === 'graze')) break
  }
  assert.ok(returned)
  assert.ok(distance(stray, first) < 6 && distance(stray, second) < 8)
  assert.ok([first, second, stray].every((a) => a.action === 'graze'))
  assert.equal(stray.herd.regroup, undefined)
})

test('renewed danger interrupts the return trip, then the herd regroups again', () => {
  const { tick, lion, stray, first } = splitHerd()
  for (let frame = 0; frame < 60 * 8 && stray.action !== 'regroup'; frame++) tick()
  assert.equal(stray.action, 'regroup')
  Object.assign(lion, { x: stray.x + 7, z: stray.z, action: 'alert', timer: 60 })
  tick()
  assert.equal(stray.action, 'flee')
  assert.ok(stray.target.x < stray.x)
  lion.z = -25
  for (let frame = 0; frame < 60 * 30 && stray.herd.regroup; frame++) tick()
  assert.ok(distance(stray, first) < 7)
  assert.equal(stray.herd.regroup, undefined)
})
