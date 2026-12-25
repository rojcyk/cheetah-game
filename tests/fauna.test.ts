import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { populate } from '../src/game/wildlife.ts'
import { Fauna } from '../src/models/animals.ts'
import { shapes } from '../src/models/wildlifeArt.ts'
import type { Species } from '../src/game/wildlife.ts'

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
