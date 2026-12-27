import * as T from 'three'
import { distance, randomSeed, smooth, TAU, turn, type Point } from '../game/math.ts'
import { floorY, type CavePlan } from '../game/passage.ts'
import { bat, lizard } from '../models/caveLife.ts'
import { identify } from './subjects.ts'

// Pose a single rig many times, batching each moving part into one draw.
// Buffers stay the same size as we move between caves.
function batch(scene: T.Scene, root: T.Group, capacity: number, label: 'bat' | 'lizard') {
  const parts: { part: T.Mesh; copies: T.InstancedMesh }[] = []
  root.traverse((part) => {
    if (!(part instanceof T.Mesh)) return
    const copies = new T.InstancedMesh(part.geometry, part.material, capacity)
    identify(copies, label)
    copies.instanceMatrix.setUsage(T.DynamicDrawUsage)
    copies.frustumCulled = false
    scene.add(copies)
    parts.push({ part, copies })
  })
  let count = 0
  return {
    add() {
      root.updateMatrixWorld(true)
      for (const { part, copies } of parts) copies.setMatrixAt(count, part.matrixWorld)
      count++
    },
    finish() {
      for (const { copies } of parts) {
        copies.visible = count > 0
        copies.count = count
        copies.instanceMatrix.needsUpdate = true
      }
      count = 0
    },
  }
}

function residents(plan: CavePlan) {
  const rand = randomSeed(plan.seed ^ 0x30ab48)
  const forks = plan.junctions.map((j) => j.origin)
  const halls = [...forks, ...plan.chambers]
  const roosts = halls.flatMap((home, i) => {
    // Let some chambers stay quiet. Members of a flight share an
    // angular speed so that faster wing beats don't lead to overtaking.
    if (i > 0 && i < forks.length && rand() < 0.45) return []
    const count = i === 0 ? 3 : 1 + Math.floor(rand() * 4)
    const speed = (rand() < 0.5 ? 1 : -1) * (1.15 + rand() * 0.36)
    return Array.from({ length: count }, (_, j) => ({
      home,
      angle: (j * TAU) / count + rand() * 0.32,
      speed,
      radius: Math.min(home.radius - 2.8, 2.9 + rand() * 1.25),
      size: 0.88 + rand() * 0.3,
      phase: rand() * TAU,
    }))
  })
  const dens = [...halls, ...plan.junctions.map((j) => j.branch.at(-1)!)]
  const skinks = dens.flatMap((home, i) =>
    (i === 0 || rand() < 0.45 ? [-1, 1] : [rand() < 0.5 ? -1 : 1]).map((side) => {
      const x = home.x + side * (1.1 + rand() * 1.2),
        z = home.z + rand() * 2.2
      return {
        home,
        x,
        z,
        target: { x, z },
        yaw: rand() * TAU,
        phase: rand() * TAU,
        rest: rand() * 5,
        size: 0.73 + rand() * 0.31,
      }
    }),
  )
  return { rand, roosts, skinks }
}

type Skink = ReturnType<typeof residents>['skinks'][number]

function scurry(a: Skink, focus: Point, rand: () => number, dt: number) {
  const startled = distance(a, focus) < 3.6
  const gap = distance(a, a.target)
  if (gap < 0.08 || (startled && distance(a.target, focus) < 2.4)) {
    a.rest -= dt
    if (!startled && a.rest > 0) return 0
    // Stay on the clear side of the outcrop. The disc around each den
    // is inside the floor, so the direct dart between two sites is safe.
    const r = Math.min(4.25, a.home.radius - 1.2)
    for (let i = 0; i < 8; i++) {
      const angle = rand() * TAU
      const x = a.home.x + r * Math.cos(angle)
      const z = a.home.z + 0.6 + r * 0.68 * Math.sin(angle)
      if (startled && Math.hypot(x - focus.x, z - focus.z) < 4) continue
      a.target.x = x
      a.target.z = z
      break
    }
    a.rest = 2 + rand() * 5
    return 0
  }
  const heading = Math.atan2(a.x - a.target.x, a.z - a.target.z)
  a.yaw = turn(a.yaw, heading, 19, dt)
  if (Math.cos(a.yaw - heading) < 0.7) return 0
  const step = Math.min(gap, dt * (startled ? 5.7 : 2.35))
  a.x += ((a.target.x - a.x) * step) / gap
  a.z += ((a.target.z - a.z) * step) / gap
  a.phase += step * 12
  return startled ? 1 : 0.75
}

export class CaveLife {
  private readonly flyer = bat()
  private readonly crawler: ReturnType<typeof lizard>
  private readonly wings: ReturnType<typeof batch>
  private readonly feet: ReturnType<typeof batch>
  private population?: ReturnType<typeof residents>
  private last = 0
  constructor(scene: T.Scene, shade: T.Material) {
    this.crawler = lizard(shade)
    this.wings = batch(scene, this.flyer.root, 6 * 4, 'bat')
    this.feet = batch(scene, this.crawler.root, 9 * 2, 'lizard')
  }
  populate(plan: CavePlan) {
    this.population = residents(plan)
  }
  update(focus: Point, t: number) {
    if (!this.population) return
    const dt = Math.min(0.08, t - this.last)
    this.last = t
    const { skinks, roosts, rand } = this.population
    for (const a of roosts) {
      const fade = smooth(32, 21, distance(focus, a.home))
      if (!fade) continue
      const u = a.angle + t * a.speed + 0.19 * Math.sin(t * 1.7 + a.phase)
      const r = a.radius
      const x = a.home.x + r * Math.sin(u),
        z = a.home.z + 0.4 + 0.68 * r * Math.cos(u)
      const wingBeat = t * (26 + a.phase) + a.phase
      const height = 3.78 + 0.54 * Math.sin(u * 2 + a.phase) + 0.17 * Math.cos(u) + 0.044 * Math.sin(wingBeat)
      const root = this.flyer.root
      root.position.set(x, floorY(z) + height, z)
      root.rotation.set(
        0.22 * Math.cos(u * 2 + a.phase),
        Math.atan2(-Math.cos(u) * a.speed, 0.68 * Math.sin(u) * a.speed),
        -Math.sign(a.speed) * 0.37,
        'YXZ',
      )
      root.scale.setScalar(a.size * fade)
      this.flyer.pose(wingBeat, 0.12 + 0.88 * smooth(-0.9, -0.23, Math.sin(t * 2.9 + a.phase)))
      this.wings.add()
    }
    for (const a of skinks) {
      const fade = smooth(23, 14, distance(a, focus))
      if (!fade) continue
      const speed = scurry(a, focus, rand, dt)
      const root = this.crawler.root
      root.position.set(a.x, floorY(a.z) + 0.008, a.z)
      root.rotation.set(-Math.atan(0.095), a.yaw, 0)
      root.scale.setScalar(a.size * fade)
      this.crawler.pose(a.phase + 0.27 * Math.sin(t * 2.5), speed)
      this.feet.add()
    }
    this.wings.finish()
    this.feet.finish()
  }
}
