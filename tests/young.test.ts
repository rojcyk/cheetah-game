import { test } from 'node:test'
import assert from 'node:assert/strict'
import { distance } from '../src/game/math.ts'
import { hasSpace, offRocks } from '../src/game/navigation.ts'
import { Player } from '../src/game/player.ts'
import { tryPursuit } from '../src/game/pursuit.ts'
import { ground, lakeDistance, rockCover } from '../src/game/terrain.ts'
import { clearance, populate, Wildlife } from '../src/game/wildlife.ts'

test('all wild species can have one rare youngster beside an adult in the same streamed herd', () => {
  const species = new Set<string>()
  let families = 0,
    herds = 0
  for (let x = -12; x <= 12; x++) {
    for (let z = -12; z <= 12; z++) {
      const group = populate(x, z)
      herds += new Set(group.map((a) => a.herd)).size
      const young = group.filter((a) => a.guardian)
      assert.equal(young.length, new Set(young.map((a) => a.herd)).size)
      families += young.length
      for (const a of young) {
        const adult = a.guardian!
        species.add(a.herd.species)
        assert.ok(group.includes(adult) && !adult.guardian && adult.herd === a.herd)
        assert.ok(a.scale < adult.scale * 0.75)
        assert.ok(distance(a, adult) < a.clearance + adult.clearance + 1.3)
        assert.ok(hasSpace(a, a, group) && offRocks(a, a) && lakeDistance(a.x, a.z) > 1)
      }
    }
  }
  assert.deepEqual(species, new Set(Object.keys(clearance)))
  assert.ok(families / herds > 0.07 && families / herds < 0.13)
})

test('a young gazelle keeps up during a chase and regroup without becoming a target', () => {
  const animals = populate(0, -3)
  const young = animals.find((a) => a.guardian && a.herd.species === 'gazelle')!
  const adult = young.guardian!
  const player = new Player()
  Object.assign(player.cat, { x: adult.x + 24, z: adult.z - 17 })
  const w = new Wildlife(player.focus)
  const lion = populate(0, 0).find((a) => a.predator)!
  Object.assign(lion, { x: adult.x + 15, z: adult.z + 3, yaw: 1.55, lying: 0 })
  assert.equal(
    tryPursuit(lion, [lion], [young], undefined, true, () => 0),
    false,
  )
  assert.ok(tryPursuit(lion, [lion], [young, adult], undefined, true, () => 0))
  assert.equal(lion.target, adult)
  assert.ok(tryPursuit(lion, [lion], [young, adult], undefined, true, () => 0))
  w.animals = [...animals.filter((a) => a.herd === young.herd), lion]
  let sprinted = false
  for (let i = 0; i < 30 * 18; i++) {
    w.update(1 / 30, player.focus, true)
    assert.ok(distance(young, adult) < 5)
    assert.ok(hasSpace(young, young, w.animals))
    if (young.action === 'flee' && young.speed > 5) sprinted = true
  }
  assert.ok(sprinted)
  assert.notEqual(young.action, 'flee')
  assert.equal(adult.herd.regroup, undefined)
})

test('a lion cub stays on the outcrop with a resting adult while another lion hunts', () => {
  const pride = populate(5, -2).filter((a) => a.herd.species === 'lion')
  const cub = pride.find((a) => a.guardian)!
  const adult = cub.guardian!
  const hunter = pride.find((a) => a !== adult && a !== cub)!
  const player = new Player()
  Object.assign(player.cat, { x: adult.x - 25, z: adult.z - 18 })
  const w = new Wildlife(player.focus)
  const prey = populate(0, 0).find((a) => a.herd.species === 'gazelle')!
  Object.assign(prey, { x: hunter.x + 21, z: hunter.z, timer: 30 })
  hunter.timer = adult.timer = 0
  w.animals = [...pride, prey]
  let hunted = false
  for (let i = 0; i < 30 * 12; i++) {
    w.update(1 / 30, player.focus, true)
    if (hunter.action === 'chase') hunted = true
    assert.equal(adult.action, 'rest')
    assert.ok(cub.action === 'rest' || cub.action === 'alert')
    assert.ok(distance(cub, adult) < 3 && rockCover(cub.x, cub.z) > 0.9)
  }
  assert.ok(hunted)
})

function grazingPair() {
  const player = new Player()
  const w = new Wildlife(player.focus)
  const foal = populate(-1, -4).find((a) => a.guardian && a.herd.species === 'zebra')!
  const adult = foal.guardian!
  // An open stretch of the starting trail, with enough space on both sides.
  Object.assign(adult, { x: -4.7, z: 18.8, yaw: -0.85, timer: 120 })
  Object.assign(foal, { x: adult.x - adult.clearance - foal.clearance - 0.74, z: adult.z, yaw: -1.6 })
  w.animals = [adult, foal]
  const tick = () => w.update(1 / 60, player.focus, false)
  return { player, w, adult, foal, tick }
}

test('a foal makes occasional short runs around its parent and settles beside it between runs', () => {
  const { w, adult, foal, tick } = grazingPair()
  let runs = 0,
    resting = 0,
    playing = 0,
    fastest = 0
  let crossed = false
  for (let frame = 0; frame < 60 * 70; frame++) {
    tick()
    assert.ok(distance(foal, adult) <= 4.8)
    assert.ok(hasSpace(foal, foal, w.animals))
    if (foal.action === 'play') {
      if (!playing) {
        if (runs) assert.ok(resting >= 16)
        runs++
      }
      resting = 0
      playing += 1 / 60
      assert.ok(playing < 5.5)
      fastest = Math.max(fastest, foal.speed)
      if (foal.x > adult.x + 1.5) crossed = true
    } else {
      playing = 0
      resting += 1 / 60
      if (resting > 4) {
        assert.equal(foal.action, 'graze')
        assert.ok(distance(foal, adult) < 3)
      }
    }
  }
  assert.ok(crossed && fastest > 3 && runs >= 2 && runs <= 4)
})

test('the foal breaks off play immediately when its parent flees', () => {
  const { player, adult, foal, tick } = grazingPair()
  foal.timer = 0
  for (let i = 0; i < 60; i++) tick()
  assert.ok(foal.play && foal.speed > 2)
  Object.assign(player.cat, { x: adult.x, z: adult.z + 4 })
  tick()
  assert.equal(adult.action, 'flee')
  assert.equal(foal.play, undefined)
  assert.notEqual(foal.action, 'play')
  for (let i = 0; i < 60 * 6; i++) {
    tick()
    assert.equal(foal.play, undefined)
    assert.ok(distance(foal, adult) < 5)
  }
})

test('a playful cub turns back on the ledge and stays near its resting parent', () => {
  const pride = populate(5, -2).filter((a) => a.herd.species === 'lion')
  const cub = pride.find((a) => a.guardian)!
  const adult = cub.guardian!
  const player = new Player()
  Object.assign(player.cat, { x: adult.x - 12, z: adult.z + 3 })
  const w = new Wildlife(player.focus)
  w.animals = pride
  cub.timer = 1.1
  let turned = false
  for (let i = 0; i < 60 * 7; i++) {
    w.update(1 / 60, player.focus, false)
    if (cub.play?.reversed && cub.speed > 1) turned = true
    assert.ok(hasSpace(cub, cub, pride))
    assert.ok(distance(cub, adult) < 3 && rockCover(cub.x, cub.z) > 0.9)
    assert.ok(Math.abs(ground(cub.x, cub.z) - ground(adult.x, adult.z)) < 1.05)
  }
  assert.ok(turned)
  assert.equal(cub.play, undefined)
})
