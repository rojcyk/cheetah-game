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

test('map markers match the encounter after streaming, then stay gone after healing and revisiting', () => {
  for (const x of [-30, 40]) {
    const w = new Wildlife()
    const p = new Player()
    const count = w.animals.length
    const sites = []
    for (let i = x; i < x + 2; i++)
      for (let j = -18; j < -16; j++) {
        const point = w.patientAt(i, j)
        if (point) sites.push(point)
      }
    assert.equal(sites.length, 1)
    assert.equal(w.animals.length, count)
    const point = sites[0]!
    const ix = cell(point.x),
      iz = cell(point.z)
    p.relocate({ x: point.x - 3, z: point.z }, 0)
    w.update(dt, p.focus, false)
    assert.equal(distance(point, w.healable(p)!), 0)
    assert.ok(w.heal(p))
    assert.equal(w.patientAt(ix, iz), undefined)
    p.relocate({ x: 0, z: 0 }, 0)
    w.update(dt, p.focus, false)
    assert.equal(w.patientAt(ix, iz), undefined)
    assert.equal(w.animals.length, count + 1)
  }
})

test('each sampled 144 m square has one deterministic patient with clear space to stand up', () => {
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
  assert.equal(blocks.size, 144)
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
    assert.equal(wildlife.follower, a)
    assert.equal(wildlife.animals.filter((b) => b === a).length, 1)
    assert.ok(distance(a, player.focus) < 30)
    player.relocate({ x: x - 3.5, z }, 0)
    advance()
    assert.equal(wildlife.patient, undefined)
    assert.equal(wildlife.heal(player), undefined)
  })
}

test('switching companions after a long relocation retires a patient still getting up out of range', () => {
  const player = new Player()
  const w = new Wildlife()
  const approach = (x: number, z: number) => {
    player.relocate({ x: x - 3.5, z }, -Math.PI / 2)
    w.update(dt, player.focus, false)
  }
  approach(13, -3.4)
  const first = w.heal(player)!
  assert.ok(first)
  approach(900, 0)
  const next = w.animals.find((a) => a.action === 'sick')!
  approach(next.x, next.z)
  assert.equal(w.heal(player), next)
  assert.equal(w.follower, next)
  assert.ok(!w.animals.includes(first))
})

test('the last healed animal keeps up through turns, yields to a new pet and retires with its new home', () => {
  const player = new Player()
  const w = new Wildlife()
  const tick = () => w.update(dt, player.focus, false, player.mounted ? undefined : player.cat)
  player.relocate({ x: 10, z: -3.4 }, -1.6)
  tick()
  const first = w.heal(player)!
  assert.ok(first)
  for (let i = 0; i < 1540; i++) {
    player.update(
      dt,
      {
        forward: i >= 120 && i < 1450 ? 1 : 0,
        right: i > 500 && i < 565 ? 0.28 : 0,
        jump: false,
        sprint: true,
        mount: false,
      },
      w.animals,
    )
    tick()
    assert.ok(distance(first, player.focus) >= first.clearance + player.focus.clearance - 0.01)
    assert.equal(w.follower, first)
  }
  assert.ok(player.focus.x > 270)
  assert.ok(distance(first, player.focus) < 5)
  assert.equal(first.speed, 0)
  assert.equal(w.animals.filter((a) => a === first).length, 1)
  const next = w.animals.find((a) => a.action === 'sick')!
  player.mounted = false
  player.relocate({ x: next.x - 3.5, z: next.z }, -1.57)
  tick()
  assert.equal(w.heal(player), next)
  assert.equal(w.follower, next)
  assert.equal(w.animals.filter((a) => a === first).length, 1)
  for (let i = 0; i < 540; i++) {
    player.update(
      dt,
      { forward: i > 120 ? 1 : 0, right: 0, jump: false, sprint: true, mount: false },
      w.animals,
    )
    tick()
  }
  assert.ok(distance(next, player.focus) < 8)
  player.relocate({ x: -1300, z: -400 }, 0)
  tick()
  assert.ok(!w.animals.includes(first))
  assert.equal(w.animals.filter((a) => a === next).length, 1)
})
