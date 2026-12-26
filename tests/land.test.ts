import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { Weather } from '../src/game/weather.ts'
import { ground, region, soil } from '../src/game/terrain.ts'
import { Land } from '../src/render/land.ts'
import { outcropMesh } from '../src/render/outcrops.ts'
import { randomSeed } from '../src/game/math.ts'

test('a cleared cave keeps its outdoor braziers dark even when streamed back in', () => {
  const scene = new T.Scene()
  const cleared = new Set<string>()
  const land = new Land(scene, cleared)
  const weather = new Weather()
  const cave = region(0, 0).cave!
  const lights = scene.children.filter((obj): obj is T.PointLight => obj instanceof T.PointLight)
  const fire = scene.children.find(
    (o) => o instanceof T.Mesh && o.geometry instanceof T.InstancedBufferGeometry,
  ) as T.Mesh<T.InstancedBufferGeometry>
  function check(lit: boolean, t: number) {
    land.update(cave.mouth.x, cave.mouth.z, t, weather)
    assert.equal(lights.filter((l) => l.intensity > 0).length, lit ? 2 : 0)
    const centers = fire.geometry.getAttribute('center')
    let active = false
    for (let i = 0; i < fire.geometry.instanceCount; i++) {
      if (Math.hypot(centers.getX(i) - cave.mouth.x, centers.getZ(i) - cave.mouth.z) < 4) active = true
    }
    assert.equal(active, lit)
  }
  check(true, 0)
  cleared.add(cave.id)
  check(false, 1)
  land.update(1000, 1000, 2, weather)
  check(false, 3)
})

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
