import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FrameRate } from '../src/render/frameRate.ts'

test('the FPS readout counts frame intervals and excludes time spent paused', () => {
  const rate = new FrameRate()
  assert.equal(rate.record(0), undefined)
  for (let i = 1; i < 45; i++) assert.equal(rate.record((i * 750) / 45), undefined)
  assert.equal(rate.record(750), 60)
  rate.record(775)
  rate.reset()
  assert.equal(rate.record(90000), undefined)
  for (let i = 1; i < 30; i++) rate.record(90000 + i * 25)
  assert.equal(rate.record(90750), 40)
})

test('fixed resolution keeps the FPS readout without carrying slow samples into adaptive mode', () => {
  const rate = new FrameRate()
  let now = 0
  function slowSamples(n: number) {
    for (let i = 0; i < n; i++) {
      for (let j = 1; j < 30; j++) rate.record(now + j * 25)
      now += 750
      assert.equal(rate.record(now), 40)
    }
  }
  rate.record(now)
  slowSamples(3)
  assert.equal(rate.scale, 0.85)
  rate.reset()
  assert.equal(rate.scale, 0.85)
  rate.setAdaptive(false)
  assert.equal(rate.scale, 1)
  rate.record(now)
  slowSamples(6)
  rate.setAdaptive(true)
  assert.equal(rate.scale, 1)
  rate.record(now)
  slowSamples(2)
  assert.equal(rate.scale, 1)
  slowSamples(1)
  assert.equal(rate.scale, 0.85)
})

test('adaptive resolution ignores brief hitches, limits reductions, and restores detail slowly', () => {
  const rate = new FrameRate()
  let now = 0
  rate.record(now)
  function sample(frames: number) {
    for (let i = 1; i <= frames; i++) rate.record(now + (i * 750) / frames)
    now += 750
  }
  sample(20)
  sample(20)
  sample(45)
  assert.equal(rate.scale, 1)
  // Sustained 53 FPS should trigger a reduction, even on a 60 Hz panel.
  for (let i = 0; i < 3; i++) sample(40)
  assert.equal(rate.scale, 0.85)
  for (let i = 0; i < 10; i++) sample(30)
  assert.equal(rate.scale, 0.7)
  for (let i = 0; i < 16; i++) sample(44)
  assert.equal(rate.scale, 0.7)
  for (let i = 0; i < 15; i++) sample(45)
  assert.equal(rate.scale, 0.7)
  sample(45)
  assert.equal(rate.scale, 0.85)
  for (let i = 0; i < 16; i++) sample(45)
  assert.equal(rate.scale, 1)
})
