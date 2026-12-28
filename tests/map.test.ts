import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Dungeon } from '../src/game/dungeon.ts'
import { cavePlan } from '../src/game/passage.ts'
import { region, REGION } from '../src/game/terrain.ts'
import {
  activeWaypoint,
  caveView,
  chartFrame,
  chartWaypoint,
  compassWaypoint,
  mapTiles,
  radarWaypoint,
  tileLimit,
} from '../src/ui/map.ts'

test('minimap waypoints follow the terrain nearby and stay on the rim beyond it', () => {
  const rider = { x: 113, z: -171 }
  assert.deepEqual(radarWaypoint(rider, rider), { x: 0, z: 0 })
  assert.deepEqual(radarWaypoint(rider, { x: 121, z: -187 }), { x: 45, z: -90 })
  for (let i = 0; i < 32; i++) {
    const dx = Math.sin((i * Math.PI) / 16)
    const dz = Math.cos((i * Math.PI) / 16)
    for (const distance of [30, 240, 1_000_000]) {
      const pin = radarWaypoint(rider, { x: rider.x + dx * distance, z: rider.z + dz * distance })
      assert.ok(Math.abs(pin.x - dx * 158) < 1e-8)
      assert.ok(Math.abs(pin.z - dz * 158) < 1e-8)
    }
  }
})

test('cave navigation points to the captive, then the exit, preserving the savanna destination', () => {
  const camp = { x: 120, z: 80, camp: true }
  const cave = region(0, 0).cave!
  const room = new Dungeon(cave, false)
  const rescue = activeWaypoint(camp, room)!
  assert.equal(rescue, room.animals[0])
  const rim = radarWaypoint({ x: 0, z: -4 }, rescue, 4.1)
  assert.ok(Math.abs(Math.hypot(rim.x, rim.z) - 158) < 1e-8)
  room.freed = true
  const exit = activeWaypoint(camp, room)!
  assert.deepEqual(exit, { x: 0, z: 0 })
  assert.deepEqual(radarWaypoint({ x: 0, z: -10 }, exit, 4.1), { x: 0, z: 41 })
  assert.deepEqual(activeWaypoint(undefined, new Dungeon(cave, true)), exit)
  assert.equal(activeWaypoint(camp), camp)
  assert.equal(activeWaypoint(), undefined)
})

test('the panned map keeps off-page waypoints on their bearing and fully inside the frame', () => {
  const center = { x: -40, z: 320 }
  for (const frame of [chartFrame(390, 844), chartFrame(1440, 900)]) {
    assert.deepEqual(chartWaypoint(center, { x: -30, z: 305 }, 2, frame), { x: 20, z: -30 })
    for (const [x, z] of [
      [900, 20],
      [-40, 1000],
      [1000, -700],
      [-450, -950],
    ] as const) {
      const pin = chartWaypoint(center, { x, z }, 2, frame)
      const gap = Math.min(frame.x - Math.abs(pin.x), frame.z - Math.abs(pin.z))
      assert.ok(Math.abs(gap - 12) < 1e-8)
      assert.ok(Math.abs(pin.x * (z - center.z) - pin.z * (x - center.x)) < 1e-8)
      assert.equal(Math.sign(pin.x), Math.sign(x - center.x))
      assert.equal(Math.sign(pin.z), Math.sign(z - center.z))
    }
  }
})

test('compass waypoints wrap through north and stay at the correct edge outside the strip', () => {
  const rider = { x: 5, z: 10 }
  const north = { x: 5, z: -80 }
  const pin = (yaw: number) => compassWaypoint(rider, north, yaw, 170, 3.2)
  assert.equal(pin(0), 0)
  assert.ok(Math.abs(pin(2 * Math.PI - Math.PI / 6) + 96) < 1e-8)
  assert.equal(pin(Math.PI / 2), 159)
  assert.equal(pin(-Math.PI / 2), -159)
  assert.equal(compassWaypoint(rider, { x: 10, z: 10 }, -Math.PI / 2, 170, 3.2), 0)
})

test('the chart reveals more terrain along the long edge without stretching the map', () => {
  assert.deepEqual(chartFrame(600, 600), { x: 180, z: 180 })
  assert.deepEqual(chartFrame(900, 600), { x: 270, z: 180 })
  assert.deepEqual(chartFrame(600, 900), { x: 180, z: 270 })
  for (const aspect of [0.25, 0.5, 0.6, 1, 1.8, 2, 4]) {
    const { x, z } = chartFrame(600 * aspect, 600)
    assert.ok(Math.abs(x / z - aspect) < 0.01)
  }
})

test('the chart caches enough surrounding terrain for a half-tile pan in any direction', () => {
  const half = REGION / 2
  for (const frame of [chartFrame(900, 400), chartFrame(600, 600), chartFrame(400, 900)]) {
    const span = { x: (frame.x * 158) / 180, z: (frame.z * 158) / 180 }
    for (const center of [
      { x: 0, z: 0 },
      { x: -half, z: half },
      { x: 127.5, z: -54.25 },
    ]) {
      const tiles = mapTiles(center, span, true)
      const keys = new Set(tiles.map((tile) => tile.key))
      assert.equal(keys.size, tiles.length)
      assert.ok(tiles.length <= tileLimit)
      for (const dx of [-half, 0, half]) {
        for (const dz of [-half, 0, half]) {
          const next = mapTiles({ x: center.x + dx, z: center.z + dz }, span, true)
          for (const { key, gap } of next) if (gap <= 0) assert.ok(keys.has(key))
        }
      }
    }
  }
})

test('only the full map prepares extra tiles, using a separate palette from the radar', () => {
  const center = { x: 0, z: 0 }
  const span = { x: 32, z: 32 }
  const radar = mapTiles(center, span, false)
  const chart = mapTiles(center, span, true)
  assert.equal(radar.length, 1)
  assert.equal(chart.filter((tile) => tile.gap > 0).length, 8)
  const visible = chart.filter((tile) => tile.gap <= 0)
  assert.equal(visible.length, 1)
  assert.notEqual(visible[0]!.key, radar[0]!.key)
})

test('the complete cave outline fits portrait and landscape pages', () => {
  for (let seed = 0; seed < 24; seed++) {
    const plan = cavePlan(seed)
    for (const frame of [chartFrame(900, 400), chartFrame(320, 570)]) {
      const { center, scale } = caveView(plan, frame)
      assert.ok(scale > 0)
      for (const { a, b } of plan.segments) {
        for (const p of [a, b]) {
          // The outermost contour extends 10.5 chart units beyond each wall.
          assert.ok((Math.abs(p.x - center.x) + p.radius) * scale + 10.5 < frame.x)
          assert.ok((Math.abs(p.z - center.z) + p.radius) * scale + 10.5 < frame.z)
        }
      }
    }
  }
})
