import { test } from 'node:test'
import assert from 'node:assert/strict'
import { distance } from '../src/game/math.ts'
import { Player } from '../src/game/player.ts'
import {
  clearTrunks,
  lakeDistance,
  localLake,
  nearbyTrees,
  region,
  trunkRadius,
} from '../src/game/terrain.ts'
import { populate, Wildlife } from '../src/game/wildlife.ts'

const dt = 1 / 60
const baobab = region(0, 0).trees.find((t) => t.kind === 'baobab')!

test('an elephant turns before reaching a baobab and continues to the same destination', () => {
  const wildlife = new Wildlife()
  const a = populate(0, 0).find((a) => a.herd.species === 'elephant')!
  const player = new Player()
  const target = { x: baobab.x + 6, z: baobab.z }
  Object.assign(a, { x: baobab.x - 6, z: baobab.z, yaw: -Math.PI / 2, target, timer: 30, action: 'walk' })
  wildlife.animals = [a]
  for (let frame = 0; frame < 960; frame++) {
    wildlife.update(dt, player.focus, false)
    if (frame === 90) assert.ok(Math.abs(a.z - baobab.z) > 0.4)
    assert.ok(distance(a, baobab) > trunkRadius(baobab) + a.clearance + 0.1)
  }
  assert.ok(distance(a, target) < 0.5)
})

test('a fleeing gazelle skirts a trunk at speed', () => {
  const wildlife = new Wildlife()
  const a = populate(0, 0).find((a) => a.herd.species === 'gazelle')!
  const player = new Player()
  Object.assign(player.cat, { x: baobab.x, z: baobab.z + 9 })
  Object.assign(a, { x: baobab.x, z: baobab.z + 7, yaw: 0 })
  wildlife.animals = [a]
  for (let frame = 0; frame < 110; frame++) {
    wildlife.update(dt, player.focus, false)
    assert.equal(a.action, 'flee')
    assert.ok(distance(a, baobab) > trunkRadius(baobab) + a.clearance + 0.1)
  }
  assert.ok(a.z < baobab.z - 4)
})

test('another animal cannot push a stationary herd member through a trunk', () => {
  const wildlife = new Wildlife()
  const [a, b] = populate(0, 0).filter((a) => a.herd.species === 'gazelle')
  assert.ok(a && b)
  a.x = baobab.x + trunkRadius(baobab) + a.clearance
  b.x = a.x + 0.4
  b.z = a.z = baobab.z
  wildlife.animals = [a, b]
  wildlife.update(dt, new Player().focus, false)
  assert.ok(distance(a, baobab) >= trunkRadius(baobab) + a.clearance - 1e-6)
})

test('the cheetah steers around a trunk in her usual following path and catches up', () => {
  const p = new Player()
  p.mounted = false
  const tree = region(0, 0).trees[0]!
  Object.assign(p.cat, { x: tree.x, z: tree.z + 6, yaw: 0 })
  Object.assign(p.girl, { x: tree.x + 1.17, z: tree.z + 5, yaw: 0 })
  for (let frame = 0; frame < 260; frame++) {
    p.update(dt, { forward: frame < 148 ? 1 : 0, right: 0, sprint: true, mount: false, jump: false })
    assert.ok(distance(p.cat, tree) > trunkRadius(tree) + p.cat.clearance + 0.1)
  }
  assert.ok(p.cat.z < tree.z - 5)
  assert.ok(p.canMount)
})

test('a large animal can clear both trunks in a tight gap across a region boundary', () => {
  const first = region(-9, 16).trees.find((t) => t.kind === 'baobab' && t.z > 1185)!
  const second = region(-9, 17).trees.find((t) => distance(first, t) < 5.5)!
  const p = { x: (first.x + second.x) / 2, z: (first.z + second.z) / 2 }
  clearTrunks(p, 2.2)
  for (const tree of [first, second]) assert.ok(distance(p, tree) >= trunkRadius(tree) + 2.2 - 1e-6)
})

test('clearing a tree on a narrow bank keeps an elephant out of deep water', () => {
  const tree = region(-16, 38).trees.find((t) => lakeDistance(t.x, t.z) < 1.25)!
  const lake = localLake(tree.x, tree.z)!
  const d = distance(lake, tree)
  const p = { x: tree.x + (lake.x - tree.x) / d, z: tree.z + (lake.z - tree.z) / d }
  clearTrunks(p, 2.2)
  assert.ok(lakeDistance(p.x, p.z) >= 0.978)
  assert.ok(distance(p, tree) >= trunkRadius(tree) + 2.2 - 1e-6)
})

test('herds stay clear of trees in a dense grove', () => {
  const wildlife = new Wildlife()
  const player = new Player()
  const grove = region(-24, 19)
  assert.ok(grove.trees.length >= 20)
  Object.assign(player.cat, { x: grove.x, z: grove.z })
  for (let frame = 0; frame < 1200; frame++) {
    wildlife.update(1 / 30, player.focus, frame > 600)
    if (frame % 10 !== 0) continue
    for (const a of wildlife.animals)
      for (const t of nearbyTrees(a, a.clearance))
        assert.ok(distance(t, a) >= trunkRadius(t) + a.clearance - 1e-6)
  }
})
