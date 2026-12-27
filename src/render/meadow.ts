import * as T from 'three'
import { distance, mix, randomSeed, smooth, TAU, turn, type Point } from '../game/math.ts'
import { ground, lakeDistance, obstacles, rockCover, seedAt } from '../game/terrain.ts'
import type { Player } from '../game/player.ts'
import type { Weather } from '../game/weather.ts'
import { Forms, type Vec } from '../models/forms.ts'
import { identify } from './subjects.ts'

interface Perch extends Point {
  y: number
  phase: number
  launch: number
  escape: number
}
interface Bloom extends Point {
  y: number
  phase: number
  tint: T.Color
}
const colours = [0xffb335, 0xfff8a6, 0x55e6f4, 0xff8a59].map((c) => new T.Color(c))

// Sites belong to a grass tile, so returning to a patch restores the
// same flowers and birds. Their animation never changes the terrain seed.
export class Meadow {
  birds: Perch[] = []
  blooms: Bloom[] = []
  private random = randomSeed(0)
  reset(ix: number, iz: number, size: number) {
    this.birds.length = this.blooms.length = 0
    const rand = (this.random = randomSeed(seedAt(ix, iz, 245)))
    const start = ix === 0 && iz === 0
    if (!start && rand() > 0.26) return
    for (let i = 0; i < 10; i++) {
      const x = start ? 5.25 : (ix + rand() * 0.78 - 0.39) * size
      const z = start ? -2.8 : (iz + rand() * 0.78 - 0.39) * size
      if (lakeDistance(x, z) < 1.12 || rockCover(x, z) || !obstacles({ x, z }, 1.7).next().done) continue
      const count = 2 + Math.floor(rand() * 3)
      for (let j = 0; j < count; j++) {
        const angle = j * 2.4 + rand() * 0.45
        const bx = x + Math.sin(angle) * (0.47 + rand() * 0.55)
        const bz = z + Math.cos(angle) * (0.47 + rand() * 0.55)
        if (rockCover(bx, bz) || lakeDistance(bx, bz) < 1.01) continue
        this.birds.push({ x: bx, z: bz, y: ground(bx, bz), phase: rand() * TAU, launch: Infinity, escape: 0 })
      }
      break
    }
  }
  flower(x: number, y: number, z: number) {
    if (this.blooms.length >= 4 || this.random() > 0.19) return
    const tint = colours[Math.floor(this.random() * colours.length)]!
    this.blooms.push({ x, y, z, phase: this.random() * TAU, tint })
  }
}

function starling() {
  const f = new Forms()
  const blue = 0x167b9b,
    ink = 0x202442
  f.oval([0, 0, 0], [0.108, 0.109, 0.177], blue, 1)
  f.oval([0, -0.036, -0.035], [0.098, 0.091, 0.143], 0xf09236, 1)
  f.oval([0, 0.057, -0.084], [0.104, 0.087, 0.096], 0xffedc4, 1)
  f.oval([0, 0.123, -0.107], [0.101, 0.1, 0.112], ink, 1)
  f.rod([0, 0.099, -0.187], [0, 0.087, -0.29], 0.042, 0.002, 0x2a2335)
  for (const s of [-1, 1]) {
    f.oval([s * 0.086, 0.132, -0.161], [0.013, 0.018, 0.018], 0xffedc4, 0)
    f.oval([s * 0.096, 0.132, -0.167], [0.009, 0.013, 0.012], ink, 0)
    f.oval([s * 0.078, 0.012, 0.05], [0.046, 0.078, 0.152], 0x156983, 0, [-0.16, 0, 0])
    f.rod([s * 0.033, 0.005, 0.103], [s * 0.058, 0.061, 0.348], 0.049, 0.011, ink, 4)
    f.rod([s * 0.045, -0.06, 0], [s * 0.05, -0.184, -0.016], 0.012, 0.01, 0x56372e, 4)
    f.rod([s * 0.05, -0.181, 0.005], [s * 0.05, -0.186, -0.094], 0.013, 0.004, 0x56372e, 4)
  }
  return f.geometry()
}
function wing(butterfly: boolean) {
  const f = new Forms()
  const ink = 0x28213a
  if (butterfly) {
    const base: Vec = [0, 0, 0]
    const outline: Vec[] = [
      [0.008, 0.005, -0.054],
      [0.096, 0.011, -0.104],
      [0.131, 0.017, -0.09],
      [0.096, 0.01, -0.003],
      [0.066, 0, 0.071],
      [0.027, 0, 0.074],
      [0.005, 0, 0.026],
    ]
    for (let j = 1; j < outline.length; j++) {
      const a = outline[j - 1]!,
        b = outline[j]!
      const inner = (p: Vec): Vec => [p[0] * 0.78, p[1] * 0.78, p[2] * 0.78]
      const x = inner(a),
        y = inner(b)
      f.tri(base, x, y, 0x745143, 0xffffff, 0xffffff)
      f.tri(x, a, b, ink)
      f.tri(x, b, y, ink)
    }
    f.rod([0, 0, 0.059], [0, 0, -0.06], 0.006, 0.012, ink, 4)
  } else {
    f.tri([0, 0, -0.105], [0.228, 0.054, -0.082], [0.26, 0.05, 0.125], 0x23aac8, 0x1a88b0, ink)
    f.tri([0, 0, -0.105], [0.26, 0.05, 0.125], [0, 0, 0.125], 0x23aac8, ink, 0x1c719a)
    for (let j = 0; j < 5; j++) {
      const z = -0.082 + 0.043 * j
      f.tri(
        [0.227, 0.054, z],
        [0.47 - j * 0.034, 0.018, z + 0.086],
        [0.218, 0.041, z + 0.07],
        0x368baf,
        ink,
        ink,
      )
    }
  }
  return f.geometry()
}

const material = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
function batch(geometry: T.BufferGeometry, capacity: number) {
  const mesh = new T.InstancedMesh(geometry, material, capacity)
  mesh.frustumCulled = mesh.visible = false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  return mesh
}

// Three shared batches for the whole field of view, including wing beats.
export class MeadowLife {
  private bodies = batch(starling(), 96)
  private wings = batch(wing(false), 192)
  private butterflies = batch(wing(true), 192)
  private batches = [this.bodies, this.wings, this.butterflies]
  private pose = new T.Object3D()
  private flap = new T.Matrix4()
  private transform = new T.Matrix4()
  constructor(scene: T.Scene) {
    identify(this.bodies, 'starling')
    identify(this.wings, 'starling')
    identify(this.butterflies, 'butterfly')
    scene.add(...this.batches)
  }
  private pair(mesh: T.InstancedMesh, angle: number, tint?: T.Color) {
    for (let side = -1; side <= 1; side += 2) {
      this.flap.makeRotationZ(side * angle)
      this.flap.elements[0] *= side
      this.flap.elements[1] *= side
      this.transform.multiplyMatrices(this.pose.matrix, this.flap)
      if (tint) mesh.setColorAt(mesh.count, tint)
      mesh.setMatrixAt(mesh.count++, this.transform)
    }
  }
  update(
    fields: Iterable<{ meadow: Meadow }>,
    player: Player,
    t: number,
    day: number,
    weather: Weather,
  ): Point | undefined {
    const { bodies, wings, butterflies, pose } = this
    let takeoff: Point | undefined
    for (const mesh of this.batches) mesh.count = 0
    const light = smooth(0.14, 0.55, day) * smooth(0.82, 0.12, weather.rain)
    if (light > 0)
      for (const { meadow } of fields) {
        // A single startle sends the flock up in quick succession. Only
        // the first bird cues the recording, which contains several wings.
        const first = meadow.birds[0]
        if (first && t - first.launch > 12 && distance(first, player.focus) > 45) {
          for (const b of meadow.birds) b.launch = Infinity
        }
        for (const b of meadow.birds) {
          if (player.camp && distance(b, player.camp) < 3.6 && !Number.isFinite(b.launch)) continue
          const d = distance(b, player.focus)
          if (d > 45) continue
          const near = distance(b, player.cat) < d ? player.cat : player.focus
          if (!Number.isFinite(b.launch) && distance(b, near) < 3.8 + near.speed * 0.27) {
            for (const bird of meadow.birds) {
              bird.launch = t + (bird === b ? 0 : 0.025 * bird.phase)
              bird.escape = Math.atan2(near.x - bird.x, near.z - bird.z) + 0.49 * Math.sin(bird.phase)
            }
            if (light > 0.2) takeoff ??= b
          }
          const age = Math.max(0, t - b.launch)
          const size = light * smooth(39, 26, d) * smooth(4.6, 3.2, age)
          if (!size || bodies.count >= bodies.instanceMatrix.count) continue
          const unfold = smooth(0, 0.23, age)
          const peck = Math.max(0, Math.sin(t * 3.1 + b.phase)) ** 6
          const yaw = turn(b.phase + 0.28 * Math.sin(t * 1.7 + b.phase), b.escape, 14, age)
          const travel = age * (3.3 + 3.1 * smooth(0, 1.3, age))
          const x = b.x - Math.sin(b.escape) * travel,
            z = b.z - Math.cos(b.escape) * travel
          const y = b.y + 0.19 + age * (2.45 + 0.19 * b.phase) + 0.074 * unfold * Math.sin(32 * age)
          pose.position.set(x, age ? Math.max(y, ground(x, z) + 0.18) : y, z)
          pose.scale.setScalar(size * (0.92 + 0.035 * b.phase))
          pose.rotation.set(
            mix(-0.83 * peck, 0.32 - 0.17 * smooth(0.3, 1.5, age), unfold),
            yaw,
            0.14 * unfold * Math.sin(3 * age + b.phase),
            'YXZ',
          )
          pose.updateMatrix()
          bodies.setMatrixAt(bodies.count++, pose.matrix)
          if (unfold) {
            pose.scale.multiplyScalar(unfold)
            pose.updateMatrix()
            this.pair(wings, 0.21 + 0.94 * Math.cos(32 * age + b.phase))
          }
        }
        for (const b of meadow.blooms) {
          if (player.camp && distance(b, player.camp) < 3.6) continue
          const fade = light * smooth(24, 13, distance(b, player.focus)) * smooth(0.91, 0.42, weather.wind)
          if (!fade || butterflies.count >= butterflies.instanceMatrix.count) continue
          const phase = b.phase + t * (1.72 + 0.1 * b.phase)
          const hover = 0.5 + 0.5 * Math.sin(0.63 * phase)
          const r = 0.18 + hover * 0.67
          pose.position.set(
            b.x + r * Math.sin(phase),
            b.y + 0.13 + 0.56 * hover + 0.108 * Math.sin(phase * 3.71),
            b.z + 0.73 * r * Math.cos(phase),
          )
          pose.rotation.set(
            0.24 * Math.cos(phase * 3.71),
            phase - Math.PI / 2,
            0.27 * Math.sin(phase * 1.22),
            'YXZ',
          )
          pose.scale.setScalar(fade * (0.71 + 0.055 * b.phase))
          pose.updateMatrix()
          this.pair(butterflies, 0.61 + 0.83 * Math.sin(t * 31 + phase * 2.5), b.tint)
        }
      }
    for (const mesh of this.batches) {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
    return takeoff
  }
}
