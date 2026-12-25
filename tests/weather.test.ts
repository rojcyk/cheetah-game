import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomSeed } from '../src/game/math.ts'
import { Weather, conditions } from '../src/game/weather.ts'

test('fair spells separate adverse weather and account for most play time', () => {
  const weather = new Weather(randomSeed(674))
  const counts = { breeze: 0, rain: 0, storm: 0, wind: 0 }
  const seconds = 24 * 3600
  for (let t = 0; t < seconds; t++) {
    const before = weather.kind
    weather.update(1)
    counts[weather.kind]++
    if (weather.kind !== before) assert.ok(before === 'breeze' || weather.kind === 'breeze')
  }
  assert.ok(counts.breeze > seconds * 0.7 && counts.breeze < seconds * 0.8)
  assert.ok(counts.storm < counts.wind && counts.storm < counts.rain)
  for (const name of conditions) assert.ok(counts[name] > 0)
})

test('manual changes ease from the current mix, leaving wet ground that dries over time', () => {
  const w = new Weather(() => 0.5)
  w.cycle()
  w.update(1.6)
  const drizzle = w.rain
  assert.ok(drizzle > 0 && drizzle < 0.54)
  w.cycle()
  assert.equal(w.rain, drizzle)
  w.update(3.2)
  assert.equal(w.rain, 1)
  assert.equal(w.wet, 1)
  w.cycle()
  w.update(3.2)
  assert.equal(w.rain, 0)
  assert.ok(w.wet > 0.8 && w.wind > 0.5)
  w.update(25)
  assert.equal(w.wet, 0)
  w.cycle()
  w.update(3.2)
  assert.equal(w.kind, 'breeze')
  assert.equal(w.dust, 0)
  assert.ok(w.wind < 0.2)
})

test('lightning precedes a single delayed thunder event even when weather changes', () => {
  const w = new Weather(() => 0.5)
  w.cycle()
  w.cycle()
  w.update(6)
  assert.equal(w.lightning, 1)
  assert.equal(w.thunder, 0)
  w.cycle()
  w.update(1)
  assert.equal(w.lightning, 0)
  assert.equal(w.thunder, 0)
  w.update(1.5)
  assert.equal(w.thunder, 1)
  w.update(22)
  assert.equal(w.thunder, 1)
})
