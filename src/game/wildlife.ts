import { clamp, damp, distance, randomSeed, smooth, TAU, turn, type Point } from './math.ts'
import { pathClearance, pathHeading } from './navigation.ts'
import {
  cell,
  clearTrunks,
  confine,
  region,
  lakeDistance,
  lakeRadius,
  basin,
  move,
  pushOut,
  seedAt,
  trailDistance,
  type Lake,
} from './terrain.ts'
import { Grid } from './grid.ts'
import type { Actor } from './player.ts'

export type Species =
  'elephant' | 'giraffe' | 'zebra' | 'gazelle' | 'lion' | 'hyena' | 'rhino' | 'buffalo' | 'ostrich'
type Action = 'graze' | 'walk' | 'drink' | 'flee' | 'rest' | 'stalk' | 'browse' | 'alert'

interface Herd extends Point {
  species: Species
  count: number
  lake?: Lake
  range: number
  positions?: Point[]
}
export interface Animal extends Actor {
  herd: Herd
  scale: number
  action: Action
  timer: number
  target: Point
  phase: number
  headDown: number
  lying: number
  predator: boolean
  male: boolean
}

const offset = (p: Point, a: number, d: number) => ({ x: p.x + Math.sin(a) * d, z: p.z + Math.cos(a) * d })
const lookAt = (a: Point, b: Point) => Math.atan2(a.x - b.x, a.z - b.z)

function shore(p: Point, lake: Lake, angle: number, reach: number) {
  const a = Math.atan2((p.x - lake.x) / lake.rx, (p.z - lake.z) / lake.rz) + angle
  const dx = Math.sin(a) * lake.rx,
    dz = Math.cos(a) * lake.rz
  const radius = lakeRadius(lake, lake.x + dx, lake.z + dz)
  return { x: lake.x + (dx * reach) / radius, z: lake.z + (dz * reach) / radius }
}

function drinkFacing(p: Point, lake: Lake, species: Species) {
  return lookAt(p, lake) + (species === 'elephant' ? 1.04 : 0)
}

const grazers: Species[] = [
  'gazelle',
  'zebra',
  'giraffe',
  'ostrich',
  'buffalo',
  'rhino',
  'elephant',
  'gazelle',
  'zebra',
]
const drinkers: Species[] = ['elephant', 'zebra', 'buffalo']

// Space to turn the body and head beside a trunk, in metres at adult scale.
const clearance: Record<Species, number> = {
  elephant: 2.04,
  rhino: 1.86,
  buffalo: 1.52,
  giraffe: 1.5,
  zebra: 1.24,
  lion: 1.16,
  hyena: 0.96,
  ostrich: 0.86,
  gazelle: 0.81,
}

// Herd homes are independent of scenery and of the order cells load in.
// Only one group can claim a waterhole. Other groups start on dry ground.
export function herdHomes(ix: number, iz: number) {
  const area = region(ix, iz),
    rand = randomSeed(seedAt(ix, iz, 90))
  const herds: Herd[] = []
  const start = ix === 0 && iz === 0
  if (ix % 2 === 0 && iz % 2 === 0) {
    const lake = basin(ix / 2, iz / 2)
    if (lake) {
      const species = start ? 'elephant' : drinkers[Math.floor(rand() * drinkers.length)]!
      const bank = shore(lake, lake, start ? 0.61 : rand() * TAU, 1.08)
      herds.push({ ...bank, species, count: start ? 2 : 2 + Math.floor(rand() * 2), lake, range: 7 })
    }
  }
  if (area.kopje && (start || rand() < 0.85)) {
    const { x, z, r } = area.kopje
    const species = start || rand() < 0.5 ? 'lion' : 'hyena'
    herds.push({ x, z, species, count: species === 'lion' ? 2 : 3, range: r })
  }
  if (start) {
    herds.push({
      species: 'gazelle',
      x: 6.1,
      z: -8.5,
      count: 2,
      range: 6,
      positions: [
        { x: 5.25, z: -5.6 },
        { x: 5.85, z: -11.85 },
      ],
    })
    return herds
  }
  const groups = rand() < 0.65 ? 2 : 1
  for (let i = 0; i < groups; i++) {
    const species = grazers[Math.floor(rand() * grazers.length)]!
    for (let attempt = 0; attempt < 24; attempt++) {
      const p = { x: area.x + (rand() - 0.5) * 53, z: area.z + (rand() - 0.5) * 53 }
      if (
        lakeDistance(p.x, p.z) < 1.98 ||
        trailDistance(p.x, p.z) < 3 ||
        herds.some((h) => distance(p, h) < 25) ||
        (area.kopje && distance(area.kopje, p) < 15)
      )
        continue
      const count =
        species === 'rhino'
          ? 1
          : species === 'elephant' || species === 'giraffe'
            ? 2
            : 3 + Math.floor(3 * rand())
      herds.push({ ...p, species, count, range: 9 + rand() * 6 })
      break
    }
  }
  return herds
}

export function populate(ix: number, iz: number) {
  const animals: Animal[] = []
  const rand = randomSeed(seedAt(ix, iz, 91))
  for (const herd of herdHomes(ix, iz)) {
    const elephant = herd.species === 'elephant'
    const predator = herd.species === 'lion' || herd.species === 'hyena'
    const facing = rand() * TAU
    for (let i = 0; i < herd.count; i++) {
      const spread = i - (herd.count - 1) / 2
      let p = offset(
        herd,
        i * 2.4 + facing,
        herd.count === 1 ? 0 : herd.range * (predator ? 0.26 : 0.3 + rand() * 0.29),
      )
      if (herd.lake) p = shore(herd, herd.lake, spread * (elephant ? 0.34 : 0.22), elephant ? 1.048 : 1.074)
      const position = herd.positions?.[i]
      if (position) p = { ...position }
      if (!predator) move(p, 0, 0, 0)
      confine(p, 0.98)
      const yaw = herd.lake
        ? drinkFacing(p, herd.lake, herd.species)
        : herd.positions
          ? 2.36 - i * 0.91
          : facing + rand() - 0.5
      const action = predator
        ? 'rest'
        : herd.lake
          ? 'drink'
          : herd.species === 'giraffe'
            ? 'browse'
            : herd.positions && !i
              ? 'alert'
              : 'graze'
      const scale = elephant && i === 1 ? 0.64 : 0.91 + rand() * 0.18
      const radius = clearance[herd.species] * scale
      clearTrunks(p, radius)
      animals.push({
        ...p,
        herd,
        scale,
        clearance: radius,
        predator,
        male: i === 0,
        action,
        timer: 9 + rand() * 19,
        target: p,
        phase: i * 3 + rand() * 2,
        yaw,
        speed: 0,
        stride: 0,
        headDown: 0,
        lying: predator ? 1 : 0,
      })
    }
  }
  return animals
}

export class Wildlife {
  animals: Animal[] = []
  private rand = randomSeed(115)
  private readonly grid = new Grid<Animal[]>(
    2,
    (ix, iz) => {
      const group = populate(ix, iz)
      this.animals.push(...group)
      return group
    },
    (group) => {
      const retired = new Set(group)
      this.animals = this.animals.filter((a) => !retired.has(a))
      for (const a of this.animals)
        if (group.some((b) => a.target === b)) {
          a.target = a.herd
          a.timer = 0
        }
    },
  )
  constructor() {
    this.grid.update(0, 0)
  }

  private decide(a: Animal, night: boolean) {
    const { herd } = a
    const roll = this.rand()
    a.timer = 4 + this.rand() * 9
    if (a.predator && (!night || distance(a, herd) > 37)) {
      if (distance(a, herd) > herd.range * 0.46) {
        a.action = 'walk'
        a.target = herd
      } else a.action = 'rest'
      return
    }
    if (a.predator) {
      let prey: Animal | undefined
      for (const b of this.animals) {
        if (b.herd.species !== 'gazelle' && b.herd.species !== 'zebra') continue
        if (distance(a, b) < (prey ? distance(a, prey) : 39)) prey = b
      }
      if (prey) {
        a.action = 'stalk'
        a.target = prey
        a.timer = 4
        return
      }
    }
    if (herd.species === 'giraffe' && roll < 0.61) {
      const nearby = region(cell(herd.x), cell(herd.z)).trees.filter(
        (t) => distance(t, herd) < herd.range + 6 && t.size > 0.72,
      )
      const tree = nearby[Math.floor(this.rand() * nearby.length)]
      if (tree) {
        a.action = 'walk'
        a.target = offset(tree, lookAt(a, tree), 2.6 * tree.size)
        clearTrunks(a.target, pathClearance(a))
        return
      }
    }
    if (herd.lake && roll < 0.45) {
      a.target = shore(herd, herd.lake, this.rand() * 0.8 - 0.4, herd.species === 'elephant' ? 1.048 : 1.074)
      clearTrunks(a.target, pathClearance(a))
      a.action = 'walk'
      return
    }
    if (roll < 0.67 || a.predator || distance(a, herd) > herd.range + 3) {
      a.action = 'walk'
      for (let i = 0; i < 8; i++) {
        const p = offset(herd, this.rand() * TAU, herd.range * (0.21 + this.rand()) * (a.predator ? 2.3 : 1))
        clearTrunks(p, pathClearance(a))
        if (lakeDistance(p.x, p.z) > 1.05) {
          a.target = p
          break
        }
      }
    } else {
      a.action = herd.species === 'giraffe' ? 'browse' : roll > 0.9 ? 'alert' : 'graze'
    }
  }

  update(dt: number, focus: Actor, night: boolean) {
    this.grid.update(cell(focus.x), cell(focus.z))
    const active = this.animals.filter((a) => distance(a, focus) < 112)
    const hunters = active.filter((a) => a.predator)
    for (const a of active) {
      const { species } = a.herd
      const gap = distance(a, focus)
      a.timer -= dt
      if (a.timer <= 0) this.decide(a, night)
      const wary =
        species === 'gazelle' || species === 'zebra' || species === 'giraffe' || species === 'ostrich'
      let threat: Point | undefined
      if (wary) {
        if (gap < (species === 'gazelle' || species === 'ostrich' ? 6.8 : 5) + focus.speed * 0.35)
          threat = focus
        for (const predator of hunters)
          if (predator.action === 'stalk' && distance(a, predator) < 11) threat = predator
      }
      if (threat) {
        a.action = 'flee'
        a.timer = 2.2
        a.target = offset(a, lookAt(a, threat), 13)
      } else if (!wary && gap < (species === 'buffalo' || species === 'rhino' ? 6 : 3.8)) {
        a.action = 'alert'
        a.target = focus
        a.timer = 2
      }
      const moving = a.action === 'walk' || a.action === 'flee' || a.action === 'stalk'
      const arriving = moving && distance(a, a.target) < 0.49
      if (arriving) {
        a.action =
          a.herd.lake && lakeDistance(a.x, a.z) < 1.14 ? 'drink' : species === 'giraffe' ? 'browse' : 'alert'
        a.timer = 3 + this.rand() * 9
      }
      const pace =
        a.action === 'flee'
          ? species === 'gazelle' || species === 'ostrich'
            ? 9
            : 6
          : a.action === 'walk'
            ? 1.03
            : a.action === 'stalk'
              ? 2.15
              : 0
      a.speed = damp(a.speed, pace, 4, dt)
      if (a.action === 'drink' && a.herd.lake)
        a.yaw = turn(a.yaw, drinkFacing(a, a.herd.lake, species), 3, dt)
      if (moving && !arriving) a.yaw = turn(a.yaw, pathHeading(a, a.target), a.action === 'flee' ? 7 : 4, dt)
      else if (a.action === 'alert' && gap < 6) a.yaw = turn(a.yaw, lookAt(a, a.target), 4, dt)
      if (a.speed > 0.02) {
        move(a, -Math.sin(a.yaw) * a.speed * dt, -Math.cos(a.yaw) * a.speed * dt, 0, a.clearance)
        a.stride += a.speed * dt * (species === 'giraffe' ? 1.7 : species === 'elephant' ? 2.1 : 3.47)
      }
      const size = species === 'elephant' ? 2.45 : species === 'rhino' || species === 'buffalo' ? 1.91 : 1.18
      for (const other of active) {
        if (other === a || Math.abs(a.x - other.x) > 2.6) continue
        pushOut(a, other, size * a.scale)
      }
      confine(a, 0.978)
      // Herd separation can push even a stationary animal into a trunk.
      clearTrunks(a, a.clearance)
      a.phase += dt * 0.67
      const drink = a.action === 'drink' || a.action === 'graze'
      a.headDown = damp(a.headDown, drink ? smooth(0.09, 0.43, 0.5 + 0.5 * Math.sin(a.phase)) : 0, 2.4, dt)
      a.lying = damp(a.lying, a.action === 'rest' ? 1 : 0, 3, dt)
      if (gap < 2.8) pushOut(focus, a, clamp(size * 0.7 * a.scale, 0.66, 1.9))
    }
    confine(focus)
    clearTrunks(focus, focus.clearance)
  }
}
