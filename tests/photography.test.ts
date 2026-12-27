import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as T from 'three'
import { DayClock } from '../src/game/clock.ts'
import { Dungeon } from '../src/game/dungeon.ts'
import { Player, type Input } from '../src/game/player.ts'
import { region } from '../src/game/terrain.ts'
import { FieldCamera } from '../src/render/lens.ts'
import { groundDetailLayer } from '../src/render/fade.ts'
import { visibleSubjects } from '../src/render/subjects.ts'
import { bendSheet } from '../src/ui/pageTurn.ts'
import { fieldNotes } from '../src/ui/photos.ts'

const idle: Input = { forward: 0, right: 0, jump: false, sprint: false, mount: false }

test('the lens follows movement at eye height while free aim stays independent of steering', () => {
  const player = new Player()
  const lens = new FieldCamera()
  const cam = lens.update(player, 16 / 9)
  assert.ok(cam.layers.isEnabled(groundDetailLayer))
  assert.equal(lens.yaw, player.cat.yaw)
  const base = cam.position.y
  lens.pan(160, -80, 800)
  lens.update(player, 16 / 9)
  const facing = cam.getWorldDirection(new T.Vector3())
  assert.ok(facing.y > 0)
  const original = player.focus.yaw
  for (let i = 0; i < 24; i++) {
    player.update(1 / 60, { ...idle, forward: 1, right: 1, jump: i === 0 })
    lens.update(player, 16 / 9)
  }
  assert.notEqual(player.cat.yaw, original)
  assert.notEqual(player.cat.x, 0)
  assert.equal(cam.position.x, player.cat.x)
  assert.equal(cam.position.z, player.cat.z)
  assert.ok(cam.position.y > base + 1)
  assert.ok(facing.distanceTo(cam.getWorldDirection(new T.Vector3())) < 1e-8)
  lens.centre()
  lens.update(player, 16 / 9)
  assert.equal(lens.yaw, player.cat.yaw)
})

test('optical zoom scales the projection, respects rotation and never moves the eye', () => {
  const lens = new FieldCamera()
  const player = new Player()
  const cam = lens.update(player, 16 / 9)
  const eye = cam.position.clone()
  const focal = cam.projectionMatrix.elements[5]
  lens.magnify(40)
  lens.update(player, 16 / 9)
  assert.equal(cam.zoom, 8)
  assert.equal(cam.projectionMatrix.elements[5], 8 * focal)
  lens.update(player, 9 / 16)
  assert.equal(cam.aspect, 9 / 16)
  assert.equal(cam.zoom, 8)
  assert.ok(cam.position.equals(eye))
  lens.magnify(0.001)
  assert.equal(cam.zoom, 1)
  lens.pan(0, 10000, 500)
  lens.update(player, 9 / 16)
  assert.ok(cam.rotation.x > -Math.PI / 2)
})

test('journal notes freeze the moment and the lens resets free look across a cave entrance', () => {
  const clock = new DayClock()
  const lens = new FieldCamera()
  const player = new Player()
  player.relocate({ x: -13, z: -19 }, 0)
  const surface = fieldNotes(player, clock, 'Breeze')
  lens.update(player, 1)
  lens.pan(200, 40, 600)
  clock.skip()
  player.relocate({ x: 0, z: -5 }, 0, new Dungeon(region(0, 0).cave!, false))
  const cave = fieldNotes(player, clock, 'Rain')
  lens.update(player, 1)
  assert.equal(lens.yaw, 0)
  assert.equal(surface.place, 'Watering hole')
  assert.equal(cave.place, 'Torchlight Hollow')
  assert.notEqual(surface.time, cave.time)
  assert.equal(surface.weather, 'Breeze')
})

test('camera moves from the saddle to the fire and keeps the tent doorway in view', () => {
  const lens = new FieldCamera()
  const player = new Player()
  function tick(input: Partial<Input> = {}) {
    player.update(1 / 60, { ...idle, ...input })
    return lens.update(player, 390 / 844)
  }
  const saddle = tick().position.y
  tick({ mount: true })
  for (let i = 0; i < 42; i++) tick()
  const walking = tick().position.y
  assert.ok(saddle > walking)
  tick({ camp: true })
  tick({ camp: true })
  for (let i = 0; i < 60; i++) tick()
  assert.ok(tick().position.y < walking)
  lens.pan(-180, 70, 650)
  const cam = tick({ tent: true })
  assert.equal(fieldNotes(player, new DayClock(), 'Rain').place, 'Inside the tent')
  assert.equal(lens.yaw, player.girl.yaw)
  cam.updateMatrixWorld()
  const fire = player.camp!
  const point = new T.Vector3(fire.x, player.elevation(fire.x, fire.z) + 0.42, fire.z).project(cam)
  assert.ok(Math.max(Math.abs(point.x), Math.abs(point.y)) < 1)
})

test('captions rank distinct subjects by visible coverage, keeping babies and filtering specks', () => {
  const pixels = new Uint8Array(100 * 4)
  for (let i = 0; i < 90; i++) pixels[i * 4] = i < 21 ? 1 : i < 86 ? 2 : 3
  assert.deepEqual(visibleSubjects(pixels, ['zebra', 'baby zebra', 'elephant']), ['baby zebra', 'zebra'])
  assert.deepEqual(visibleSubjects(new Uint8Array(40), ['lion']), [])
})

test('a journal leaf curls around a fixed binding without stretching or going through the book', () => {
  const width = 463.5
  for (let frame = 0; frame <= 60; frame++) {
    const edges = bendSheet(frame / 60, width, 16)
    assert.deepEqual(edges[0], { x: 0, y: 0, z: 0, shade: 0 })
    for (let i = 1; i < edges.length; i++) {
      const a = edges[i - 1]!,
        b = edges[i]!
      assert.ok(b.z >= 0)
      assert.ok(Math.abs(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) - width / 16) < 1e-8)
    }
    const tip = edges.at(-1)!
    if (frame === 0 || frame === 60) {
      assert.ok(Math.abs(tip.x - (frame === 0 ? width : -width)) < 1e-8)
      assert.ok(Math.abs(tip.z) < 1e-8)
    }
    if (frame === 30) {
      assert.ok(tip.z > width * 0.7)
      assert.ok(edges[8]!.x > tip.x + width * 0.1)
    }
  }
})
