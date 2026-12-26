import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { populate, Wildlife } from '../src/game/wildlife.ts'
import { placeYoung } from '../src/game/young.ts'
import { Player } from '../src/game/player.ts'
import { browseCycle } from '../src/game/browse.ts'
import { Fauna } from '../src/models/animals.ts'
import { shapes } from '../src/models/wildlifeArt.ts'
import type { Species } from '../src/game/wildlife.ts'

test('excess animal rigs release bone textures without disposing the shared geometry', () => {
  const scene = new T.Scene()
  const fauna = new Fauna(scene)
  const sample = populate(0, 0)[0]!
  const herd = Array.from({ length: 12 }, (_, x) => ({ ...sample, x, male: false }))
  let released = 0
  fauna.update(herd, sample, 0)
  scene.traverse((part) => {
    if (!(part instanceof T.SkinnedMesh)) return
    part.geometry.addEventListener('dispose', () => assert.fail('species geometry was released'))
    part.skeleton.computeBoneTexture()
    part.skeleton.boneTexture!.addEventListener('dispose', () => released++)
  })
  fauna.update([], sample, 1)
  assert.equal(released, 8)
  assert.equal(scene.children.length, 0)
})

test('each wildlife variant shares a coat, animates independently and returns to the pool', () => {
  const scene = new T.Scene()
  const fauna = new Fauna(scene)
  const focus = { x: 0, z: 0 }
  const sample = populate(0, 0)[0]!
  for (const species of Object.keys(shapes) as Species[]) {
    for (const male of [false, true]) {
      const first = { ...sample, ...focus, male, herd: { ...sample.herd, species } }
      const second = { ...first, x: 4, speed: 5, stride: 1.9 }
      fauna.update([first, second], focus, 1)
      scene.updateMatrixWorld()
      const meshes: T.SkinnedMesh[] = []
      scene.traverse((obj) => {
        if (obj instanceof T.SkinnedMesh) meshes.push(obj)
      })
      assert.equal(meshes.length, 2)
      const a = meshes[0]!,
        b = meshes[1]!
      assert.equal(a.geometry, b.geometry)
      assert.notEqual(a.skeleton, b.skeleton)
      assert.ok(b.skeleton.bones.every((bone) => bone.matrixWorld.elements.every(Number.isFinite)))
      const w = a.geometry.getAttribute('skinWeight')
      for (let i = 0; i < w.count; i++) {
        const sum = w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i)
        assert.ok(Math.abs(1 - sum) < 0.00001)
      }
      const roots = new Set(scene.children)
      fauna.update([], focus, 2)
      assert.equal(scene.children.length, 0)
      fauna.update([{ ...first }, { ...second }], focus, 3)
      assert.deepEqual(new Set(scene.children), roots)
      fauna.update([], focus, 4)
    }
  }
})

test('young animals have their own designs and reuse a single spare rig per species', () => {
  const scene = new T.Scene()
  const fauna = new Fauna(scene)
  const sample = populate(0, 0).find((a) => !a.male && a.herd.species === 'elephant')!
  const calf = placeYoung(sample, [sample])!
  const skinFor = (a: typeof sample) => {
    fauna.update([a], a, 0)
    scene.updateMatrixWorld()
    const skin = scene.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh
    assert.ok(skin.skeleton.bones.every((b) => b.matrixWorld.elements.every(Number.isFinite)))
    fauna.update([], a, 1)
    return skin
  }
  for (const species of Object.keys(shapes) as Species[]) {
    const adult = {
      ...sample,
      herd: { ...sample.herd, species },
      predator: species === 'lion' || species === 'hyena',
    }
    const young = { ...calf, herd: adult.herd, guardian: adult, predator: adult.predator }
    const model = skinFor(young)
    assert.notEqual(skinFor(adult).geometry, model.geometry)
    assert.equal(skinFor({ ...young }), model)
  }
})

test('drinking curls the trunk and sends ripples from its tip only while touching the lake', () => {
  const scene = new T.Scene(),
    fauna = new Fauna(scene)
  const a = populate(0, 0)[0]!
  a.headDown = 1
  a.phase = 1.5
  fauna.update([a], a, 0)
  const water = scene.children.find((o) => o instanceof T.InstancedMesh)
  assert.ok(water instanceof T.InstancedMesh)
  assert.equal(water.count, 2)
  const matrix = new T.Matrix4()
  water.getMatrixAt(0, matrix)
  const p = new T.Vector3().setFromMatrixPosition(matrix)
  assert.ok(Math.abs(p.y - a.herd.lake!.level) < 0.02)
  const skin = scene.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh
  const curl = skin.skeleton.bones.at(-1)!
  assert.ok(Math.abs(curl.rotation.x) < 0.2)
  a.headDown = 0
  fauna.update([a], a, 2)
  assert.ok(curl.rotation.x < -1)
  assert.ok(!water.parent)
  a.headDown = 1
  fauna.update([a], a, 4)
  assert.equal(water.parent, scene)
})

test('a waterhole elephant walks to a reachable branch, plucks leaves and curls its trunk to eat', () => {
  const w = new Wildlife()
  const player = new Player()
  const elephant = w.animals.find((a) => a.male && a.herd.species === 'elephant' && a.herd.lake?.x === -13)!
  // Keep the timing of this feeding sequence independent of other herds' decisions.
  w.animals = w.animals.filter((a) => a.herd === elephant.herd)
  for (let i = 0; i < 60 * 90 && elephant.action !== 'browse'; i++) w.update(1 / 60, player.focus, false)
  assert.equal(elephant.action, 'browse')
  const branch = elephant.bough!
  assert.ok(branch)
  const scene = new T.Scene()
  const fauna = new Fauna(scene)
  const tipAt = (time: number) => {
    while (elephant.phase < time) w.update(1 / 60, player.focus, false)
    fauna.update([elephant], elephant, time)
    const mesh = scene.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh
    const tip = mesh.skeleton.bones.at(-1)!
    return tip.localToWorld(new T.Vector3(0, -0.613, -0.287))
  }
  const reach = tipAt(1.55)
  assert.ok(reach.distanceTo(new T.Vector3(branch.x, branch.y, branch.z)) < 0.7)
  const bite = tipAt(3.35)
  assert.ok(bite.y < reach.y - 1)
  assert.ok(Math.hypot(bite.x - elephant.x, bite.z - elephant.z) < 2.6)
  for (let i = 0; i < 2 * browseCycle * 60; i++) w.update(1 / 60, player.focus, false)
  assert.notEqual(elephant.action, 'browse')
})

test('the lion raises its head and opens its jaw on the roar, then relaxes without affecting a grazer', () => {
  const scene = new T.Scene(),
    fauna = new Fauna(scene)
  const a = populate(0, 0).find((a) => a.herd.species === 'lion')!
  a.action = 'alert'
  a.lying = 0
  fauna.update([a], a, 0)
  const bones = (scene.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh).skeleton.bones
  const chin = bones.at(-1)!
  assert.equal(chin.rotation.x, 0)
  a.roarTime = 1.05
  fauna.update([a], a, 1)
  assert.ok(chin.rotation.x < -0.65)
  assert.ok(bones[1]!.rotation.x > 0.2)
  a.roarTime = undefined
  fauna.update([a], a, 3)
  assert.equal(chin.rotation.x, 0)
  const b = populate(0, 0).find((a) => a.action === 'graze')!
  b.headDown = 1
  b.phase = 1
  fauna.update([b], b, 0)
  const grazer = (scene.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh).skeleton.bones
  const chew = grazer.at(-1)!.rotation.x
  const side = grazer[1]!.rotation.y
  b.phase = 1.5
  fauna.update([b], b, 0.5)
  assert.notEqual(grazer.at(-1)!.rotation.x, chew)
  assert.ok(Math.abs(grazer[1]!.rotation.y - side) > 0.1)
})
