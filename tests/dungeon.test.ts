import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Caves, Dungeon } from '../src/game/dungeon.ts'
import { clamp, distance, type Point } from '../src/game/math.ts'
import { bracketLength, cavePlan, floorY, tunnelEnd } from '../src/game/passage.ts'
import { Player, type Input } from '../src/game/player.ts'
import { cell, entrance, lakeDistance, region } from '../src/game/terrain.ts'
import { Wildlife } from '../src/game/wildlife.ts'
import { ChaseCamera } from '../src/render/camera.ts'

const dt = 1 / 60
const ride: Input = { forward: 1, right: 0, sprint: false, jump: false, mount: false }
const still = { ...ride, forward: 0 }
const start = region(0, 0).cave!
const {
  inside,
  clearanceAt,
  descent,
  junctions,
  gate: { x: gateX, z: gateZ },
} = cavePlan(start.seed)

function play(mounted: boolean) {
  const player = new Player(),
    wildlife = new Wildlife(),
    caves = new Caves()
  player.mounted = mounted
  const tick = (input: Input = still, interact = false) => {
    player.update(dt, input, player.dungeon?.animals ?? wildlife.animals)
    const rescued = caves.update(dt, player, wildlife, interact)
    if (!player.dungeon) wildlife.update(dt, player.focus, false, player.mounted ? undefined : player.cat)
    return rescued
  }
  return { player, wildlife, caves, tick }
}

test('cave mouths are deterministic, sparse, dry and clear of trees in both hemispheres', () => {
  const species = new Set<string>()
  let count = 0
  for (let ix = -14; ix <= 14; ix++)
    for (let iz = -14; iz <= 14; iz++) {
      const { cave, trees } = region(ix, iz)
      if (!cave) continue
      count++
      assert.equal(entrance(cave.mouth)?.id, cave.id)
      assert.ok(lakeDistance(cave.mouth.x, cave.mouth.z) > 1.1)
      assert.ok(trees.every((t) => distance(cave, t) > 8 && distance(t, cave.mouth) > 6))
      const room = new Dungeon(cave, false)
      species.add(room.animals[0]!.herd.species)
      assert.equal(room.animals.length, 1)
    }
  assert.ok(count > 40 && count < 210)
  assert.equal(species.size, 8)
  assert.ok(!species.has('elephant'))
  assert.deepEqual(region(0, 0).cave, start)
})

// Use the same steering and throttle as keyboard and touch input.
function followRoute(game: ReturnType<typeof play>, route: Point[]) {
  const { player, tick } = game
  for (const to of route) {
    const p = player.focus
    for (let i = 0; i < 1800 && distance(p, to) > 1.65; i++) {
      const turn = Math.atan2(p.x - to.x, p.z - to.z) - p.yaw
      const angle = Math.atan2(Math.sin(turn), Math.cos(turn))
      tick({
        ...ride,
        right: clamp(-angle * 3, -1, 1),
        forward: Math.abs(angle) < 0.48 ? 1 : 0,
        sprint: distance(p, to) > 9,
      })
      if (!player.dungeon) return
      const { inside } = player.dungeon.plan
      assert.ok(inside(p.x, p.z, 0.12))
      assert.ok(inside(player.cat.x, player.cat.z, 0.4))
    }
    assert.ok(distance(p, to) <= 1.65, JSON.stringify({ p, to }))
  }
}

test('short routes have two turns, distinct landmarks and brief dead ends', () => {
  function length(points: Point[]) {
    return points.slice(1).reduce((sum, p, i) => sum + distance(points[i]!, p), 0)
  }
  const orders = new Set<string>()
  const lengths: number[] = []
  for (let seed = 0; seed < 128; seed++) {
    const { descent, junctions } = cavePlan(seed * 7919)
    orders.add(junctions.map((j) => j.kind).join(','))

    const mainLength = length(descent) - tunnelEnd
    lengths.push(mainLength)
    assert.ok(mainLength >= 81 && mainLength <= 110)
    const turns = descent.filter((b, i) => {
      const a = descent[i - 1],
        c = descent[i + 1]
      return a && c && Math.abs((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x)) > 0.001
    })
    assert.deepEqual(
      turns,
      junctions.map((j) => j.origin),
    )
    assert.notEqual(junctions[0]!.kind, junctions[1]!.kind)
    assert.equal(junctions.length, 2)
    for (const { origin, branch } of junctions) {
      assert.ok(descent.includes(origin))
      assert.ok(length(branch) <= 17.5)
      for (const point of branch.slice(1)) {
        assert.ok(descent.every((p) => distance(point, p) > 8))
      }
    }
  }
  assert.equal(orders.size, 20)
  assert.ok(orders.has('spring,mushrooms') && orders.has('mushrooms,spring'))
  assert.ok(Math.max(...lengths) - Math.min(...lengths) > 18)
})

test('the landmarks sit between exits and can be passed in either direction', () => {
  for (const mounted of [true, false]) {
    const game = play(mounted)
    const room = new Dungeon(start, false)
    for (const { origin, outcrop, branch } of junctions) {
      const approach = descent[descent.indexOf(origin) - 1]!
      assert.ok(!inside(outcrop.x, outcrop.z, 0))
      assert.ok(inside(origin.x, origin.z, 2))
      game.player.relocate(approach, 0, room)
      followRoute(game, [origin, ...branch.slice(1)])
      followRoute(game, [...branch].reverse().slice(1))
      assert.ok(game.player.dungeon)
      followRoute(game, [descent[descent.indexOf(origin) + 1]!])
    }
  }
})

test('changing caves varies the contour while keeping revisits and escape routes stable', () => {
  const plan = cavePlan(start.seed)
  assert.deepEqual(plan.descent, cavePlan(start.seed).descent)
  assert.deepEqual(plan.torchSites, cavePlan(start.seed).torchSites)
  assert.notDeepEqual(plan.descent, cavePlan(start.seed + 1000).descent)
  for (let seed = 0; seed < 48; seed++) {
    const plan = cavePlan(seed * 7919)
    const gateZ = plan.gate.z
    const widths = plan.descent.map((p) => plan.clearanceAt(p.x, p.z) * 2)
    assert.ok(Math.max(...widths) > 16 && Math.min(...widths) < 8)
    const heights = plan.descent.map((p) => plan.vaultHeight(p.x, p.z, plan.clearanceAt(p.x, p.z)))
    assert.ok(Math.max(...heights) - Math.min(...heights) > 3)
    for (let z = gateZ; z <= 0; z += 0.5) {
      const lane = plan.uphill(z)
      assert.ok(plan.inside(lane.x, z, 2.1))
    }
    for (const { x, z, dx, dz } of plan.torchSites) {
      assert.ok(plan.inside(x, z, 0.35))
      if (z !== gateZ) assert.ok(plan.clearanceAt(x + dx * bracketLength, z + dz * bracketLength) < 0)
    }
  }
})

test('the entrance only triggers between the torches, with no prompt or immediate re-entry', () => {
  const { player, caves, tick } = play(true)
  for (const lateral of [-2.4, 2.4, 0]) {
    const depth = lateral ? 1.3 : 3
    player.relocate(
      {
        x: start.mouth.x + Math.sin(start.yaw) * depth + Math.cos(start.yaw) * lateral,
        z: start.mouth.z + Math.cos(start.yaw) * depth - Math.sin(start.yaw) * lateral,
      },
      start.yaw,
    )
    tick(still, true)
    assert.equal(caves.prompt(player), undefined)
    assert.ok(!player.dungeon)
  }
  for (let i = 0; i < 45; i++) tick(ride)
  assert.ok(player.dungeon)
  player.cat.yaw = Math.PI
  for (let i = 0; i < 120; i++) tick(ride)
  assert.ok(!player.dungeon)
})

for (const mounted of [true, false]) {
  test('approach, descend, free a gazelle and return ' + (mounted ? 'mounted' : 'on foot'), () => {
    const game = play(mounted)
    const { player, caves, wildlife, tick } = game
    tick(still, true)
    assert.ok(!player.dungeon)
    for (let i = 0; i < 360 && !player.dungeon; i++) tick({ ...ride, sprint: true })
    const room = player.dungeon as Dungeon | undefined
    assert.ok(room)
    assert.equal(player.mounted, mounted)
    assert.ok(!player.trailEffect && !player.lift && !player.focus.speed)
    assert.ok(player.canMount)
    const animal = room.animals[0]!
    tick(still, true)
    assert.ok(!room.freed)
    followRoute(game, [...descent.slice(1, -1), { x: gateX, z: gateZ + 3 }])
    for (let i = 0; i < 60; i++) tick(ride)
    assert.ok(player.focus.z > gateZ)
    assert.ok(player.elevation(player.focus.x, player.focus.z) < floorY(gateZ + 5))
    assert.equal(caves.prompt(player), 'Free the gazelle')
    assert.equal(room.rescueAge, 0)
    assert.equal(tick(still, true), animal)
    assert.ok(room.rescueAge > 0)
    assert.equal(tick(still, true), undefined)
    assert.equal(caves.cleared.size, 1)
    assert.ok(room.freed && room.gate < 1)
    let ran = 0
    for (let i = 0; i < 4200; i++) {
      tick()
      if (!room.animals.length) break
      if (animal.speed > 4) ran++
      assert.ok(clearanceAt(animal.x, animal.z) >= animal.clearance - 0.01)
      for (const a of mounted ? [player.cat] : [player.girl, player.cat])
        assert.ok(distance(animal, a) >= animal.clearance + a.clearance - 0.01)
    }
    assert.ok(ran > 405 && !room.animals.length)
    assert.equal(room.gate, 1)
    assert.equal(room.rescueAge, 0)
    assert.equal(wildlife.animals.filter((a) => a === animal).length, 1)
    assert.ok(distance(start.mouth, animal) < 5)
    followRoute(game, descent.slice(0, -1).reverse())
    assert.ok(!player.dungeon)
    assert.equal(player.mounted, mounted)
    assert.ok(distance(player.focus, start.mouth) < 6)
    assert.ok(player.canMount)
    player.focus.yaw = start.yaw
    for (let i = 0; i < 200 && !player.dungeon; i++) tick(ride)
    assert.equal((player.dungeon as Dungeon | undefined)?.animals.length, 0)
    wildlife.update(dt, { ...player.focus, x: 1285, z: -2182 }, false)
    assert.ok(!wildlife.animals.includes(animal))
  })
}

test('all rescue species can escape without steering or a guide, including past a stationary mount', () => {
  for (let seed = 0; seed < 80; seed++) {
    const room = new Dungeon({ ...start, id: 'test', seed }, false)
    const actor = Object.assign(new Player().cat, { x: room.plan.gate.x, z: room.plan.gate.z + 2.38 })
    room.freed = true
    const animal = room.animals[0]!
    let peak = 0
    for (let i = 0; i < 4200; i++) {
      const out = room.advance(dt, [actor])
      peak = Math.max(peak, animal.speed)
      if (out) break
      assert.ok(distance(animal, actor) >= actor.clearance + animal.clearance - 1e-6)
      assert.ok(animal.z < tunnelEnd && (animal.z >= 6 || room.plan.inside(animal.x, animal.z, 0.25)))
    }
    assert.ok(peak > 8.9 && peak <= 9)
    assert.equal(room.animals.length, 0, animal.herd.species)
  }
})

test('leaving early preserves the rescue and an escape in progress finishes just once', () => {
  const { tick, caves, player, wildlife } = play(true)
  tick()
  player.relocate({ x: start.mouth.x - 1.3, z: start.mouth.z + 0.6 }, start.yaw)
  tick(still, true)
  const room = player.dungeon!
  player.cat.x = 0
  player.cat.z = -2
  tick(still, true)
  assert.equal(caves.cleared.size, 0)
  player.relocate({ x: start.mouth.x - 1.3, z: start.mouth.z + 0.6 }, start.yaw)
  tick(still, true)
  const captive = player.dungeon!.animals[0]!
  assert.equal(captive.herd.species, room.animals[0]!.herd.species)
  player.cat.x = gateX
  player.cat.z = gateZ + 3
  tick(still, true)
  player.cat.x = 0
  player.cat.z = -2
  tick(still, true)
  assert.ok(!player.dungeon)
  for (let i = 0; i < 4200 && !wildlife.animals.includes(captive); i++) tick()
  assert.equal(wildlife.animals.filter((a) => a === captive).length, 1)
  assert.equal(cell(captive.x), 0)
})

test('camera stays inside the vault on turns, and a dismounted player can mount again', () => {
  const { tick, player } = play(true)
  player.relocate({ x: 0, z: -5 }, 0, new Dungeon(start, false))
  const view = new ChaseCamera()
  view.arrive(player)
  tick({ ...still, mount: true })
  for (let i = 0; i < 240; i++) tick(ride)
  assert.ok(!player.mounted && player.canMount)
  tick({ ...still, mount: true })
  for (let i = 0; i < 90; i++) tick()
  assert.ok(player.mounted)
  view.arrive(player)
  for (let i = 0; i < 80; i++) {
    view.orbit(17, 1)
    view.update(player, dt)
    const { x, y, z } = view.camera.position
    assert.ok(inside(x, z, 0.2) && y > floorY(z))
  }
})
