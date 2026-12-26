import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DayClock } from '../src/game/clock.ts'
import { distance, randomSeed } from '../src/game/math.ts'
import { Player, type Input } from '../src/game/player.ts'
import { basin, lakeDistance, lakeRadius, move, region } from '../src/game/terrain.ts'
import { ChaseCamera } from '../src/render/camera.ts'
import { Wildlife } from '../src/game/wildlife.ts'

const idle: Input = { forward: 0, right: 0, sprint: false, jump: false, mount: false }
const dt = 1 / 60
function step(player: Player, frames: number, input: Partial<Input> = {}) {
  for (let i = 0; i < frames; i++) player.update(dt, { ...idle, ...input })
}

test('mounting completes at the saddle and ignores repeated presses during the hop', () => {
  const player = new Player()
  step(player, 1, { mount: true })
  assert.equal(player.mounted, false)
  step(player, 14, { mount: true })
  assert.ok(player.hopping && player.seat > 0.4 && player.seat < 0.6)
  step(player, 24)
  assert.equal(player.seat, 0)
  assert.ok(distance(player.girl, player.cat) > 1)
  step(player, 1, { mount: true })
  step(player, 35)
  assert.equal(player.seat, 1)
  assert.equal(distance(player.girl, player.cat), 0)
  assert.equal(player.riderPose({ ...player.cat, y: 1.3 }).y, 1.3)
})

test('forward follows the actor, steering is continuous, and reversing keeps the heading', () => {
  const p = new Player()
  p.cat.yaw = 0
  step(p, 60, { forward: 1 })
  assert.ok(p.cat.z < -4 && Math.abs(p.cat.x) < 0.01)
  const trot = p.cat.speed
  step(p, 35, { forward: 1, right: 1, sprint: true })
  assert.ok(p.cat.speed > 2 * trot)
  assert.ok(p.cat.yaw < -0.75 && p.cat.x > 1)
  assert.equal(distance(p.girl, p.cat), 0)
  step(p, 60)
  const { x, yaw } = p.cat
  step(p, 45, { forward: -1, sprint: true })
  assert.ok(p.cat.x < x - 0.8 && p.cat.speed < trot)
  assert.ok(Math.abs(yaw - p.cat.yaw) < 0.001)
})

test('camera follows turn-in-place across north and free look never steers the player', () => {
  const p = new Player(),
    view = new ChaseCamera()
  const tick = (n: number, input: Partial<Input> = {}) => {
    for (let i = 0; i < n; i++) {
      step(p, 1, input)
      view.update(p, dt)
    }
  }
  tick(1, { mount: true })
  tick(32)
  p.girl.yaw = Math.PI - 0.13
  view.yaw = -Math.PI + 0.02
  tick(30, { right: -1 })
  assert.ok(view.yaw > -Math.PI && view.yaw < -1.6)
  tick(60)
  const heading = p.girl.yaw
  assert.ok(Math.cos(view.yaw - heading) > 0.999)
  view.startOrbit()
  view.orbit(320, 0)
  tick(45, { forward: 1 })
  assert.ok(Math.abs(Math.cos(view.yaw - heading)) < 0.1)
  view.endOrbit()
  tick(120, { forward: 1 })
  assert.ok(Math.cos(view.yaw - heading) > 0.999 && Math.abs(p.girl.yaw - heading) < 0.001)
})

test('the mobile camera stays centred through rescue, turns and dismounting, and ignores drag and zoom', () => {
  const player = new Player()
  const wildlife = new Wildlife()
  const view = new ChaseCamera('locked')
  view.resize(390, 844)
  player.relocate({ x: 10, z: -3.4 }, -0.85)
  view.arrive(player)
  const tick = (input: Partial<Input> = {}) => {
    step(player, 1, input)
    wildlife.update(dt, player.focus, false, player.mounted ? undefined : player.cat)
    view.update(player, dt)
    view.camera.updateMatrixWorld()
    // The focal point slides from the saddle to the girl during the hop.
    const point = view.camera.position.clone()
    point.set(
      player.girl.x + (player.cat.x - player.girl.x) * player.seat,
      1.5,
      player.girl.z + (player.cat.z - player.girl.z) * player.seat,
    )
    assert.ok(Math.abs(point.project(view.camera).x) < 1e-8)
  }
  tick()
  assert.ok(wildlife.heal(player))
  for (let i = 0; i < 300; i++) tick()
  assert.ok(wildlife.follower)
  const before = view.camera.position.clone()
  view.startOrbit()
  view.orbit(190, -130)
  view.scroll(350)
  for (let i = 0; i < 60; i++) tick()
  assert.ok(view.camera.position.distanceTo(before) < 1e-6)
  const yaw = view.yaw
  for (let i = 0; i < 60; i++) tick({ forward: 1, right: 0.65 })
  assert.ok(Math.abs(view.yaw - yaw) > 0.5)
  view.endOrbit()
  view.resize(844, 390)
  tick({ mount: true })
  for (let i = 0; i < 90; i++) tick({ forward: 1, right: -0.5 })
  assert.ok(!player.mounted)
})

test('desktop wheel zoom remains available', () => {
  const player = new Player()
  const view = new ChaseCamera()
  view.update(player, dt)
  const before = view.camera.position.clone()
  view.scroll(-250)
  for (let i = 0; i < 60; i++) view.update(player, dt)
  assert.ok(view.camera.position.distanceTo(before) > 1)
})

test('jump has one apex, cannot be retriggered in air, and is only available while riding', () => {
  const p = new Player()
  step(p, 1, { jump: true })
  const heights = [p.lift]
  for (let i = 0; i < 60; i++) {
    step(p, 1, { jump: i === 20, mount: i === 25 })
    heights.push(p.lift)
  }
  assert.ok(Math.max(...heights) > 1.3 && Math.max(...heights) < 1.55)
  assert.ok(heights.slice(25).every((h, i) => h <= heights[i + 24]!))
  assert.equal(p.lift, 0)
  assert.equal(p.mounted, true)
  step(p, 1, { mount: true })
  step(p, 35)
  step(p, 1, { jump: true })
  assert.equal(p.lift, 0)
})

test('the cheetah follows a running rider on foot over several changes of direction', () => {
  const p = new Player()
  step(p, 1, { mount: true })
  step(p, 32)
  const random = randomSeed(33)
  for (let i = 0; i < 12; i++) {
    step(p, 40, { forward: 1, sprint: true, right: random() * 2 - 1 })
    step(p, 79, { forward: 1, sprint: true })
    assert.ok(distance(p.cat, p.girl) < 3.5)
  }
  step(p, 120)
  assert.ok(distance(p.girl, p.cat) < 1.7)
  assert.ok(p.canMount)
  step(p, 1, { mount: true })
  step(p, 35)
  assert.equal(p.mounted, true)
})

test('movement respects shorelines and tree trunks in distant regions', () => {
  for (let i = -25; i <= 25; i++) {
    const lake = basin(i, i)
    if (!lake) continue
    const p = { x: lake.x, z: lake.z + lake.rz * 1.2 }
    for (let i = 0; i < 120; i++) move(p, 0, -0.1)
    assert.ok(lakeRadius(lake, p.x, p.z) > 0.935)
  }
  const tree = region(0, 0).trees[0]!
  const p = { x: tree.x, z: tree.z + 1 }
  move(p, 0, -0.95)
  assert.ok(distance(tree, p) > 0.5)
})

test('predators rest on outcrops by day, track prey by night, and grazers react to danger', () => {
  const wildlife = new Wildlife()
  const elephant = wildlife.animals.find((a) => a.herd.species === 'elephant' && a.herd.lake === basin(0, 0))!
  const gazelle = wildlife.animals.find((a) => a.herd.positions)!
  assert.equal(elephant.action, 'drink')
  assert.ok(lakeDistance(elephant.x, elephant.z) < 1.1)
  const predators = wildlife.animals.filter((a) => a.predator && a.action !== 'sick')
  assert.ok(predators.length && predators.every((a) => a.action === 'rest'))
  const player = new Player()
  player.cat.x = gazelle.x + 0.8
  player.cat.z = gazelle.z
  wildlife.update(dt, player.cat, false)
  assert.equal(gazelle.action, 'flee')
  player.cat.x = player.cat.z = 0
  for (const a of wildlife.animals) if (a.predator) a.timer = 0
  wildlife.update(dt, player.cat, true)
  assert.ok(wildlife.animals.some((a) => a.action === 'stalk'))
})

test('herds stay out of deep water even while crowding and fleeing at the shore', () => {
  const wildlife = new Wildlife()
  const p = new Player()
  for (let i = 0; i < 1800; i++) {
    wildlife.update(1 / 30, p.cat, i > 1000)
    if (i % 30 === 0)
      for (const animal of wildlife.animals) {
        assert.ok(lakeDistance(animal.x, animal.z) > 0.97)
      }
  }
})

test('world clock advances one virtual hour per minute and wraps through midnight', () => {
  const clock = new DayClock()
  assert.equal(clock.period, 'Golden Hour')
  clock.update(60)
  assert.equal(clock.time, '18:27')
  clock.skip()
  assert.equal(clock.period, 'Dusk')
  clock.skip()
  assert.equal(clock.daylight, false)
  clock.update(120)
  assert.equal(clock.time, '00:00')
  clock.skip()
  assert.equal(clock.period, 'Dawn')
  assert.ok(clock.daylight)
})

test('tent sleep changes to morning under closed eyelids, holds black for three seconds and resumes time', () => {
  for (const hour of [2, 6.5, 14, 22]) {
    const clock = new DayClock()
    clock.hour = hour
    clock.sleepUntilMorning()
    assert.ok(clock.sleeping)
    assert.equal(clock.eyesOpen, 1)
    clock.update(0.45)
    assert.ok(clock.eyesOpen > 0 && clock.eyesOpen < 1)
    assert.equal(clock.hour, hour)
    clock.update(0.4)
    assert.equal(clock.eyesOpen, 0)
    clock.sleepUntilMorning()
    clock.skip()
    clock.update(2.99)
    assert.equal(clock.eyesOpen, 0)
    assert.equal(clock.period, 'Morning')
    clock.update(0.5)
    assert.ok(clock.eyesOpen > 0 && clock.eyesOpen < 1)
    clock.update(0.66)
    assert.equal(clock.eyesOpen, 1)
    assert.ok(!clock.sleeping)
    assert.equal(clock.time, '07:00')
    clock.update(60)
    assert.equal(clock.time, '08:00')
  }
})
