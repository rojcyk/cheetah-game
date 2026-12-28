import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cavePlan } from '../src/game/passage.ts'
import { REGION } from '../src/game/terrain.ts'
import { caveView, chartFrame } from '../src/ui/map.ts'

test('the chart reveals more terrain along the long edge without stretching the map', () => {
  assert.deepEqual(chartFrame(600, 600), { x: 180, z: 180 })
  assert.deepEqual(chartFrame(900, 600), { x: 270, z: 180 })
  assert.deepEqual(chartFrame(600, 900), { x: 180, z: 270 })
  // Each axis can straddle an extra cell when panned off the origin.
  const cells = (half: number) => Math.ceil((2 * half * 158) / (180 * REGION)) + 1
  for (const aspect of [0.25, 0.5, 0.6, 1, 1.8, 2, 4]) {
    const { x, z } = chartFrame(600 * aspect, 600)
    assert.ok(Math.abs(x / z - aspect) < 0.01)
    assert.ok(cells(x) * cells(z) <= 64)
  }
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
