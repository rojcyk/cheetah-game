import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cavePlan } from '../src/game/passage.ts'
import { REGION } from '../src/game/terrain.ts'
import { caveView, chartFrame, mapTiles, radarWaypoint, tileLimit } from '../src/ui/map.ts'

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
