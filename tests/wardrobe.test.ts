import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, Mesh, Scene, SkinnedMesh, Vector3 } from 'three'
import { Wardrobe, catalogue, shopStock, slots, summitHats, treasures } from '../src/game/wardrobe.ts'
import { Merchant } from '../src/game/merchant.ts'
import { distance } from '../src/game/math.ts'
import { Dungeon } from '../src/game/dungeon.ts'
import { Player } from '../src/game/player.ts'
import type { Kopje } from '../src/game/rocks.ts'
import {
  cell,
  ground,
  lakeDistance,
  obstacles,
  obstacleRadius,
  outcrop,
  region,
  soil,
  trailDistance,
} from '../src/game/terrain.ts'
import { Rider } from '../src/models/rider.ts'
import { Cheetah } from '../src/models/cheetah.ts'
import { Traveller } from '../src/models/merchant.ts'
import { ChaseCamera } from '../src/render/camera.ts'
import { makeTreasures } from '../src/render/treasures.ts'
import { clearGame, performanceToggle } from '../src/ui/reset.ts'

test('each slot starts with one item, only shop items can be bought and spending survives a reload', () => {
  const w = new Wardrobe()
  assert.deepEqual(
    slots.map((slot) => catalogue[slot].length),
    [19, 10, 3],
  )
  for (const slot of slots) {
    assert.equal(w.options(slot).length, 1)
    assert.equal(w.cycle(slot, 1), false)
    if (slot !== 'skin') {
      const stock = shopStock(slot)
      assert.equal(stock.length, 8)
      assert.ok(stock.every(({ source }) => source === 'starter' || typeof source === 'number'))
    }
    for (const { id, source } of catalogue[slot]) {
      if (typeof source !== 'number') {
        assert.equal(w.buy(id, 500), false)
        continue
      }
      assert.notEqual(slot, 'skin')
      assert.ok(source >= 10 && source <= 50)
      const store = new Wardrobe()
      assert.equal(store.buy(id, source - 1), false)
      assert.equal(store.equip(id), false)
      assert.equal(store.buy(id, source), true)
      assert.equal(store.balance(source), 0)
      assert.equal(store.buy(id, source * 2), false)
      const saved = new Wardrobe(store.serialize())
      assert.equal(saved.look[slot], id)
      assert.equal(saved.balance(source + 1), 1)
      saved.cycle(slot, 1)
      assert.equal(saved.look[slot], w.look[slot])
      saved.cycle(slot, -1)
      assert.equal(saved.look[slot], id)
    }
  }
  assert.equal(w.buy('cap', 20), true)
  assert.equal(w.buy('linen', 20), true)
  assert.equal(w.buy('crown', 69), false)
  assert.equal(w.balance(69), 49)
  assert.deepEqual(
    catalogue.skin.map((s) => s.source),
    ['starter', 'achievement', 'achievement'],
  )
})

test('unknown, unowned and malformed selections cannot replace starter gear', () => {
  for (const saved of ['{', 'null', '{}', '{"owned":["ghost"],"look":{"hat":"crown","skin":"ghost"}}']) {
    const w = new Wardrobe(saved)
    assert.deepEqual(w.look, new Wardrobe().look)
    assert.equal(w.balance(20), 20)
  }
})

test('animal hats sit on separate monument summits around home, with other finds still far away', () => {
  const player = new Player()
  const monuments = new Set<Kopje>()
  assert.equal(summitHats.length, 6)
  for (const site of treasures) {
    const gap = distance(site, player.focus)
    if (!summitHats.some((hat) => hat.id === site.id)) {
      assert.ok(gap > 200)
      continue
    }
    assert.ok(gap > 70 && gap < 250)
    const { x, z } = site
    const k = outcrop(cell(x), cell(z))
    assert.ok(k && (k.style === 'mesa' || k.style === 'spires'))
    assert.ok(!monuments.has(k))
    monuments.add(k)
    const peak = Math.max(...k.rocks.map((rock) => ground(rock.x, rock.z)))
    assert.ok(ground(x, z) >= peak - 0.5)
    assert.ok(catalogue.hat.some(({ id, source }) => id === site.id && source === 'savanna'))

    // Approach from the base on the side facing home, including the steepest spires.
    const yaw = Math.atan2(-x, -z)
    for (const mounted of [true, false]) {
      const climber = new Player()
      climber.mounted = mounted
      climber.relocate({ x: x + 21 * Math.sin(yaw), z: z + 21 * Math.cos(yaw) }, yaw)
      const wardrobe = new Wardrobe()
      const input = { forward: 1, right: 0, sprint: false, mount: false, jump: false }
      for (let frame = 0; frame < 25 * 60 && !wardrobe.has(site.id); frame++) {
        climber.update(1 / 60, input)
        wardrobe.collect(climber)
      }
      assert.ok(wardrobe.has(site.id), site.id)
    }
  }
  assert.equal(monuments.size, summitHats.length)
})

test('finds are reachable, exclusive, once-only and respect ledges and cave space', () => {
  const player = new Player()
  let w = new Wardrobe()
  const items = slots.flatMap((key) => catalogue[key].filter((i) => i.source === 'savanna').map((i) => i.id))
  assert.equal(treasures.length, items.length)
  assert.deepEqual(new Set(items), new Set(treasures.map((s) => s.id)))
  let high = 0
  for (const site of treasures) {
    const { x, z, id } = site
    assert.ok(lakeDistance(x, z) > 1)
    for (const obstacle of obstacles(site, 1))
      assert.ok(distance(obstacle, site) > obstacleRadius(obstacle) + 0.4)
    if (ground(x, z) > soil(x, z) + 1) high++
    player.relocate({ x, z }, 0, new Dungeon(region(0, 0).cave!, false))
    assert.equal(w.collect(player), undefined)
    player.relocate({ x, z }, 0)
    player.lift = 1
    assert.equal(w.collect(player), undefined)
    player.relocate({ x, z: z + 8 }, 0)
    const ride = { forward: 1, right: 0, sprint: false, mount: false, jump: false }
    let found
    // Leave time for the slower uphill steps on steep rock formations.
    for (let frame = 0; frame < 5 * 60 && !found; frame++) {
      player.update(1 / 60, ride)
      found = w.collect(player)
    }
    assert.equal(found?.id, id)
    assert.equal(w.balance(30), 30)
    assert.ok(w.equip(id))
    w = new Wardrobe(w.serialize())
    assert.equal(w.collect(player), undefined)
    assert.ok(w.has(id))
  }
  assert.equal(high, 3 + summitHats.length)
  assert.deepEqual(
    slots.map((slot) => w.options(slot).length),
    [12, 3, 1],
  )
})

test('treasure models load only near a find and leave the scene after departure or pickup', () => {
  const player = new Player()
  const scene = new Scene()
  const wardrobe = new Wardrobe()
  const { update: show } = makeTreasures(scene, wardrobe)
  show(player.focus, 0)
  assert.equal(scene.children.length, 0)
  for (const site of treasures) {
    show(site, 1)
    assert.equal(scene.children.length, 1)
    show(player.focus, 2)
    assert.equal(scene.children.length, 0)
    show(site, 3)
    player.relocate({ x: site.x, z: site.z }, 0)
    assert.equal(wardrobe.collect(player)?.id, site.id)
    show(site, 4)
    assert.equal(scene.children.length, 0)
    player.relocate({ x: 0, z: 0 }, 0)
  }
})

test('disabling ground items releases the blanket, collectible and sparkle without changing ownership', () => {
  const scene = new Scene()
  const wardrobe = new Wardrobe()
  const player = new Player()
  const [collected, remaining] = treasures
  const items = makeTreasures(scene, wardrobe)
  player.relocate(collected, 0)
  wardrobe.collect(player)
  items.update(remaining, 0)
  let disposed = 0
  scene.traverse((part) => {
    if (part instanceof Mesh) part.geometry.addEventListener('dispose', () => disposed++)
  })
  items.dispose()
  assert.equal(scene.children.length, 0)
  assert.equal(disposed, 3)
  assert.ok(wardrobe.has(collected.id))
  assert.ok(!wardrobe.has(remaining.id))
  const restored = makeTreasures(scene, wardrobe)
  restored.update(collected, 0)
  assert.equal(scene.children.length, 0)
  restored.update(remaining, 0)
  assert.equal(scene.children.length, 1)
  restored.dispose()
})

test('Nia uses one distant mesh and only her body and blinking eyes in conversation', () => {
  const merchant = new Merchant()
  const traveller = new Traveller()
  function workload(gap: number) {
    traveller.update(merchant, 1, gap)
    let meshes = 0,
      triangles = 0
    traveller.root.traverseVisible((part) => {
      if (!(part instanceof Mesh)) return
      meshes++
      triangles += (part.geometry.index?.count ?? part.geometry.getAttribute('position').count) / 3
    })
    return { meshes, triangles }
  }
  const far = workload(70)
  assert.equal(far.meshes, 1)
  assert.ok(far.triangles < 500)
  assert.equal(workload(4).meshes, 2)
  assert.deepEqual(workload(60), far)
})

test('disabling Nia removes both models, including hidden geometry and bone textures', () => {
  const scene = new Scene()
  const traveller = new Traveller()
  scene.add(traveller.root)
  let geometry = 0,
    textures = 0
  traveller.root.traverse((part) => {
    if (part instanceof Mesh) part.geometry.addEventListener('dispose', () => geometry++)
    if (part instanceof SkinnedMesh) {
      part.skeleton.computeBoneTexture()
      part.skeleton.boneTexture!.addEventListener('dispose', () => textures++)
    }
  })
  traveller.dispose()
  assert.equal(scene.children.length, 0)
  assert.equal(geometry, 3)
  assert.equal(textures, 2)
})

test('Debug switches for Nia and ground items work independently and persist after reload', (t) => {
  const saved = new Map<string, string>()
  const nia = { checked: false, onchange() {} }
  const items = { checked: false, onchange() {} }
  const document = { querySelector: (id: string) => (id === '#disable-nia' ? nia : items) }
  const localStorage = {
    getItem: (key: string) => saved.get(key),
    setItem: (key: string, value: string) => saved.set(key, value),
    removeItem: (key: string) => saved.delete(key),
  }
  for (const [name, value] of Object.entries({ document, localStorage })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { value, configurable: true })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original)
      else Reflect.deleteProperty(globalThis, name)
    })
  }
  const active = { nia: false, items: false }
  const load = () => {
    performanceToggle('nia', (enabled) => (active.nia = enabled))
    performanceToggle('ground-items', (enabled) => (active.items = enabled))
  }
  load()
  assert.deepEqual(active, { nia: true, items: true })
  items.checked = true
  items.onchange()
  assert.deepEqual(active, { nia: true, items: false })
  nia.checked = true
  nia.onchange()
  assert.deepEqual(active, { nia: false, items: false })
  nia.checked = items.checked = false
  load()
  assert.ok(nia.checked && items.checked)
  items.checked = false
  items.onchange()
  load()
  assert.deepEqual(active, { nia: false, items: true })
  nia.checked = false
  nia.onchange()
  assert.deepEqual(active, { nia: true, items: true })
  assert.equal(saved.size, 0)
})

test('Nia starts beyond the baobab, follows both dry trails, pauses to talk and leaves again', () => {
  const merchant = new Merchant(),
    player = new Player()
  assert.ok(distance(merchant, player.focus) > 90)
  const start = { x: merchant.x, z: merchant.z }
  const dt = 1 / 60
  for (let i = 0; i < 60; i++) merchant.update(dt, player)
  assert.ok(distance(merchant, start) > 1)
  const idle = { x: merchant.x, z: merchant.z }
  player.relocate({ x: idle.x, z: idle.z + 3 }, 0)
  for (let i = 0; i < 120; i++) merchant.update(dt, player)
  assert.ok(merchant.canTalk(player))
  assert.equal(distance(merchant, idle), 0)
  assert.equal(merchant.speed, 0)
  player.mounted = false
  player.relocate({ x: idle.x, z: idle.z + 4 }, 0)
  merchant.update(dt, player)
  assert.ok(merchant.canTalk(player))
  const room = new Dungeon(region(0, 0).cave!, false)
  player.relocate(idle, 0, room)
  merchant.update(dt, player)
  assert.equal(merchant.canTalk(player), false)
  player.relocate({ x: 500, z: 500 }, 0)
  let east = false,
    returned = false
  for (let i = 0; i < 60 * 540; i++) {
    merchant.update(dt, player)
    assert.ok(trailDistance(merchant.x, merchant.z) < 0.2)
    assert.ok(lakeDistance(merchant.x, merchant.z) > 1.07)
    if (merchant.x > 63) east = true
    if (east && distance(merchant, start) < 1) returned = true
  }
  assert.ok(east && returned)
})

test('a head-on stop frames Nia beside the rider without steering the mount', () => {
  const merchant = new Merchant(),
    player = new Player()
  player.relocate({ x: merchant.x, z: merchant.z + 3.6 }, 0)
  const traveller = new Traveller()
  const view = new ChaseCamera('locked')
  view.resize(390, 844)
  view.arrive(player)
  for (let i = 0; i < 90; i++) {
    merchant.update(1 / 60, player)
    traveller.update(merchant, i / 60)
    view.update(player, 1 / 60, 0, undefined, merchant)
  }
  view.camera.updateMatrixWorld()
  const face = traveller.root.localToWorld(new Vector3(0, 1.35, 0)).project(view.camera)
  assert.ok(Math.abs(face.x) > 0.25 && Math.abs(face.x) < 0.9)
  assert.equal(player.cat.yaw, 0)
})

test('the touch camera makes a short turn only for an obstructed meeting and settles completely', () => {
  const nia = new Merchant()
  const player = new Player()
  const view = new ChaseCamera('locked')
  for (const yaw of [0, Math.PI - 0.05, -Math.PI + 0.05]) {
    const gap = 3.6
    player.relocate({ x: nia.x + Math.sin(yaw) * gap, z: nia.z + Math.cos(yaw) * gap }, yaw)
    view.arrive(player)
    const tick = () => view.update(player, 1 / 60, 0, undefined, nia)
    player.cat.speed = 2
    tick()
    assert.equal(view.yaw, yaw)
    player.cat.speed = 0
    for (let i = 0; i < 100; i++) tick()
    const settled = view.yaw
    assert.ok(Math.abs(settled - yaw) > 0.3 && Math.abs(settled - yaw) < 0.37)
    tick()
    assert.equal(view.yaw, settled)
    player.cat.speed = 2
    tick()
    assert.ok(Math.abs(view.yaw - yaw) < Math.abs(settled - yaw))
    player.cat.speed = 0
    view.yaw = yaw + 0.4
    tick()
    assert.equal(view.yaw, yaw + 0.4)
  }
})

test('meeting framing crosses the yaw boundary by the short arc and yields to manual orbit', () => {
  const nia = new Merchant()
  const player = new Player()
  const view = new ChaseCamera()
  player.relocate({ x: nia.x, z: nia.z - 3 }, -Math.PI + 0.05)
  view.arrive(player)
  const start = view.yaw
  const tick = () => view.update(player, 1 / 60, 0, undefined, nia)
  tick()
  assert.ok(view.yaw > start && view.yaw - start < 0.05)
  view.startOrbit()
  view.orbit(75, 0)
  const manual = view.yaw
  tick()
  view.endOrbit()
  for (let i = 0; i < 90; i++) tick()
  assert.equal(view.yaw, manual)
})

test('changing every outfit retains the animated joints and never piles up meshes', () => {
  const player = new Player(),
    rider = new Rider()
  const head = rider.root.getObjectByName('rider head')
  function meshCount() {
    let count = 0
    rider.root.traverse((o) => {
      if (o instanceof Mesh) count++
    })
    return count
  }
  const count = meshCount()
  const mounts = catalogue.skin.map(({ id }) => new Cheetah(id))
  for (const [i, { id }] of catalogue.hat.entries()) {
    rider.wear({ hat: id, outfit: catalogue.outfit[i % catalogue.outfit.length]!.id })
    rider.update(player, mounts[i % 3]!.update(player, i), i)
    assert.equal(meshCount(), count)
    assert.equal(rider.root.getObjectByName('rider head'), head)
    assert.equal(rider.root.getObjectByName(id)?.parent, head)
  }
})

test('a saved achievement coat can be changed without leaving a second mount in the scene', () => {
  const w = new Wardrobe(JSON.stringify({ owned: ['frost', 'dusk'] }))
  const scene = new Group()
  let mount = new Cheetah()
  scene.add(mount.root)
  for (const skin of ['frost', 'dusk', 'amber']) {
    assert.ok(w.cycle('skin', 1))
    mount = mount.withSkin(w.look.skin)
    assert.equal(mount.skin, skin)
    assert.equal(mount.withSkin(w.look.skin), mount)
    assert.equal(scene.children.length, 1)
    assert.equal(scene.children[0], mount.root)
  }
})

test('complete reset clears the journal and only Acacia saves and preferences', async () => {
  const keys = [
    'acacia.rescues',
    'acacia.companion',
    'acacia.wardrobe',
    'acacia.audio',
    'acacia.interface',
    'acacia.graphics',
    'acacia.disableNia',
    'acacia.disableGroundItems',
    'other',
  ]
  const values = new Map(keys.map((k) => [k, 'value']))
  const storage = {
    getItem: (k: string) => values.get(k) ?? null,
    removeItem: (k: string) => values.delete(k),
  }
  await assert.rejects(
    clearGame(storage, {
      clearJournal: async () => {
        throw new Error('Journal unavailable')
      },
    }),
  )
  assert.equal(values.size, keys.length)
  let cleared = false
  await clearGame(storage, {
    clearJournal: async () => {
      cleared = true
    },
  })
  assert.equal(cleared, true)
  assert.deepEqual([...values.keys()], ['other'])
})
