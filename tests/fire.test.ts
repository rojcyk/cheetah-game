import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { TorchFire } from '../src/render/fire.ts'
import { galleries } from '../src/render/galleries.ts'
import { cavePlan } from '../src/game/passage.ts'
import { region } from '../src/game/terrain.ts'
import { springWater } from '../src/render/spring.ts'

function fireScene(underground: boolean) {
  const scene = new T.Scene()
  const fire = new TorchFire(scene, underground)
  const batch = scene.children.find((o) => o instanceof T.Mesh)
  assert.ok(batch instanceof T.Mesh && batch.geometry instanceof T.InstancedBufferGeometry)
  const geometry: T.InstancedBufferGeometry = batch.geometry
  const lights = scene.children.filter((o) => o instanceof T.PointLight)
  return { fire, geometry, lights }
}

test('burning particles rise, respond to wind and stop advancing while paused', () => {
  function burn(wind: number) {
    const { fire, geometry, lights } = fireScene(false)
    fire.add(0, 0, 0, 24)
    fire.update(0, 0, 0)
    const centers = geometry.getAttribute('center')
    const initial = centers.array.slice()
    const power = lights[0]!.intensity
    fire.update(0, 0, 0, wind)
    assert.deepEqual(centers.array, initial)
    assert.equal(lights[0]!.intensity, power)
    for (let i = 1; i <= 12; i++) fire.update(0, 0, i / 60, wind)
    assert.notEqual(lights[0]!.intensity, power)
    let drift = 0,
      rising = 0
    for (let i = 0; i < geometry.instanceCount; i++) {
      drift += centers.getX(i)
      if (centers.getY(i) > initial[3 * i + 1]!) rising++
    }
    assert.ok(rising > geometry.instanceCount * 0.4)
    return drift / geometry.instanceCount
  }
  assert.ok(burn(1) > burn(0) + 0.04)
})

test('the fire batch and light pool are reused across a long passage and release retired torches', () => {
  const { fire, geometry, lights } = fireScene(true)
  const { gate, torchSites } = cavePlan(42)
  const sites = torchSites.map((p) => fire.add(p.x, 2, p.z, 36))
  fire.update(0, 0, 0)
  assert.ok(geometry.instanceCount > 0)
  assert.ok(lights.length <= 8 && lights.some((l) => l.intensity > 0))
  const centers = geometry.getAttribute('center')
  fire.update(gate.x, gate.z, 1)
  assert.equal(centers, geometry.getAttribute('center'))
  assert.ok(lights.some((l) => l.intensity > 0 && l.position.z === gate.z))
  for (const site of sites) fire.remove(site)
  fire.update(gate.x, gate.z, 2)
  assert.equal(geometry.instanceCount, 0)
  assert.ok(lights.every((l) => l.intensity === 0))
})

test('leaving the galleries disposes the waterfall and keeps the streaming window bounded', () => {
  const scene = new T.Scene()
  const grid = galleries(scene, cavePlan(region(0, 0).cave!.seed))
  grid.update(0, 0)
  const count = grid.size
  let meshes = 0,
    disposed = 0,
    springs = 0
  scene.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    if (o.material === springWater) {
      springs++
      const flow = o.geometry.getAttribute('pattern')
      assert.equal(flow.count, o.geometry.getAttribute('position').count)
      assert.ok(flow.array.some((value: number) => value > 0))
      assert.ok(flow.array.some((value: number) => value < 0))
    }
    meshes++
    o.geometry.addEventListener('dispose', () => disposed++)
  })
  assert.equal(springs, 1)
  // Move the entire window off the original tiles, even in a short cave.
  grid.update(0, -5)
  assert.equal(grid.size, count)
  assert.equal(meshes, disposed)
  grid.clear()
  assert.equal(grid.size, 0)
  assert.equal(scene.children.length, 0)
})
