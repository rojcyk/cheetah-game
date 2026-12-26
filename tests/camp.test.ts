import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as T from 'three'
import { Dungeon } from '../src/game/dungeon.ts'
import { distance } from '../src/game/math.ts'
import { Player, type Input } from '../src/game/player.ts'
import { region } from '../src/game/terrain.ts'
import { Wildlife, patients } from '../src/game/wildlife.ts'
import { Campsite } from '../src/render/campsite.ts'
import { ChaseCamera } from '../src/render/camera.ts'
import { TorchFire } from '../src/render/fire.ts'

const idle: Input = { forward: 0, right: 0, mount: false, sprint: false, jump: false }
const dt = 1 / 60

function fixture(species?: (typeof patients)[number]) {
  const p = new Player()
  const w = new Wildlife(p.cat, species && { species, male: false, ix: 0, iz: 0 })
  function tick(frames = 1, input: Partial<Input> = {}) {
    for (let i = 0; i < frames; i++) {
      p.update(dt, { ...idle, ...input }, w.animals)
      w.update(dt, p.focus, false, p.mounted ? undefined : p.cat, p.camp)
    }
  }
  tick(1, { mount: true })
  tick(45)
  return { p, w, tick }
}

test('camping is available on foot on dry land, and a failed placement preserves the previous site', () => {
  const { p, tick } = fixture()
  assert.equal(p.campAction, 'Set up camp')
  tick(1, { camp: true })
  const camp = p.camp
  assert.ok(camp)
  assert.equal(p.campAction, 'Sit by fire')
  tick(1, { camp: true })
  tick(65)
  assert.equal(p.sitPose, 1)
  assert.equal(p.campAction, 'Stand up')
  tick(1, { forward: 1 })
  assert.equal(p.sitting, false)
  p.relocate({ x: -13, z: -19 }, 0)
  tick(1, { camp: true })
  assert.equal(p.campAction, 'Find open ground')
  assert.equal(p.camp, camp)
  p.relocate({ x: 0, z: -5 }, 0, new Dungeon(region(0, 0).cave!, false))
  p.update(dt, { ...idle, camp: true })
  assert.equal(p.campAction, undefined)
  assert.equal(p.camp, camp)
  p.relocate({ x: 0, z: 13 }, 0)
  tick(1, { camp: true })
  assert.ok(p.camp && p.camp !== camp)
})

test('the tent is entered from a seat and looks out on camp until returning to that seat', () => {
  const { p, w, tick } = fixture('zebra')
  tick(1, { camp: true })
  const camp = p.camp!
  tick(1, { tent: true })
  assert.equal(p.inTent, false)
  tick(1, { camp: true })
  tick(340)
  const seat = { ...p.girl }
  assert.equal(p.tentAction, 'Enter tent')
  for (const mode of ['orbit', 'locked'] as const) {
    const view = new ChaseCamera(mode)
    if (mode === 'locked') view.resize(390, 844)
    else view.resize(1440, 900)
    view.update(p, 2)
    const outside = view.camera.position.clone()
    tick(1, { tent: true })
    tick(90, { forward: 1, right: -1, mount: true, jump: true })
    assert.equal(p.tentAction, 'Back to fire')
    assert.equal(p.campAction, undefined)
    assert.ok(p.inTent && p.sitting && !p.mounted)
    assert.equal(w.freeCompanion(p), false)
    assert.equal(w.follower!.lying, 1)
    assert.equal(p.sleepPose, 1)
    view.update(p, dt)
    const { camera } = view
    const eye = camera.position.clone()
    assert.ok(distance(eye, camp.tent) < 0.5)
    assert.ok(distance(eye, p.focus) < 0.01)
    camera.updateMatrixWorld()
    for (const { x, z } of [camp, p.cat]) {
      const projection = new T.Vector3(x, p.elevation(x, z) + 0.4, z).project(camera)
      assert.ok(Math.max(Math.abs(projection.x), Math.abs(projection.y), Math.abs(projection.z)) < 1)
    }
    const yaw = view.yaw
    view.orbit(3000, 1000)
    view.scroll(3000)
    view.update(p, dt)
    assert.equal(view.yaw === yaw, mode === 'locked')
    assert.ok(camera.position.equals(eye))
    tick(1, { tent: true })
    view.update(p, 2)
    assert.ok(!p.inTent && p.sitting)
    assert.ok(distance(p.focus, seat) < 0.001)
    assert.ok(camera.position.distanceTo(outside) < 0.02)
  }
  tick(1, { tent: true })
  p.relocate({ x: 17, z: 7 }, 0)
  assert.ok(!p.sitting && !p.inTent)
})

for (const species of patients) {
  test(
    'the cheetah and rescued ' + species + ' sleep at camp, wake on mounting and ride away together',
    () => {
      const { p, w, tick } = fixture(species)
      const follower = w.follower!
      tick(1, { camp: true })
      const camp = p.camp
      assert.ok(camp)
      tick(1, { camp: true })
      for (let i = 0; i < 360; i++) {
        tick()
        assert.ok(distance(p.cat, camp) >= 1.71)
        assert.ok(distance(follower, camp) >= 1.2 + follower.clearance - 0.001)
      }
      assert.ok(distance(p.cat, camp.bed) < 0.06)
      assert.equal(p.sleepPose, 1)
      assert.ok(p.sleepTime > 0)
      assert.equal(follower.lying, 1)
      assert.equal(follower.action, 'rest')
      assert.ok(distance(follower, p.cat) > follower.clearance + p.cat.clearance)
      tick(1, { mount: true })
      tick(60)
      assert.equal(p.mounted, true)
      assert.equal(p.sitting, false)
      assert.equal(p.campAction, undefined)
      assert.equal(p.sleepPose, 0)
      assert.equal(p.sleepTime, 0)
      assert.equal(follower.lying, 0)
      tick(280, { forward: 1 })
      assert.ok(distance(p.cat, camp) > 15)
      assert.ok(distance(p.cat, follower) < 7)
      assert.equal(p.camp, camp)
    },
  )
}

test('a follower gets up for a nearby replacement camp and follows when the girl walks away', () => {
  const { p, w, tick } = fixture('zebra')
  const follower = w.follower!
  tick(1, { camp: true })
  const original = p.camp!
  tick(360)
  assert.equal(follower.lying, 1)
  tick(130, { forward: -1 })
  tick(10)
  assert.equal(follower.lying, 1)
  assert.equal(p.campAction, 'Set up camp')
  tick(1, { camp: true })
  assert.ok(p.camp && p.camp !== original)
  tick(30)
  assert.equal(follower.lying, 0)
  tick(360)
  assert.equal(follower.lying, 1)
  assert.ok(distance(follower, p.camp) < 5)
  tick(330, { forward: -1 })
  assert.equal(p.mounted, false)
  assert.equal(p.sleepPose, 0)
  assert.equal(follower.lying, 0)
  assert.ok(distance(p.cat, p.girl) < 5)
  assert.ok(distance(follower, p.girl) < 5)
})

test('animals cannot stand on the flames when a herd streams into camp', () => {
  const { p, w, tick } = fixture()
  tick(1, { camp: true })
  const camp = p.camp!
  const visitor = w.animals.find((a) => !a.guardian && a.action !== 'sick')!
  visitor.x = camp.x
  visitor.z = camp.z
  for (let i = 0; i < 180; i++) {
    tick()
    assert.ok(distance(visitor, camp) >= visitor.clearance + 1.199)
  }
})

test('relocating camp retires the old meshes and fire emitters', () => {
  const { p, tick } = fixture()
  const scene = new T.Scene()
  const fire = new TorchFire(scene, false)
  const camp = new Campsite(scene, fire)
  tick(1, { camp: true })
  const old = p.camp!
  camp.update(old, 0, 0)
  fire.update(0, 0, 0)
  const root = scene.getObjectByName('Camp')!
  const meshes = [...root.children]
  let disposed = 0
  for (const part of meshes)
    if (part instanceof T.Mesh) part.geometry.addEventListener('dispose', () => disposed++)
  assert.ok(meshes.length > 0)
  const flames = scene.children.find(
    (o) => o instanceof T.Mesh && o.geometry instanceof T.InstancedBufferGeometry,
  ) as T.Mesh<T.InstancedBufferGeometry>
  const count = flames.geometry.instanceCount
  assert.ok(count > 0)
  p.relocate({ x: 0, z: 13 }, 0)
  tick(1, { camp: true })
  camp.update(p.camp, 0, 13)
  fire.update(0, 13, 1)
  assert.equal(disposed, meshes.length)
  assert.equal(root.children.length, meshes.length)
  assert.equal(flames.geometry.instanceCount, count)
  const centers = flames.geometry.getAttribute('center')
  for (let i = 0; i < count; i++) assert.ok(Math.hypot(centers.getX(i) - old.x, centers.getZ(i) - old.z) > 6)
})
