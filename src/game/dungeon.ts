import { clamp, damp, smooth, turn, type Point } from './math.ts'
import { cell, clearTrunks, entrance, pushOut, type Cave } from './terrain.ts'
import { clearance, type Animal, type Species, type Wildlife } from './wildlife.ts'
import { cavePlan, gateHalfWidth, tunnelEnd, type CavePlan } from './passage.ts'
import type { Actor, Player } from './player.ts'

const rescues = [
  'gazelle',
  'zebra',
  'lion',
  'ostrich',
  'buffalo',
  'hyena',
  'rhino',
  'giraffe',
] as const satisfies readonly Exclude<Species, 'elephant'>[]

function stranded(cave: Cave, gate: Point): Animal {
  const species = cave.id === '0,0' ? 'gazelle' : rescues[cave.seed % rescues.length]!
  const scale = species === 'giraffe' ? 0.75 : 0.94
  const home = { x: gate.x + 1.15, z: gate.z - 2.8 }
  return {
    ...home,
    herd: { ...home, species, count: 1, range: 10 },
    scale,
    clearance: clearance[species] * scale,
    male: true,
    predator: species === 'hyena' || species === 'lion',
    action: 'alert',
    target: home,
    yaw: Math.PI - 0.44,
    speed: 0,
    stride: 0,
    timer: 0,
    reaction: 0,
    phase: 0,
    headDown: 0,
    lying: 0,
  }
}

export class Dungeon {
  readonly cave: Cave
  readonly animals: Animal[] = []
  freed = false
  private opening = 0

  readonly plan: CavePlan

  constructor(cave: Cave, cleared: boolean) {
    this.plan = cavePlan(cave.seed)
    this.cave = cave
    this.freed = cleared
    if (cleared) this.opening = 1
    else this.animals.push(stranded(cave, this.plan.gate))
  }

  get gate() {
    return smooth(0, 0.67, this.opening)
  }
  get rescueAge() {
    return this.freed && this.animals.length ? this.opening : 0
  }
  get rescuedAnimal() {
    return this.freed ? this.animals[0] : undefined
  }
  canFree(p: Point) {
    return !this.freed && Math.hypot(p.x - this.plan.gate.x, p.z - this.plan.gate.z) < 5.4
  }

  // Pick a clear side of the rider before reaching them. The corridor
  // always has room for a passing lane, even for the largest rescue.
  advance(dt: number, companions: readonly Actor[]) {
    const a = this.animals[0]
    if (!a || !this.freed) return
    this.opening += dt
    if (this.opening < 0.6) return
    const gateZ = this.plan.gate.z
    const next = this.plan.uphill(a.z + 3)
    let x = next.x
    for (const other of companions) {
      if (other.z < a.z - 1 || other.z > a.z + 6) continue
      const gap = other.clearance + a.clearance + 0.8
      if (Math.abs(x - other.x) < gap) x = other.x + (other.x >= a.x ? -gap : gap)
    }
    const edge = next.radius - a.clearance
    x = clamp(x, next.x - edge, next.x + edge)
    a.yaw = turn(a.yaw, Math.atan2(a.x - x, -3), 9, dt)
    // Ease past the rider at the gate, then build to a 9 m/s run.
    a.speed = damp(a.speed, 5.8 + 3.2 * smooth(gateZ, gateZ + 18, a.z), 3.8, dt)
    const step = a.speed * dt
    a.x -= Math.sin(a.yaw) * step
    a.z -= Math.cos(a.yaw) * step
    for (const other of companions) pushOut(a, other, a.clearance + other.clearance)
    // Bound the shoulders at the posts, then fan out on the uphill side.
    const lane = this.plan.uphill(a.z)
    const limit = Math.min(
      lane.radius - a.clearance,
      gateHalfWidth - 0.23 - a.clearance * 0.43 + Math.max(0, a.z - gateZ),
    )
    a.x = clamp(a.x, lane.x - limit, lane.x + limit)
    a.stride += step * (a.herd.species === 'giraffe' ? 1.7 : 3.47)
    a.action = 'flee'
    if (a.z >= tunnelEnd) return this.animals.pop()
  }
}

function outside(cave: Cave, d: number) {
  return { x: cave.mouth.x + Math.sin(cave.yaw) * d, z: cave.mouth.z + Math.cos(cave.yaw) * d }
}

export class Caves {
  readonly cleared = new Set<string>()
  private readonly escaping = new Set<Dungeon>()

  prompt(player: Player) {
    const room = player.dungeon
    if (!room || player.hopping || player.lift) return
    if (player.focus.z >= -2.45) return 'Return to savanna'
    if (room.canFree(player.focus)) return 'Free the ' + room.animals[0]!.herd.species
  }

  update(dt: number, player: Player, wildlife: Wildlife, interact: boolean) {
    const room = player.dungeon
    const p = player.focus
    let rescued: Animal | undefined
    if (!room) {
      // Only cross the threshold between the braziers. The wider entrance
      // query is also used to guide approaching riders around solid rock.
      const cave = entrance(p)
      if (cave && !player.inTent && !player.hopping && !player.lift) {
        const dx = p.x - cave.mouth.x,
          dz = p.z - cave.mouth.z
        const sin = Math.sin(cave.yaw),
          cos = Math.cos(cave.yaw)
        const depth = dx * sin + dz * cos
        if (depth >= 0 && depth <= 1.65 && Math.abs(dx * cos - dz * sin) < 1.85) {
          const visit =
            [...this.escaping].find((r) => r.cave.id === cave.id) ??
            new Dungeon(cave, this.cleared.has(cave.id))
          player.relocate({ x: 0, z: -3.3 }, 0, visit)
        }
      }
    } else if (p.z >= 0.5 || (interact && p.z >= -2.45)) {
      player.relocate(room.cave.approach, room.cave.yaw + Math.PI)
    } else if (interact && !player.hopping && !player.lift && room.canFree(p)) {
      room.freed = true
      rescued = room.animals[0]
      this.cleared.add(room.cave.id)
      this.escaping.add(room)
    }
    for (const run of this.escaping) {
      const nearby = player.dungeon === run ? (player.mounted ? [player.cat] : [player.girl, player.cat]) : []
      const animal = run.advance(dt, nearby)
      if (!animal) continue
      this.escaping.delete(run)
      const cave = run.cave
      const home = outside(cave, 14)
      const spawn = outside(cave, 2.4)
      clearTrunks(spawn, animal.clearance)
      Object.assign(animal, spawn, { yaw: cave.yaw + Math.PI, timer: 2.6, target: home })
      Object.assign(animal.herd, home)
      wildlife.release(animal, cell(cave.x), cell(cave.z))
    }
    return rescued
  }
}
