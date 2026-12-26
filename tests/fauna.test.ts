import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { populate } from '../src/game/wildlife.ts'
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
