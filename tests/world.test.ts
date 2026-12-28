import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Grid } from '../src/game/grid.ts'
import { Player } from '../src/game/player.ts'
import {
  REGION,
  basin,
  cell,
  ground,
  lakeDistance,
  oldBaobab,
  trailDistance,
  soil,
  region,
  trailX,
  move,
  treeVariants,
  trunkRadius,
} from '../src/game/terrain.ts'
import { herdHomes, populate, Wildlife } from '../src/game/wildlife.ts'

test('terrain, herds and landmarks regenerate in either hemisphere after cache eviction', () => {
  const sample = (x: number, z: number) => ({
    area: region(x, z),
    lake: basin(x, z),
    animals: populate(x, z),
    y: ground(x * REGION, z * REGION),
  })
  const original = sample(-412, 195)
  for (let i = 0; i < 320; i++) sample(i, -i)
  const back = sample(-412, 195)
  assert.notEqual(back.area, original.area)
  assert.deepEqual(back, original)
  assert.notDeepEqual(back.area.trees, sample(-413, 195).area.trees)
})

test('height is continuous at region and basin boundaries including negative coordinates', () => {
  // Basin lines can run through steep spires. Keep the height tolerance
  // fixed and probe close enough that a continuous cliff also passes.
  const near = 1e-6
  for (let i = -16; i <= 16; i++)
    for (let j = -150; j <= 150; j += 3) {
      for (const boundary of [(i + 0.5) * REGION, (i + 0.5) * REGION * 2]) {
        assert.ok(Math.abs(soil(boundary - 1e-5, j) - soil(boundary + 1e-5, j)) < 0.0001)
        assert.ok(Math.abs(soil(j, boundary - 1e-5) - soil(j, boundary + 1e-5)) < 0.0001)
        assert.ok(Math.abs(ground(boundary - near, j) - ground(boundary + near, j)) < 0.0001)
        assert.ok(Math.abs(ground(j, boundary - near) - ground(j, boundary + near)) < 0.0001)
      }
    }
})

test('natural landmarks stand on dry ground, clear of trails and cell seams', () => {
  assert.equal(region(1, 0).kopje?.style, 'spires')
  assert.equal(region(-1, -1).kopje?.style, 'mesa')
  assert.ok(region(0, -1).trees.some(oldBaobab))
  const seen = { mesa: 0, spires: 0, elder: 0 }
  for (let ix = -14; ix <= 14; ix++)
    for (let iz = -14; iz <= 14; iz++) {
      const area = region(ix, iz),
        hill = area.kopje,
        tree = area.trees.find(oldBaobab)
      if (hill && (hill.style === 'mesa' || hill.style === 'spires')) {
        seen[hill.style]++
        assert.ok(hill.h > 12 && hill.r > 11 && !area.cave)
        assert.ok(Math.abs(hill.x - area.x) + hill.footprint < REGION / 2)
        assert.ok(Math.abs(hill.z - area.z) + hill.footprint < REGION / 2)
        assert.ok(lakeDistance(hill.x, hill.z) > 2.35 && trailDistance(hill.x, hill.z) > hill.r)
      }
      if (tree) {
        seen.elder++
        assert.ok(trunkRadius(tree) > 3 && !area.cave && !hill)
        assert.ok(trailDistance(tree.x, tree.z) > trunkRadius(tree) + 2)
        assert.ok(lakeDistance(tree.x, tree.z) > 2)
      }
    }
  for (const count of Object.values(seen)) assert.ok(count > 2 && count < 80)
})

test('trails can be followed far outside the original clearing in every direction', () => {
  for (const z of [-1e6, -1200, 1200, 1e6]) {
    const x = trailX(z, 2)
    const p = { x, z }
    move(p, 0.1, 0.1)
    assert.ok(Math.abs(p.x - x) < 50 && Math.abs(p.z - z) < 50)
    assert.ok(Number.isFinite(ground(p.x, p.z)))
  }
})

test('streaming retains neighbours, spreads work over frames, releases distant cells and handles teleports', () => {
  const live = new Set<string>()
  const grid = new Grid(
    2,
    (x, z) => {
      const key = x + ',' + z
      assert.ok(!live.has(key))
      live.add(key)
      return key
    },
    (key) => assert.ok(live.delete(key)),
  )
  grid.update(0, 0, 1)
  assert.equal(grid.size, 25)
  grid.update(-1, 0, 1)
  assert.equal(live.size, 21)
  assert.ok(live.has('0,0'))
  grid.update(-1, 0, 4)
  assert.equal(grid.size, 25)
  grid.update(-1, 0, 1, 3)
  assert.equal(live.size, 49)
  assert.ok(live.has('-4,0'))
  grid.update(-1, 0, 1, 2)
  assert.equal(live.size, 25)
  assert.ok(!live.has('-4,0') && live.has('0,0'))
  grid.update(25000, -1700, 1)
  assert.equal(live.size, 25)
  assert.ok(!live.has('0,0') && live.has('25000,-1700'))
})

test('most herds occupy dry land and at most one herd drinks at each lake', () => {
  const homes = []
  const water = new Set()
  for (let x = -8; x <= 8; x++)
    for (let z = -8; z <= 8; z++) {
      for (const herd of herdHomes(x, z)) {
        homes.push(herd)
        if (!herd.lake) continue
        assert.ok(!water.has(herd.lake))
        water.add(herd.lake)
      }
    }
  assert.ok(water.size > 10)
  assert.equal(new Set(homes.map((h) => h.species)).size, 9)
  assert.ok(homes.filter((h) => lakeDistance(h.x, h.z) > 1.8).length > homes.length * 0.75)
})

test('the simulation releases old herds while crossing large distances', () => {
  const wildlife = new Wildlife(),
    player = new Player()
  const old = wildlife.animals[0]!
  for (let i = 1; i <= 30; i++) {
    player.cat.x = -i * 1000
    player.cat.z = i * 800
    wildlife.update(1 / 60, player.cat, false)
    assert.ok(wildlife.animals.length > 0 && !wildlife.animals.includes(old))
    for (const a of wildlife.animals) {
      assert.ok(Math.abs(cell(a.herd.x) - cell(player.cat.x)) <= 3)
      assert.ok(Math.abs(cell(a.herd.z) - cell(player.cat.z)) <= 3)
      assert.ok(lakeDistance(a.x, a.z) > 0.97)
    }
  }
})

test('all tree variants grow away from the start, with fan palms on dry banks', () => {
  const variants = new Set<string>()
  for (let ix = 5; ix < 20; ix++)
    for (let iz = -20; iz < 0; iz++) {
      for (const tree of region(ix, iz).trees) {
        const d = lakeDistance(tree.x, tree.z)
        assert.ok(d >= 1.17)
        if (tree.kind === 'fanPalm') assert.ok(d < 1.9)
        assert.ok(tree.variant >= 0 && tree.variant < treeVariants[tree.kind])
        assert.ok(trunkRadius(tree) > 0)
        variants.add(tree.kind + tree.variant)
      }
    }
  assert.equal(
    variants.size,
    Object.values(treeVariants).reduce((a, b) => a + b, 0),
  )
})
