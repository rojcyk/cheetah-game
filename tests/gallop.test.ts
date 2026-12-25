import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { Player } from '../src/game/player.ts'
import { TAU } from '../src/game/math.ts'
import { Cheetah } from '../src/models/cheetah.ts'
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
