import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { Weather } from '../src/game/weather.ts'
import { ground, outcrop, region, REGION, soil } from '../src/game/terrain.ts'
import { monumentStyles, rockStyles, type Kopje } from '../src/game/rocks.ts'
import { Player } from '../src/game/player.ts'
import { Meadow, MeadowLife } from '../src/render/meadow.ts'
import { Splashes } from '../src/render/splashes.ts'
import { Land } from '../src/render/land.ts'
import { setViewDistance } from '../src/render/fade.ts'
import { balanced } from '../src/render/graphics.ts'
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

test('outcrops and monumental cliffs match the climbable surface including overlapping slabs', () => {
  const examples = new Map<string, Kopje>()
  examples.set('granite', region(0, 0).kopje!)
  for (let ix = -6; ix <= 6; ix++)
    for (let iz = -6; iz <= 6; iz++) {
      const k = outcrop(ix, iz)
      if (k && !examples.has(k.style)) examples.set(k.style, k)
    }
  for (const style of [...rockStyles, ...monumentStyles]) {
    const k = examples.get(style)
    assert.ok(k, style)
    const rock = new T.Mesh(
      outcropMesh(k, 0, 0, randomSeed(5)).geometry(),
      new T.MeshBasicMaterial({ side: T.DoubleSide }),
    )
    const ray = new T.Raycaster()
    ray.ray.direction.set(0, -1, 0)
    for (let i = -9; i <= 9; i++)
      for (let j = -9; j <= 9; j++) {
        const x = k.x + i * k.r * 0.12,
          z = k.z + j * k.r * 0.12
        ray.ray.origin.set(x, 50, z)
        const top = ray.intersectObject(rock)[0]?.point.y ?? -Infinity
        // Seams are drawn up to 7 mm above the rock.
        assert.ok(Math.abs(ground(x, z) - Math.max(top, soil(x, z))) < 0.009, style)
      }
  }
})

test('about a quarter of grass fields host flocks, in groups of two to four', () => {
  const meadow = new Meadow()
  let groups = 0
  for (let ix = -18; ix < 18; ix++)
    for (let iz = -18; iz < 18; iz++) {
      meadow.reset(ix, iz, 18)
      if (meadow.birds.length) groups++
      assert.ok(meadow.birds.length <= 4)
    }
  assert.ok(groups > 36 * 36 * 0.21 && groups < 36 * 36 * 0.3)
})

test('birds take off on approach and butterflies stay by their flowers in fair daylight', () => {
  const scene = new T.Scene(),
    meadow = new Meadow(),
    life = new MeadowLife(scene)
  const p = new Player(),
    weather = new Weather()
  meadow.reset(0, 0, 18)
  const bird = meadow.birds[0]!
  for (let i = 0; i < 30; i++) meadow.flower(1, 0.4, 0)
  const fields = [{ meadow }]
  assert.equal(life.update(fields, p, 0, 1, weather), undefined)
  const [bodies, wings, butterflies] = scene.children
  assert.ok(
    bodies instanceof T.InstancedMesh &&
      wings instanceof T.InstancedMesh &&
      butterflies instanceof T.InstancedMesh,
  )
  assert.ok(bodies.count >= 2 && !wings.visible)
  assert.ok(butterflies.count > 0 && butterflies.count === 2 * meadow.blooms.length)
  const m = new T.Matrix4()
  butterflies.getMatrixAt(0, m)
  assert.ok(Math.hypot(m.elements[12] - 1, m.elements[14]) < 1)
  p.relocate({ x: bird.x - 1, z: bird.z }, 0)
  assert.equal(life.update(fields, p, 1, 1, weather), bird)
  assert.ok(meadow.birds.every((b) => Number.isFinite(b.launch)))
  assert.equal(life.update(fields, p, 1.7, 1, weather), undefined)
  bodies.getMatrixAt(0, m)
  assert.ok(wings.visible && m.elements[13] > bird.y + 1 && m.elements[12] > bird.x)
  life.update(fields, p, 2, 0, weather)
  assert.ok(scene.children.every((mesh) => !mesh.visible))
  meadow.reset(0, 0, 18)
  assert.equal(meadow.birds[0]!.launch, Infinity)
  assert.equal(meadow.blooms.length, 0)
})

test('trees shed droplets after a storm, then the batch goes dormant when the canopy dries', () => {
  const scene = new T.Scene(),
    land = new Land(scene),
    weather = new Weather(() => 0.5)
  const drops = scene.getObjectByName('Canopy drips')
  assert.ok(drops instanceof T.InstancedMesh)
  const tree = region(0, 0).trees[1]!
  let time = 0
  const tick = (dt: number) => {
    time += dt
    weather.update(dt)
    land.update(tree.x, tree.z, time, weather)
    return drops.count
  }
  assert.equal(tick(0), 0)
  weather.cycle()
  weather.cycle()
  assert.equal(tick(3.2), 0)
  weather.cycle()
  assert.ok(tick(3.2) > 0 && drops.visible)
  // Individual drops land at different times. Compare full cycles, not
  // two snapshots that could catch a lull or a cluster of impacts.
  const sample = () => {
    let total = 0
    for (let i = 0; i < 24; i++) total += tick(0.2)
    return total
  }
  const early = sample()
  tick(8)
  assert.ok(sample() < early * 0.5)
  assert.equal(tick(5), 0)
  assert.ok(!drops.visible)
})

test('lake spray starts at footfalls or landing and expires without leaving geometry on shore', () => {
  const scene = new T.Scene(),
    fx = new Splashes(scene),
    p = new Player()
  const [rings, spray] = scene.children
  assert.ok(rings instanceof T.InstancedMesh && spray instanceof T.InstancedMesh)
  p.relocate({ x: -13, z: -19 }, 0)
  Object.assign(p.cat, { stride: Math.PI, speed: 5 })
  p.lift = 0.4
  fx.update(p, 0, 1)
  assert.ok(!rings.visible && !spray.visible)
  p.lift = 0
  fx.update(p, 0.1, 1)
  fx.update(p, 0.25, 1)
  assert.equal(rings.count, 4)
  assert.ok(spray.count > 0)
  p.cat.stride += Math.PI
  fx.update(p, 1.5, 1)
  fx.update(p, 1.6, 1)
  assert.equal(rings.count, 2)
  p.relocate({ x: 0, z: 0 }, 0)
  Object.assign(p.cat, { stride: 3 * Math.PI, speed: 5 })
  fx.update(p, 3, 1)
  assert.ok(!rings.visible && !spray.visible)
})

test('distant ground keeps every edge sample and regains full detail as the rider approaches', () => {
  const scene = new T.Scene(),
    land = new Land(scene),
    weather = new Weather()
  land.update(0, 0, 0, weather)
  function plane(x: number): T.Mesh<T.PlaneGeometry> {
    for (const tile of scene.children) {
      if (tile.position.x !== x || tile.position.z !== 0) continue
      for (const mesh of tile.children) {
        if (mesh instanceof T.Mesh && mesh.geometry instanceof T.PlaneGeometry) return mesh
      }
    }
    assert.fail('Missing terrain tile')
  }
  const near = plane(0).geometry.index!,
    neighbour = plane(REGION).geometry,
    far = neighbour.index!
  assert.ok(far.count < near.count / 2)
  const samples = new Set(far.array)
  const positions = neighbour.getAttribute('position')
  for (let i = 0; i < positions.count; i++) {
    if (Math.max(Math.abs(positions.getX(i)), Math.abs(positions.getZ(i))) === REGION / 2)
      assert.ok(samples.has(i))
  }
  land.update(REGION / 2, 0, 1, weather)
  assert.equal(neighbour.index, near)
  // The closest new tile is still beyond the fog. A partial buffer
  // must never appear in the scene, even when reusing an old mesh.
  const arriving = plane(3 * REGION)
  assert.equal(arriving.visible, false)
  for (let frame = 1; frame <= 45; frame++) land.update(REGION / 2, 0, 1 + frame / 60, weather)
  assert.equal(arriving.visible, true)
  const heights = arriving.geometry.getAttribute('position')
  const last = heights.count - 1
  const expected = soil(3 * REGION + heights.getX(last), heights.getZ(last)) - 0.014
  assert.ok(Math.abs(heights.getY(last) - expected) < 1e-5)
  land.update(0, 0, 2, weather)
  assert.equal(neighbour.index, far)
  assert.equal(neighbour.getAttribute('position'), positions)
})

test('extending the view at a boundary fills exposed terrain and shortening it releases spare buffers', (t) => {
  t.after(() => setViewDistance(balanced.viewDistance))
  const scene = new T.Scene()
  const land = new Land(scene)
  const weather = new Weather()
  const x = REGION / 2 - 1
  const planes = (metres: number) => {
    setViewDistance(metres)
    land.update(x, 0, 0, weather)
    const result = new Map<number, T.Mesh<T.PlaneGeometry>>()
    for (const tile of scene.children) {
      const mesh = tile.children[0]
      if (tile.position.z === 0 && mesh instanceof T.Mesh && mesh.geometry instanceof T.PlaneGeometry)
        result.set(tile.position.x, mesh)
    }
    return result
  }
  const near = planes(80)
  assert.equal(near.size, 5)
  const extended = planes(200)
  assert.equal(extended.size, 7)
  const outer = extended.get(3 * REGION)!
  assert.ok(outer.visible)
  let released = false
  outer.geometry.addEventListener('dispose', () => (released = true))
  const restored = planes(80)
  assert.ok(released)
  assert.deepEqual(restored, near)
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
