import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { footfall, HEEL, SOLE, strideLength, TOE } from '../src/game/footsteps.ts'
import { TAU } from '../src/game/math.ts'
import { Player } from '../src/game/player.ts'
import { Cheetah } from '../src/models/cheetah.ts'
import { Rider } from '../src/models/rider.ts'

function onFoot() {
  const player = new Player(),
    rider = new Rider(),
    cat = new Cheetah()
  player.mounted = false
  player.relocate({ x: 0, z: 0 }, 0)
  player.elevation = () => 0
  const saddle = cat.update(player, 0)
  const ankles = ['right ankle', 'left ankle'].map((name) => rider.root.getObjectByName(name)!)
  function frame(speed: number, cycle: number) {
    player.girl.speed = speed
    player.girl.stride = TAU * (cycle + 0.25)
    player.girl.z = -strideLength(speed) * cycle
    rider.update(player, saddle, cycle)
    return ankles.map((ankle) => {
      const heel = ankle.localToWorld(new Vector3(0, -SOLE, HEEL))
      const toe = ankle.localToWorld(new Vector3(0, -SOLE, TOE))
      return { heel, toe, ground: Math.min(heel.y, toe.y) }
    })
  }
  return { frame, player }
}

test('heel strikes match the sound and splash phase and the planted boot does not slide', () => {
  const { frame, player } = onFoot()
  for (const speed of [1.65, 2.45, 3.8, 5.2]) {
    for (const cycle of [-1, -0.5, 0, 0.5, 1]) {
      const foot = (cycle * 2) & 1
      const first = frame(speed, cycle)[foot]!
      assert.equal(footfall(player.girl.stride), cycle * 2 + 1)
      assert.ok(Math.abs(first.heel.y) < 1e-6 && first.toe.y > 0)
      for (let i = 1; i <= 29; i++) {
        const boot = frame(speed, cycle + i / 100)[foot]!
        assert.ok(Math.abs(boot.ground) < 1e-6)
        const offset = boot.heel.y < boot.toe.y ? boot.heel.z : boot.toe.z + HEEL - TOE
        assert.ok(Math.abs(first.heel.z - offset) < 1e-6)
      }
    }
  }
})

test('walking keeps a foot down and running has two airborne phases per cycle', () => {
  const { frame } = onFoot()
  for (const speed of [2.45, 5.2]) {
    let flying = false,
      launches = 0
    for (let i = 0; i < 120; i++) {
      const ground = Math.min(...frame(speed, i / 120).map((boot) => boot.ground))
      assert.ok(ground >= -1e-6)
      if (!flying && ground > 0.005) launches++
      flying = ground > 0.005
    }
    assert.equal(launches, speed === 2.45 ? 0 : 2)
  }
})

test('idle boots settle independently on a slope regardless of the previous stride', () => {
  const { frame, player } = onFoot()
  player.elevation = (x) => 0.25 * x
  for (const cycle of [0, 0.28, 0.7]) {
    const [right, left] = frame(0, cycle)
    assert.ok(right!.ground > 0.015 && left!.ground < -0.015)
    assert.ok(Math.abs(right!.toe.y - right!.heel.y) < 1e-6)
  }
})

function mounted() {
  const player = new Player(),
    cat = new Cheetah(),
    rider = new Rider()
  player.relocate({ x: 0, z: 0 }, 0)
  const back = cat.root.getObjectByName('back')!
  const hips = rider.root.getObjectByName('rider hips')!
  const head = rider.root.getObjectByName('rider head')!
  const ankle = rider.root.getObjectByName('right ankle')!
  const elbows = ['left elbow', 'right elbow'].map((name) => rider.root.getObjectByName(name)!)
  const zAxis = new Vector3(0, 0, 1)
  function sample(t: number) {
    const saddle = cat.update(player, t)
    rider.update(player, saddle, t)
    const toSaddle = (v: Vector3) => back.worldToLocal(v).applyAxisAngle(zAxis, -saddle.roll)
    for (const [i, elbow] of elbows.entries()) {
      const s = i === 0 ? -1 : 1
      const grip = toSaddle(elbow.localToWorld(new Vector3(-s * 0.018, -0.203, 0)))
      assert.ok(grip.distanceTo(new Vector3(s * 0.042, 0.534, -0.274)) < 0.01)
    }
    const pelvis = hips.getWorldPosition(new Vector3())
    const eyes = head.getWorldPosition(new Vector3())
    const lean = eyes
      .clone()
      .sub(pelvis)
      .applyAxisAngle(new Vector3(0, 1, 0), -saddle.yaw)
    return {
      lean: -lean.z,
      head: eyes,
      seat: toSaddle(pelvis),
      boot: toSaddle(ankle.getWorldPosition(new Vector3())),
    }
  }
  return { player, sample }
}

test('sprint flexes the legs against the saddle and steadies the head through both suspension phases', () => {
  const { player, sample } = mounted()
  player.cat.speed = 15
  const frames = Array.from({ length: 48 }, (_, i) => {
    player.cat.stride = (TAU * i) / 48
    return sample(i / 144)
  })
  const range = (values: number[]) => Math.max(...values) - Math.min(...values)
  assert.ok(frames[0]!.seat.y > frames[24]!.seat.y + 0.08)
  assert.ok(range(frames.map((f) => f.boot.y)) < 0.045)
  assert.ok(frames.every((f) => f.boot.x > 0.36 && f.boot.x < 0.42))
  assert.ok(range(frames.map((f) => f.head.z)) < 0.18)
  assert.ok(range(frames.map((f) => f.head.y)) < 0.11)
})

test('the rider folds, braces with the heels and recovers without losing her grip on a standing or running jump', () => {
  for (const sprint of [false, true]) {
    const { player, sample } = mounted()
    const input = { forward: sprint ? 1 : 0, sprint, right: 0, jump: false, mount: false }
    for (let i = 0; i < 60; i++) player.update(1 / 60, input)
    const frames = Array.from({ length: 66 }, (_, i) => {
      player.update(1 / 60, { ...input, jump: i === 0, right: sprint ? 0.28 : 0 })
      return { ...sample(1 + i / 60), slope: player.jumpSlope, impact: player.landing }
    })
    const climb = frames.find((f) => f.slope > 0.4 && f.slope < 0.5)!
    const descent = frames.find((f) => f.slope < -0.6)!
    const landing = frames.find((f) => f.impact > 0.97)!
    assert.ok(climb.lean > descent.lean + 0.09)
    assert.ok(climb.boot.z > descent.boot.z + 0.085)
    assert.ok(landing.seat.y < climb.seat.y - 0.02)
    for (let i = 1; i < frames.length; i++) assert.ok(Math.abs(frames[i]!.lean - frames[i - 1]!.lean) < 0.08)
    if (!sprint) assert.ok(frames.at(-1)!.lean < 0.11)
  }
})

test('mounts and dismounts swing one boot over the cantle with the other braced on the chosen side', () => {
  for (const side of [1, -1]) {
    const player = new Player(),
      cat = new Cheetah(),
      rider = new Rider()
    const yaw = 1.18
    player.relocate({ x: 0, z: 0 }, yaw)
    const obstacle = { ...player.girl, x: 1.35 * Math.cos(yaw), z: -1.35 * Math.sin(yaw) }
    const brace = side === 1 ? 'right' : 'left'
    const boot = rider.root.getObjectByName(side === 1 ? 'left ankle' : 'right ankle')!
    const support = rider.root.getObjectByName(brace + ' ankle')!
    const elbow = rider.root.getObjectByName(brace + ' elbow')!
    const back = cat.root.getObjectByName('back')!
    const local = (v: Vector3) => back.worldToLocal(v).sub(new Vector3(0, 0.366, 0))
    let time = 0
    for (const gettingOn of [false, true]) {
      let crossed = false
      let previous: Vector3 | undefined
      for (let i = 0; i < 70; i++) {
        const input = { forward: 0, right: 0, jump: false, sprint: false, mount: i === 0 }
        player.update(1 / 60, input, side === 1 ? [] : [obstacle])
        time += 1 / 60
        rider.update(player, cat.update(player, time), time)
        assert.equal(player.mounted, gettingOn)
        const ankle = local(boot.getWorldPosition(new Vector3()))
        const planted = local(support.getWorldPosition(new Vector3()))
        assert.ok(planted.x * side > 0.34)
        if (previous) assert.ok(ankle.distanceTo(previous) < 0.2)
        previous = ankle
        if (Math.abs(ankle.x) < 0.2) {
          const toe = local(boot.localToWorld(new Vector3(0, -SOLE, TOE)))
          const grip = local(elbow.localToWorld(new Vector3(-side * 0.018, -0.203, 0)))
          assert.ok(toe.y > 0.1 && toe.z > 0.39)
          assert.ok(grip.distanceTo(new Vector3(side * 0.042, 0.168, -0.274)) < 0.015)
          crossed = true
        }
        if (!player.hopping) break
      }
      assert.ok(crossed && !player.hopping)
      if (gettingOn) assert.ok(previous!.x * side < -0.36 && previous!.y < -0.32)
      else assert.ok(previous!.x * side > 0.9 && previous!.y < -0.9)
    }
  }
})
