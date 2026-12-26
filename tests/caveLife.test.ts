import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { Dungeon } from '../src/game/dungeon.ts'
import { region } from '../src/game/terrain.ts'
import { Fauna } from '../src/models/animals.ts'
import { rescueHeart } from '../src/render/rescueHeart.ts'
import { cavePlan, floorY } from '../src/game/passage.ts'
import { CaveLife } from '../src/render/caveLife.ts'

test('bats and lizards move within the floor and vault, reusing their batches across caves', () => {
  const scene = new T.Scene()
  const life = new CaveLife(scene, new T.MeshBasicMaterial())
  const batches = scene.children.filter((m) => m instanceof T.InstancedMesh)
  const matrix = new T.Matrix4(),
    point = new T.Vector3()
  for (let seed = 0; seed < 8; seed++) {
    const plan = cavePlan(seed * 719)
    life.populate(plan)
    const home = plan.junctions[0]!.origin
    const ground = new Set<number>(),
      air = new Set<number>()
    for (let i = 0; i < 60; i++) {
      life.update(home, seed * 6 + i / 10)
      for (const batch of batches) {
        assert.ok(batch.count <= batch.instanceMatrix.count)
        for (let j = 0; j < batch.count; j++) {
          batch.getMatrixAt(j, matrix)
          point.setFromMatrixPosition(matrix)
          const { x, y, z } = point
          assert.ok(plan.inside(x, z, 0.12))
          const h = y - floorY(z)
          assert.ok(h >= -0.01 && h < plan.vaultHeight(x, z, plan.clearanceAt(x, z)))
          if (j === 0) (h > 2 ? air : ground).add(Math.round(x * 100))
        }
      }
    }
    assert.ok(air.size > 20 && ground.size > 8)
    life.update({ x: 1000, z: 1000 }, seed * 6 + 6)
    assert.ok(batches.every((b) => b.count === 0))
    assert.deepEqual(scene.children, batches)
  }
})

test('the heart rises and rotates above the release point before dispersing once per rescue', () => {
  const scene = new T.Scene()
  const fauna = new Fauna(scene, true)
  const camera = new T.PerspectiveCamera()
  const gate = cavePlan(region(0, 0).cave!.seed).gate
  camera.position.set(gate.x, floorY(gate.z) + 2, gate.z + 10)
  const render = rescueHeart(scene)
  const heart = scene.getObjectByName('Rescue heart')!
  const [, gem, dust] = heart.children
  assert.ok(gem instanceof T.Mesh && dust instanceof T.Mesh)
  assert.ok(dust.geometry instanceof T.InstancedBufferGeometry)
  assert.equal(dust.geometry.instanceCount, gem.geometry.getAttribute('position').count / 3)
  const cave = region(0, 0).cave!
  const room = new Dungeon(cave, false)
  function advance(seconds: number) {
    for (let i = 0; i < Math.round(seconds * 60); i++) room.advance(1 / 60, [])
    fauna.update(room.animals, camera.position, room.rescueAge)
    render(room, fauna, camera)
  }
  advance(0.1)
  assert.ok(!heart.visible)
  room.freed = true
  advance(0.3)
  const origin = heart.position.clone()
  const angle = gem.rotation.y
  assert.ok(heart.visible && gem.visible && !dust.visible)
  advance(1.3)
  assert.ok(heart.position.y > origin.y && gem.rotation.y > angle)
  assert.equal(heart.position.z, origin.z)
  assert.notEqual(room.animals[0]!.z, origin.z)
  advance(0.9)
  assert.ok(dust.visible && gem.visible)
  advance(0.7)
  assert.ok(dust.visible && !gem.visible)
  advance(1.1)
  assert.ok(!heart.visible)
  render(new Dungeon(cave, true), fauna, camera)
  assert.ok(!heart.visible)
})
