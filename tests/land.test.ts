import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { Weather } from '../src/game/weather.ts'
import { ground, region, soil } from '../src/game/terrain.ts'
import { Land } from '../src/render/land.ts'
import { outcropMesh } from '../src/render/outcrops.ts'
import { randomSeed } from '../src/game/math.ts'

test('the climbable surface matches the granite faces including overlapping slabs', () => {
  const k = region(0, 0).kopje!
  const rock = new T.Mesh(
    outcropMesh(k, 0, 0, randomSeed(5)).geometry(),
    new T.MeshBasicMaterial({ side: T.DoubleSide }),
  )
  const ray = new T.Raycaster()
  ray.ray.direction.set(0, -1, 0)
  for (let i = -9; i <= 9; i++)
    for (let j = -9; j <= 9; j++) {
      const x = k.x + i * 0.49,
        z = k.z + j * 0.49
      ray.ray.origin.set(x, 50, z)
      const top = ray.intersectObject(rock)[0]?.point.y ?? -Infinity
      // Seams are drawn up to 7 mm above the rock.
      assert.ok(Math.abs(ground(x, z) - Math.max(top, soil(x, z))) < 0.009)
    }
})

test('crossing the streaming window reuses terrain and ground cover buffers and releases old trees', () => {
  const scene = new T.Scene()
  const land = new Land(scene),
    weather = new Weather()
  const planes = new Set<T.BufferGeometry>()
  const cover = new Set<T.InstancedBufferAttribute>()
  let trees = 0,
    disposed = 0
  land.update(0, 0, 0, weather)
  scene.traverse((obj) => {
    if (obj instanceof T.InstancedMesh) {
      if (obj.instanceMatrix.usage === T.DynamicDrawUsage) cover.add(obj.instanceMatrix)
      else {
        trees++
        obj.addEventListener('dispose', () => disposed++)
      }
    } else if (obj instanceof T.Mesh && obj.geometry instanceof T.PlaneGeometry) planes.add(obj.geometry)
  })
  assert.equal(planes.size, 25)
  assert.ok(trees > 0 && cover.size > 0)
  const count = scene.children.length
  land.update(1200, -1300, 1, weather)
  assert.equal(disposed, trees)
  land.update(0, 0, 2, weather)
  assert.equal(scene.children.length, count)
  scene.traverse((obj) => {
    if (obj instanceof T.InstancedMesh && obj.instanceMatrix.usage === T.DynamicDrawUsage)
      assert.ok(cover.delete(obj.instanceMatrix))
    if (obj instanceof T.Mesh && obj.geometry instanceof T.PlaneGeometry)
      assert.ok(planes.delete(obj.geometry))
  })
  assert.equal(cover.size + planes.size, 0)
})
