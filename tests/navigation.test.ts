import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { Cheetah } from '../src/models/cheetah.ts'
import { ChaseCamera } from '../src/render/camera.ts'
import { FieldCamera } from '../src/render/lens.ts'
import { distance } from '../src/game/math.ts'
import { Player } from '../src/game/player.ts'
import {
  clearTrunks,
  lakeDistance,
  localLake,
  nearbyTrees,
  outcrop,
  region,
  rockCover,
  ground,
  soil,
  trunkRadius,
  waterDepth,
} from '../src/game/terrain.ts'
import { populate, Wildlife } from '../src/game/wildlife.ts'

const dt = 1 / 60
const baobab = region(0, 0).trees.find((t) => t.kind === 'baobab')!

test('elephants, giraffes and gazelles route around the outcrop and reach the far side', () => {
  const hill = region(0, 0).kopje!
  const player = new Player()
  for (const kind of ['elephant', 'giraffe', 'gazelle']) {
    const world = new Wildlife()
    const a = world.animals.find((a) => a.herd.species === kind)!
    const target = { x: hill.x + 13, z: hill.z }
    Object.assign(a, { x: hill.x - 12, z: hill.z, target, yaw: -Math.PI / 2, timer: 50, action: 'walk' })
    world.animals = [a]
    for (let i = 0; i < 45 / dt && distance(a, target) > 0.5; i++) {
      world.update(dt, player.focus, false)
      assert.equal(rockCover(a.x, a.z), 0, kind)
      assert.ok(distance(a, hill) > hill.r + a.clearance)
    }
    assert.ok(distance(a, target) < 0.5, kind)
  }
})

test('a saved gazelle stays below the rocks when the rider climbs, then catches up', () => {
  const player = new Player()
  const world = new Wildlife(player.focus, { species: 'gazelle', male: false, ix: 0, iz: 0 })
  const a = world.follower!
  world.animals = [a]
  const k = region(0, 0).kopje!
  for (const dest of [k, { x: k.x + 13, z: k.z }]) {
    player.relocate(dest, -Math.PI / 2)
    for (let i = 0; i < 720; i++) {
      world.update(dt, player.focus, false)
      assert.equal(rockCover(a.x, a.z), 0)
    }
  }
  assert.ok(distance(a, player.focus) < 4.2)
})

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

const sprint = { forward: 1, right: 0, sprint: true, mount: false, jump: false }

test('a head-on approach curves around the trunk without steering or clipping', () => {
  for (const mounted of [true, false]) {
    const p = new Player()
    p.mounted = mounted
    const x = baobab.x
    Object.assign(p.focus, { x, z: baobab.z + 6, yaw: 0 })
    for (let frame = 0; frame < (mounted ? 65 : 165); frame++) {
      p.update(dt, sprint)
      assert.ok(distance(p.focus, baobab) >= trunkRadius(baobab) + p.focus.clearance - 1e-6)
    }
    assert.ok(p.focus.z < baobab.z - 2)
    assert.equal(p.focus.yaw, 0)
    assert.ok(p.focus.speed > 4)
  }
})

test('a sprint clears a stationary animal without pushing it', () => {
  const p = new Player()
  Object.assign(p.cat, { x: 0, z: 28, yaw: 0 })
  const elephant = populate(0, 0).find((a) => a.herd.species === 'elephant')!
  Object.assign(elephant, { x: 1.1, z: 20, action: 'graze' })
  // Isolate player steering. A live elephant will also step away from the cat.
  for (let i = 0; i < 120; i++) {
    p.update(dt, sprint, [elephant])
    assert.ok(distance(p.cat, elephant) >= elephant.clearance + p.cat.clearance - 1e-6)
  }
  assert.ok(p.cat.z < 15)
  assert.ok(p.cat.speed > 10)
  assert.equal(elephant.x, 1.1)
  assert.equal(elephant.z, 20)
})

test('the rider runs through the lake, keeps her mount’s head clear and exits on the far bank', () => {
  const p = new Player()
  const cat = new Cheetah(),
    head = cat.root.getObjectByName('head')!
  const lake = localLake(-11, -2)!
  Object.assign(p.cat, { x: -11, z: -2, yaw: 0 })
  let deepest = 0
  for (let i = 0; i < 149; i++) {
    p.update(dt, sprint)
    cat.update(p, i * dt)
    const muzzle = head.localToWorld(new Vector3(0, -0.08, -0.31))
    if (waterDepth(muzzle.x, muzzle.z) > 0) assert.ok(muzzle.y > lake.level + 0.08)
    deepest = Math.max(deepest, waterDepth(p.cat.x, p.cat.z))
  }
  assert.ok(deepest > 0.8 && deepest < 1)
  assert.ok(p.cat.z < -31 && p.cat.speed > 5)
  assert.equal(waterDepth(p.cat.x, p.cat.z), 0)
})

test('the girl and cheetah can cross the whole kopje without jumping', () => {
  for (const mounted of [true, false]) {
    const p = new Player()
    p.mounted = mounted
    Object.assign(p.focus, { x: 14, z: -14, yaw: 0 })
    let highest = 0
    for (let i = 0; i < 300; i++) {
      p.update(dt, { ...sprint, sprint: !mounted })
      const { x, z } = p.focus
      highest = Math.max(highest, ground(x, z) - soil(x, z))
      assert.equal(p.lift, 0)
    }
    assert.ok(highest > 2 && p.focus.z < -32)
  }
})

test('a sprint jump clears the mesa in one arc with the rider and both cameras following', () => {
  const { x, z } = outcrop(-1, -1)!
  const p = new Player()
  const cat = new Cheetah()
  const view = new ChaseCamera('locked')
  const lens = new FieldCamera()
  p.relocate({ x, z }, -Math.PI / 2)
  view.arrive(p)
  view.resize(844, 390)
  for (let i = 0; i < 24; i++) {
    p.update(dt, sprint)
    view.update(p, dt)
  }
  const takeoff = p.catFooting().y
  let apex = takeoff
  let gap = 0
  let previous = takeoff
  for (let i = 0; i < 120; i++) {
    p.update(dt, { ...sprint, jump: i === 0 || i === 65 })
    const saddle = cat.update(p, i * dt)
    view.update(p, dt)
    view.camera.updateMatrixWorld()
    const y = cat.root.position.y
    // The face drops several metres between strides. Neither the speed
    // nor the flight path should respond to the rock passing underneath.
    if (i < 25) assert.ok(p.cat.speed > 14 && y > takeoff)
    assert.ok(Math.abs(y - previous) < 0.41)
    assert.ok(Math.abs(p.jumpSlope) <= 1)
    assert.ok(Math.abs(lens.update(p, 1).position.y - y - 1.98) < 0.01)
    const seat = new Vector3(saddle.x, saddle.y, saddle.z).project(view.camera)
    assert.ok(Math.abs(seat.y) < 0.7)
    previous = y
    apex = Math.max(apex, y)
    gap = Math.max(gap, p.lift)
    if (i === 65) assert.ok(p.lift > 5 && p.jumpSlope < 0 && !p.canMount)
  }
  assert.ok(apex - takeoff > 1.3 && apex - takeoff < 1.55)
  assert.ok(gap > 12)
  assert.equal(p.lift, 0)
  assert.equal(p.flightY, undefined)
  assert.ok(p.canMount)
})

test('riding off a steep edge without jumping starts a fall and relocation clears it', () => {
  const { x, z } = outcrop(-1, -1)!
  const p = new Player()
  p.relocate({ x, z }, -Math.PI / 2)
  for (let i = 0; i < 55; i++) p.update(dt, sprint)
  assert.ok(p.lift > 8 && p.jumpSlope < 0)
  p.relocate({ x: 0, z: 0 }, 0)
  p.update(dt, sprint)
  assert.equal(p.flightY, undefined)
  assert.equal(p.lift, 0)
  assert.equal(p.jumpSlope, 0)
})

test('trails boost mounted movement, with speed effects exclusive to sprinting', () => {
  for (const [mounted, fast] of [
    [true, true],
    [true, false],
    [false, true],
  ] as const) {
    const p = new Player()
    p.mounted = mounted
    p.focus.yaw = -0.496
    const forward = { ...sprint, sprint: fast }
    for (let i = 0; i < (mounted && fast ? 45 : 120); i++) p.update(dt, forward)
    const target = mounted ? (fast ? 18 : 6.24) : 5.2
    assert.ok(Math.abs(p.focus.speed - target) < 0.45)
    if (mounted && fast) assert.ok(p.trailEffect > 0.95)
    else assert.equal(p.trailEffect, 0)
    p.update(dt, { ...forward, sprint: false })
    assert.equal(p.trailEffect, 0)
    Object.assign(p.focus, { x: 20, z: 0, yaw: 0 })
    for (let i = 0; i < 60; i++) p.update(dt, forward)
    assert.equal(p.trailEffect, 0)
    assert.ok(Math.abs(p.focus.speed - (mounted && fast ? 15 : 5.2)) < 0.06)
  }
})

test('the unmounted cheetah goes around a resting animal between her and the girl', () => {
  const p = new Player()
  p.mounted = false
  Object.assign(p.cat, { x: 0, z: 30, yaw: 0 })
  Object.assign(p.girl, { x: 1.17, z: 18, yaw: 0 })
  const other = populate(0, 0).find((a) => a.herd.species === 'lion')!
  Object.assign(other, { x: 0, z: 24 })
  for (let i = 0; i < 280; i++) {
    p.update(dt, { ...sprint, forward: 0 }, [other])
    assert.ok(distance(p.cat, other) >= p.cat.clearance + other.clearance)
  }
  assert.ok(p.canMount)
})
