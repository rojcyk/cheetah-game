import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { Player } from '../src/game/player.ts'
import { TAU } from '../src/game/math.ts'
import { Cheetah } from '../src/models/cheetah.ts'
import { Gestures } from '../src/models/gestures.ts'
import { Rider } from '../src/models/rider.ts'
import { pawTarget, sampleGait } from '../src/models/gallop.ts'

test('sprint lengthens the spine in flight, then folds as the hind paws pass the forepaws', () => {
  const reach = sampleGait(0, 15, 0),
    gather = sampleGait(Math.PI, 15, 0)
  const length = (g: typeof reach) => g.spine.pelvis.z - g.spine.shoulders.z
  assert.ok(length(reach) - length(gather) > 0.35)
  assert.ok(gather.spine.back.y - reach.spine.back.y > 0.17)
  for (const side of [-1, 1]) {
    for (const front of [true, false]) {
      assert.ok(pawTarget(reach, front, side).height > 0.3)
      assert.ok(pawTarget(gather, front, side).height > 0.25)
    }
    const fore = pawTarget(gather, true, side)
    const hind = pawTarget(gather, false, side)
    assert.ok(gather.spine.pelvis.z + hind.reach < gather.spine.shoulders.z + fore.reach)
    assert.ok(Math.abs(hind.x) > Math.abs(fore.x))
    for (const front of [true, false]) {
      const loaded = sampleGait(front ? TAU / 4 : (TAU * 3) / 4, 15, 0)
      assert.ok(pawTarget(loaded, front, side).height < 0.005)
      assert.ok(pawTarget(loaded, !front, side).height > 0.25)
    }
  }
})

test('sprint blends away for a trot or jump', () => {
  for (const gait of [sampleGait(1, 5.2, 0), sampleGait(1, 15, 1)]) {
    assert.equal(gait.sprint, 0)
    assert.equal(gait.spine.back.pitch, 0)
    assert.equal(gait.spine.back.y, 0)
  }
})

test('a jump tucks the forelegs on takeoff, reaches on descent and cushions touchdown', () => {
  const p = new Player()
  const input = { forward: 0, right: 0, mount: false, jump: true, sprint: false }
  const poses = []
  for (let i = 0; i < 80; i++) {
    p.update(1 / 60, input)
    input.jump = false
    const gait = sampleGait(p.cat.stride, p.cat.speed, p.lift, p.jumpSlope)
    poses.push({
      fore: pawTarget(gait, true, 1),
      hind: pawTarget(gait, false, 1),
      pitch: gait.spine.back.pitch,
      landing: p.landing,
    })
  }
  const up = poses[5]!,
    down = poses[40]!
  assert.ok(up.pitch > 0 && down.pitch < 0)
  assert.ok(up.fore.height > up.hind.height && down.fore.height < down.hind.height)
  assert.ok(down.fore.reach < up.fore.reach - 0.35)
  assert.ok(poses.some((pose) => pose.landing > 0.95))
  assert.equal(p.landing, 0)
})

test('quiet time brings all four gestures, with hugs only in the saddle and no gestures in deep water', () => {
  const p = new Player()
  function watch(mounted: boolean, depth: number) {
    p.mounted = mounted
    const g = new Gestures()
    const seen = new Set<string>()
    for (let i = 0; i < 1100; i++) {
      g.update(p, i / 10, depth)
      const active = (['hug', 'yawn', 'groom', 'stretch'] as const).filter((key) => g[key] > 0.9)
      assert.ok(active.length <= 1)
      if (active[0]) seen.add(active[0])
    }
    return seen
  }
  assert.deepEqual(watch(true, 0), new Set(['hug', 'yawn', 'groom', 'stretch']))
  assert.deepEqual(watch(false, 0), new Set(['yawn', 'groom', 'stretch']))
  assert.equal(watch(true, 0.8).size, 0)
})

test('moving out of a hug releases the rider without delaying movement', () => {
  const p = new Player(),
    cat = new Cheetah()
  cat.update(p, 7)
  assert.equal(cat.update(p, 8.5).hug, 1)
  p.update(1 / 60, { forward: 1, right: 0, jump: false, mount: false, sprint: false })
  assert.ok(p.cat.speed > 0)
  cat.update(p, 8.52)
  assert.equal(cat.update(p, 8.73).hug, 0)
})

test('the cheetah lowers the saddle on both transfers without sliding her paws', () => {
  const player = new Player(),
    cat = new Cheetah()
  player.relocate({ x: 0, z: 0 }, 0)
  const standing = cat.update(player, 0).y
  const paws = ['left forepaw', 'right forepaw', 'left hind paw', 'right hind paw'].map((name) => {
    const paw = cat.root.getObjectByName(name)!
    return { paw, start: paw.getWorldPosition(new T.Vector3()) }
  })
  let t = 0
  for (const mounted of [false, true]) {
    let height = standing,
      lowest = standing
    for (let i = 0; i < 40; i++) {
      player.update(1 / 60, { forward: 0, right: 0, jump: false, sprint: false, mount: i === 0 })
      t += 1 / 60
      const { y } = cat.update(player, t)
      assert.ok(Math.abs(y - height) < 0.03)
      height = y
      lowest = Math.min(lowest, y)
      if (player.mountPhase > 0.3 && player.mountPhase < 0.65) assert.ok(standing - y > 0.11)
      for (const { paw, start } of paws)
        assert.ok(paw.getWorldPosition(new T.Vector3()).distanceTo(start) < 1e-5)
    }
    assert.equal(player.mounted, mounted)
    assert.ok(standing - lowest > 0.12 && standing - lowest < 0.17)
    assert.ok(Math.abs(height - standing) < 0.015)
  }
})

test('rider follows the moving saddle and stays connected through a banked stride', () => {
  const p = new Player(),
    cat = new Cheetah(),
    rider = new Rider()
  p.cat.speed = 15
  p.steering = 0.8
  const back = cat.root.getObjectByName('back')!
  const handTargets = [-1, 1].map((s) => new T.Vector3(s * 0.042, 0.534, -0.274))
  for (let i = 0; i < 32; i++) {
    p.cat.stride = (TAU * i) / 32
    const pose = cat.update(p, i / 90)
    rider.update(p, pose, i / 90)
    assert.ok(rider.root.position.distanceTo(new T.Vector3(pose.x, pose.y, pose.z)) < 1e-6)
    for (const [j, target] of handTargets.entries()) {
      const elbow = rider.root.getObjectByName(j === 0 ? 'left elbow' : 'right elbow')!
      const hand = elbow.localToWorld(new T.Vector3(j === 0 ? 0.018 : -0.018, -0.203, 0))
      const goal = back.localToWorld(target.clone().applyAxisAngle(new T.Vector3(0, 0, 1), pose.roll))
      assert.ok(goal.distanceTo(hand) < 0.01)
    }
  }
})

test('the hair stays rooted and responds to riding speed and crosswinds', () => {
  const rider = new Rider(),
    cat = new Cheetah(),
    p = new Player()
  p.cat.yaw = 0
  const mesh = rider.root.getObjectByProperty('isSkinnedMesh', true)
  assert.ok(mesh instanceof T.SkinnedMesh)
  const root = mesh.skeleton.bones[1]!
  const anchor = root.position.clone()
  let t = 0
  function pose(speed: number, wind: number) {
    p.cat.speed = speed
    for (let i = 0; i < 60; i++) {
      t += 1 / 60
      rider.update(p, cat.update(p, t), t, wind)
    }
    assert.ok(root.position.equals(anchor))
    return root.rotation.clone()
  }
  const rest = pose(0, 0)
  assert.ok(pose(15, 0).x < rest.x - 0.2)
  assert.ok(pose(0, 1).z > rest.z + 0.15)
  const calm = pose(0, 0)
  assert.ok(Math.abs(calm.x - rest.x) < 0.03 && Math.abs(calm.z - rest.z) < 0.03)
})
