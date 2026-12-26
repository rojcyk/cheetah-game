import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Player } from '../src/game/player.ts'
import { distance } from '../src/game/math.ts'
import {
  cell,
  lakeDistance,
  obstacleRadius,
  obstacles,
  region,
  rockCover,
  trailDistance,
  trailWidth,
} from '../src/game/terrain.ts'
import { populate, sickAnimal, Wildlife } from '../src/game/wildlife.ts'
import { Dungeon } from '../src/game/dungeon.ts'

const dt = 1 / 60

test('patients are sparse, deterministic, and have clear space to stand up', () => {
  const blocks = new Set<string>()
  const species = new Set<string>()
  for (let ix = -12; ix < 12; ix++)
    for (let iz = -12; iz < 12; iz++) {
      const group = populate(ix, iz)
      const a = sickAnimal(ix, iz, group)
      if (!a) continue
      assert.deepEqual(a, sickAnimal(ix, iz, populate(ix, iz)))
      assert.equal(cell(a.x), ix)
      assert.equal(cell(a.z), iz)
      const id = Math.floor(ix / 2) + ',' + Math.floor(iz / 2)
      assert.ok(!blocks.has(id))
      blocks.add(id)
      species.add(a.herd.species)
      assert.ok(lakeDistance(a.x, a.z) > 1.27)
      assert.equal(rockCover(a.x, a.z), 0)
      assert.ok(trailDistance(a.x, a.z) > trailWidth(a.x, a.z) + 1.49)
      for (const o of obstacles(a, 5)) assert.ok(distance(a, o) >= obstacleRadius(o) + 3.5)
      assert.ok(group.every((b) => distance(a, b) >= b.clearance + 4))
    }
  assert.ok(blocks.size > 60 && blocks.size < 120)
  assert.deepEqual(species, new Set(['zebra', 'gazelle', 'lion', 'hyena']))
})

for (const mounted of [true, false]) {
  test('a nearby grounded player can heal once ' + (mounted ? 'while riding' : 'on foot'), () => {
    const player = new Player()
    player.mounted = mounted
    const wildlife = new Wildlife()
    const advance = (n = 1) => {
      for (let i = 0; i < n; i++) wildlife.update(dt, player.focus, true, mounted ? undefined : player.cat)
    }
    advance()
    const a = wildlife.patient!
    const { x, z } = a
    assert.equal(a.herd.species, 'zebra')
    assert.equal(wildlife.heal(player), undefined)
    player.relocate({ x: x - 3.5, z }, 0)
    advance(180)
    assert.equal(a.action, 'sick')
    assert.equal(a.speed, 0)
    assert.equal(a.lying, 1)
    assert.equal(distance(a, { x, z }), 0)
    assert.ok(!wildlife.animals.some((b) => b.action === 'stalk' && b.target === a))
    assert.equal(wildlife.healable(player), a)
    player.lift = 1
    assert.equal(wildlife.heal(player), undefined)
    player.relocate({ x, z }, 0, new Dungeon(region(0, 0).cave!, false))
    assert.equal(wildlife.heal(player), undefined)
    player.relocate({ x: x - 3.5, z }, 0)
    assert.equal(wildlife.heal(player), a)
    assert.equal(wildlife.heal(player), undefined)
    advance(48)
    assert.equal(wildlife.rescuedAnimal, a)
    assert.ok(a.lying > 0 && a.lying < 1)
    advance(55)
    assert.equal(a.lying, 0)
    assert.ok(a.headDown < 0.01)
    advance(210)
    assert.equal(wildlife.rescuedAnimal, undefined)
    assert.notEqual(a.action, 'recover')
    assert.notEqual(a.action, 'sick')
    player.relocate({ x: 600, z: 30 }, 0)
    advance()
    assert.ok(!wildlife.animals.includes(a))
    player.relocate({ x: x - 3.5, z }, 0)
    advance()
    assert.equal(wildlife.patient, undefined)
    assert.equal(wildlife.heal(player), undefined)
  })
}
