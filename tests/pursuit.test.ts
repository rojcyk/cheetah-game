import { test } from 'node:test'
import assert from 'node:assert/strict'
import { distance } from '../src/game/math.ts'
import { Player } from '../src/game/player.ts'
import { pursuing } from '../src/game/pursuit.ts'
import { Wildlife, type Animal, type Species } from '../src/game/wildlife.ts'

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
