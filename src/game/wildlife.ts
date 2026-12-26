import { damp, distance, randomSeed, smooth, TAU, turn, type Point } from './math.ts'
import type { CampSite } from './camp.ts'
import { animalStep, course, hasSpace, offRocks, pathClearance, skirtRocks } from './navigation.ts'
import { centreOf, fleeTogether, herdSpeed, leadHerd, regroup, strideRate, walkTo, wary } from './herds.ts'
import { pursuing, restingView, returnToRocks, settleOnRocks, tryPursuit, updatePursuit } from './pursuit.ts'
import type { Kopje } from './rocks.ts'
import {
  cell,
  cellKey,
  cachedCells,
  clearTrunks,
  confine,
  region,
  lakeDistance,
  lakeRadius,
  basin,
  move,
  obstacles,
  obstacleRadius,
  pushOut,
  seedAt,
  trailDistance,
  trailWidth,
  type Lake,
} from './terrain.ts'
import { Companion } from './companion.ts'
import { followAdult, placeYoung, type Play } from './young.ts'
import { browseCycle, browseSite, type Bough } from './browse.ts'
import { Grid } from './grid.ts'
import type { Actor, Player } from './player.ts'

export type Species =
  'elephant' | 'giraffe' | 'zebra' | 'gazelle' | 'lion' | 'hyena' | 'rhino' | 'buffalo' | 'ostrich'
type Action =
  | 'graze'
  | 'walk'
  | 'drink'
  | 'flee'
  | 'regroup'
  | 'play'
  | 'rest'
  | 'stalk'
  | 'chase'
  | 'return'
  | 'browse'
  | 'alert'
  | 'sick'
  | 'recover'

interface Herd extends Point {
  species: Species
  count: number
  lake?: Lake
  kopje?: Kopje
  range: number
  huntCooldown?: number
  regroup?: { wait: number; remaining: number; chased?: Animal }
  positions?: Point[]
}
export interface Animal extends Actor {
  herd: Herd
  guardian?: Animal
  play?: Play
  scale: number
  action: Action
  timer: number
  reaction: number
  target: Point
  follow?: Point
  bough?: Bough
  phase: number
  headDown: number
  roarTime?: number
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
  return lookAt(p, lake) + (species === 'elephant' ? 0.26 : 0)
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
export const clearance: Record<Species, number> = {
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
    herds.push({ x, z, species, count: species === 'lion' ? 2 : 3, range: r, kopje: area.kopje })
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
        (area.cave && distance(area.cave, p) < 16) ||
        (area.kopje && distance(area.kopje, p) < Math.max(15, area.kopje.footprint + 2.5))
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

// Only needed on placement or when an existing group first meets a newly
// streamed one. Normal walking never displaces a stationary neighbour.
function makeRoom(a: Animal, neighbours: readonly Actor[]) {
  if (hasSpace(a, a, neighbours) && offRocks(a, a)) return
  const p = { x: a.x, z: a.z }
  for (const other of neighbours) {
    if (other !== a) pushOut(p, other, a.clearance + other.clearance + 0.06)
  }
  for (let attempt = 0; attempt < 96; attempt++) {
    skirtRocks(a, p)
    confine(p, 0.978)
    clearTrunks(p, a.clearance)
    if (offRocks(a, p) && hasSpace(a, p, neighbours)) {
      a.x = p.x
      a.z = p.z
      return
    }
    const next = offset(a, attempt * 2.4, 0.85 * Math.sqrt(attempt + 1))
    p.x = next.x
    p.z = next.z
  }
}

export function populate(ix: number, iz: number) {
  const animals: Animal[] = []
  const rand = randomSeed(seedAt(ix, iz, 91))
  const family = randomSeed(seedAt(ix, iz, 93))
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
      if (herd.lake) p = shore(herd, herd.lake, spread * (elephant ? 0.34 : 0.22), elephant ? 1.043 : 1.032)
      const position = herd.positions?.[i]
      if (position) p = { ...position }
      if (!predator) move(p, 0, 0)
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
      const scale = elephant && i === 1 ? 0.9 : 0.91 + rand() * 0.18
      const radius = clearance[herd.species] * scale
      clearTrunks(p, radius)
      const animal: Animal = {
        ...p,
        herd,
        scale,
        clearance: radius,
        predator,
        male: i === 0,
        action,
        timer: herd.lake || predator ? 9 + rand() * 19 : 3 + rand() * 12,
        target: p,
        phase: i * 3 + rand() * 2,
        yaw,
        speed: 0,
        stride: i * 2.4 + yaw,
        reaction: 0,
        headDown: 0,
        lying: predator ? 1 : 0,
      }
      makeRoom(animal, animals)
      if (predator) {
        animal.target = restingView(animal)
        animal.yaw = lookAt(animal, animal.target)
      }
      animals.push(animal)
    }
    if (family() < 0.1) {
      const young = placeYoung(animals.at(-1)!, animals)
      if (young) {
        herd.count++
        animals.push(young)
      }
    }
  }
  return animals
}

export const patients = ['zebra', 'gazelle', 'lion', 'hyena'] as const
export interface SavedCompanion {
  species: (typeof patients)[number]
  male: boolean
  ix: number
  iz: number
}

function rescueAnimal(
  p: Point,
  species: SavedCompanion['species'],
  male: boolean,
  yaw: number,
  phase: number,
  action: 'sick' | 'alert',
): Animal {
  const predator = species === 'lion' || species === 'hyena'
  const scale = 0.96
  return {
    ...p,
    herd: { ...p, species, count: 1, range: 10 },
    predator,
    male,
    scale,
    clearance: clearance[species] * scale,
    action,
    target: p,
    yaw,
    speed: 0,
    stride: 0,
    reaction: 0,
    timer: 0,
    phase,
    headDown: action === 'sick' ? (predator ? 0.14 : 0.42) : 0,
    lying: action === 'sick' ? 1 : 0,
  }
}

// At most one encounter per 144 m square. Use a separate random stream so
// finding or healing an animal never rerolls the resident herds.
export function sickAnimal(ix: number, iz: number, residents?: readonly Animal[]): Animal | undefined {
  const bx = Math.floor(ix / 2),
    bz = Math.floor(iz / 2)
  const start = bx === 0 && bz === 0
  const rand = randomSeed(seedAt(bx, bz, 92))
  // Keep the original four locations and fill the two formerly empty rolls.
  const roll = start ? 0 : Math.floor(rand() * 6)
  const slot = roll < 4 ? roll : Math.floor(rand() * 4)
  if (slot !== ix - 2 * bx + 2 * (iz - 2 * bz)) return
  residents ??= populate(ix, iz)
  const area = region(ix, iz)
  const species = start ? 'zebra' : patients[Math.floor(rand() * patients.length)]!
  for (let i = 0; i < 24; i++) {
    const p = start
      ? { x: 13, z: -3.4 }
      : { x: area.x + (rand() - 0.5) * 44, z: area.z + (rand() - 0.5) * 44 }
    const { x, z } = p
    // Leave the trail and cave approaches open, with room to dismount.
    if (
      lakeDistance(x, z) < 1.28 ||
      trailDistance(x, z) < trailWidth(x, z) + 1.5 ||
      (area.kopje && distance(area.kopje, p) < Math.max(area.kopje.r + 4, area.kopje.footprint + 1)) ||
      (area.cave && distance(area.cave, p) < 14) ||
      residents.some((a) => distance(p, a) < a.clearance + 4) ||
      [...obstacles(p, 5)].some((o) => distance(o, p) < obstacleRadius(o) + 3.5)
    )
      continue
    return rescueAnimal(p, species, rand() < 0.5, start ? 0.94 : rand() * TAU, rand() * TAU, 'sick')
  }
}

// Survey distant map cells without retaining their herds or advancing the
// simulation. The same seed and placement checks apply when they stream in.
const patientSite = cachedCells((ix, iz) => {
  const a = sickAnimal(ix, iz)
  if (a) return { x: a.x, z: a.z }
})

export class Wildlife {
  animals: Animal[] = []
  private readonly healed = new Set<string>()
  private companion?: Companion
  get follower() {
    return this.companion?.animal
  }
  patient?: Animal
  rescuedAnimal?: Animal
  get rescueAge() {
    return this.rescuedAnimal?.timer ?? 0
  }
  private rand = randomSeed(115)
  private readonly playRand = randomSeed(116)
  private readonly grid = new Grid<Animal[]>(
    2,
    (ix, iz) => {
      const group = populate(ix, iz)
      if (!this.healed.has(cellKey(ix, iz))) {
        const patient = sickAnimal(ix, iz, group)
        if (patient) group.push(patient)
      }
      this.animals.push(...group)
      return group
    },
    (group) => {
      const retired = new Set(group)
      if (this.rescuedAnimal && retired.has(this.rescuedAnimal)) this.rescuedAnimal = undefined
      this.animals = this.animals.filter((a) => !retired.has(a))
      for (const a of this.animals)
        if (group.some((b) => a.target === b)) {
          a.target = a.herd
          if (pursuing(a)) a.action = 'alert'
          a.timer = 0
        }
    },
  )
  constructor(focus?: Actor, saved?: SavedCompanion) {
    // Reserve the original encounter before streaming any regions. Restoring
    // a companion must not replay the reward or spawn a second, sick copy.
    if (saved && focus) this.healed.add(cellKey(saved.ix, saved.iz))
    this.grid.update(cell(focus?.x ?? 0), cell(focus?.z ?? 0))
    if (saved && focus) {
      // The starting camera looks across the trail. Keep the companion on
      // the far shoulder so it stays in frame without obscuring the rider.
      const p = offset(focus, focus.yaw - Math.PI / 2 + 0.34, clearance[saved.species] + 1.53)
      const animal = rescueAnimal(p, saved.species, saved.male, lookAt(p, focus), 0, 'alert')
      makeRoom(animal, [focus, ...this.animals])
      this.animals.push(animal)
      this.companion = new Companion(animal, focus)
    }
  }

  patientAt(ix: number, iz: number): Point | undefined {
    if (this.healed.has(cellKey(ix, iz))) return
    const group = this.grid.get(ix, iz)
    return group ? group.find((a) => a.action === 'sick') : patientSite(ix, iz)
  }

  healable(player: Player) {
    if (player.dungeon || player.inTent || player.hopping || player.lift) return
    const animal = this.patient
    if (animal && distance(player.focus, animal) <= 4.2) return animal
  }

  heal(player: Player) {
    const animal = this.healable(player)
    if (!animal) return
    this.healed.add(cellKey(cell(animal.x), cell(animal.z)))
    if (this.follower) this.returnToWild(this.follower)
    const group = this.grid.get(cell(animal.x), cell(animal.z))!
    group.splice(group.indexOf(animal), 1)
    this.companion = new Companion(animal, player.focus)
    this.patient = undefined
    animal.action = 'recover'
    this.rescuedAnimal = animal
    return animal
  }

  // A companion lives outside the streaming grid. Give it back to the
  // current cell so it can roam and retire with the other local animals.
  private returnToWild(animal: Animal) {
    this.companion = undefined
    animal.herd.x = animal.x
    animal.herd.z = animal.z
    animal.target = animal.herd
    animal.action = 'alert'
    animal.timer = 2
    const home = this.grid.get(cell(animal.x), cell(animal.z))
    if (home) home.push(animal)
    else this.animals = this.animals.filter((a) => a !== animal)
  }

  releasable(player: Player) {
    if (player.mounted || player.hopping || player.sitting || player.dungeon) return
    if (this.follower?.action !== 'recover') return this.follower
  }

  freeCompanion(player: Player) {
    const animal = this.releasable(player)
    if (!animal) return false
    this.returnToWild(animal)
    // Let even a normally curious lion leave the rider's side before
    // resuming its usual behaviour. Give a sleeping animal time to rise.
    const away = lookAt(animal, player.focus)
    for (const turn of [0, 0.7, -0.7, 1.4, -1.4]) {
      const target = offset(animal, away + turn, 11)
      clearTrunks(target, pathClearance(animal))
      if (lakeDistance(target.x, target.z) < 1.05 || !offRocks(animal, target)) continue
      animal.action = 'flee'
      animal.target = target
      animal.reaction = animal.lying * 0.7
      animal.timer = 4
      break
    }
    return true
  }

  // Adopt a rescued animal into the entrance's streamed group. Its rig and
  // simulation retire with the cell just like the resident herds.
  release(animal: Animal, ix: number, iz: number) {
    const group = this.grid.get(ix, iz)
    if (!group) return
    makeRoom(animal, this.animals)
    group.push(animal)
    this.animals.push(animal)
  }

  private decide(
    a: Animal,
    night: boolean,
    group: readonly Animal[],
    centre: Point,
    neighbours: readonly Actor[],
  ) {
    const { herd } = a
    const browsed = !!a.bough
    a.bough = undefined
    // Let the herd settle before it considers returning to its grazing
    // patch. A predator closing the gap can still trigger another escape.
    if (a.action === 'flee' && !a.predator) {
      a.action = 'alert'
      a.timer = 3 + this.rand() * 4
      return
    }
    if (a.follow) {
      walkTo(a, a.follow)
      return
    }
    const roll = this.rand()
    a.timer = 4 + this.rand() * 9
    if (a.predator) {
      // One adult stays with a cub even when the rest of the group hunts.
      if (
        herd.kopje &&
        (a.action === 'return' || herd.huntCooldown || this.animals.some((b) => b.guardian === a))
      ) {
        returnToRocks(a, herd.kopje, group, neighbours)
        return
      }
      const home = distance(a, herd)
      const resting = home > 37 || (herd.huntCooldown ?? 0) > 0
      const interested = night || a.action === 'stalk' || roll < 0.24
      if (!resting && interested && tryPursuit(a, group, this.animals, this.follower, night, this.rand))
        return
      if (resting || !night) {
        if (home > herd.range * 0.46) walkTo(a, herd)
        else {
          a.action = 'rest'
          a.target = herd.kopje ? restingView(a) : herd
        }
        return
      }
    }
    if (!a.predator && distance(a, centre) > 10) {
      const p = offset(centre, lookAt(a, centre), a.clearance + 2.2)
      clearTrunks(p, pathClearance(a))
      if (lakeDistance(p.x, p.z) > 1.02 && offRocks(a, p)) {
        walkTo(a, p)
        return
      }
    }
    if (herd.species === 'elephant' && !browsed && roll < 0.38) {
      const site = browseSite(a, group)
      if (site) {
        leadHerd(a, site.stance, group, this.rand)
        a.bough = site.leaves
        return
      }
    }
    if (herd.species === 'giraffe' && roll < 0.61) {
      const nearby = region(cell(herd.x), cell(herd.z)).trees.filter(
        (t) => distance(t, herd) < herd.range + 6 && t.size > 0.72,
      )
      const tree = nearby[Math.floor(this.rand() * nearby.length)]
      if (tree) {
        const p = offset(tree, lookAt(a, tree), 2.6 * tree.size)
        clearTrunks(p, pathClearance(a))
        if (offRocks(a, p)) {
          leadHerd(a, p, group, this.rand)
          return
        }
      }
    }
    if (herd.lake && roll < 0.45) {
      const p = shore(herd, herd.lake, this.rand() * 0.8 - 0.4, herd.species === 'elephant' ? 1.043 : 1.032)
      clearTrunks(p, pathClearance(a))
      if (offRocks(a, p)) {
        leadHerd(a, p, group, this.rand)
        return
      }
    }
    if (roll < 0.67 || a.predator || distance(a, herd) > herd.range + 3) {
      for (let i = 0; i < 8; i++) {
        const p = offset(herd, this.rand() * TAU, herd.range * (0.21 + this.rand()) * (a.predator ? 2.3 : 1))
        clearTrunks(p, pathClearance(a))
        if (lakeDistance(p.x, p.z) > 1.05 && offRocks(a, p)) {
          leadHerd(a, p, group, this.rand)
          return
        }
      }
    } else {
      a.action = herd.species === 'giraffe' ? 'browse' : roll > 0.9 ? 'alert' : 'graze'
    }
  }

  update(dt: number, focus: Actor, night: boolean, companion?: Actor, camp?: CampSite) {
    this.grid.update(cell(focus.x), cell(focus.z))
    this.patient = undefined
    const groups = new Map<Herd, Animal[]>()
    const young: Animal[] = []
    const neighbours = companion ? [focus, companion] : [focus]
    const threats = [...neighbours]
    const barriers = camp && distance(focus, camp) < 128 ? camp.barriers : undefined
    if (barriers) neighbours.push(...barriers)
    for (const a of this.animals) {
      if (a.action === 'recover') {
        a.timer += dt
        a.headDown = damp(a.headDown, 0, 4, dt)
        a.lying = 1 - smooth(0.25, 1.48, a.timer)
        if (a.timer >= 4.5) {
          a.action = 'alert'
          a.timer = 1
          if (a === this.rescuedAnimal) this.rescuedAnimal = undefined
        }
      }
      const d = distance(a, focus)
      if (d > 120) continue
      neighbours.push(a)
      if (a.guardian) {
        young.push(a)
        continue
      }
      // Still an obstacle, but outside herd decisions and predator targeting.
      if (a.action === 'sick') {
        a.phase += dt * 2.6
        if (d < 26 && (!this.patient || d < distance(this.patient, focus))) this.patient = a
        continue
      }
      // Grazers keep their distance even from predators at rest. A sick
      // animal can still be approached to heal it without scattering a herd.
      if (a.predator && (a.action !== 'recover' || a.lying === 0)) threats.push(a)
      if (a === this.follower || a.action === 'recover') continue
      if (d > 112) continue
      const group = groups.get(a.herd)
      if (group) group.push(a)
      else groups.set(a.herd, [a])
    }
    // Cover a follower that is already waiting when the camp streams
    // back in. Adults and youngsters also run makeRoom below.
    if (barriers && this.follower && !hasSpace(this.follower, this.follower, barriers))
      makeRoom(this.follower, neighbours)
    this.companion?.update(dt, focus, neighbours, companion ? camp : undefined)
    for (const [herd, group] of groups) {
      const { species } = herd
      if (herd.huntCooldown) {
        const returning = group.some((a) => a.action === 'return')
        herd.huntCooldown = Math.max(returning ? 15 : 0, herd.huntCooldown - dt)
      }
      const centre = centreOf(group)
      const skittish = wary(species)
      fleeTogether(group, centre, threats, companion ?? focus)
      if (herd.regroup) regroup(group, threats, dt)
      for (const a of group) {
        const gap = distance(a, focus)
        makeRoom(a, neighbours)
        a.timer -= dt
        if (pursuing(a)) updatePursuit(a, focus)
        if (a.timer <= 0 && (!herd.regroup || a.action === 'flee'))
          this.decide(a, night, group, centre, neighbours)
        a.reaction = Math.max(0, a.reaction - dt)
        if (
          !skittish &&
          a.action !== 'flee' &&
          a.action !== 'return' &&
          !(herd.huntCooldown && a.action === 'rest') &&
          gap < (species === 'buffalo' || species === 'rhino' ? 6 : 3.8)
        ) {
          a.action = 'alert'
          a.bough = undefined
          a.target = focus
          a.follow = undefined
          a.timer = 2
        }
        const walking = a.action === 'walk' || a.action === 'regroup'
        const moving = walking || a.action === 'return' || a.action === 'flee' || pursuing(a)
        const remaining = distance(a, a.target)
        const arriving =
          moving &&
          (remaining < (a.action === 'return' ? 0.23 : 0.49) ||
            (walking && remaining < a.clearance + 1.6 && !hasSpace(a, a.target, neighbours)))
        if (arriving && a.action === 'return') {
          settleOnRocks(a)
        } else if (arriving && a.bough && remaining < 0.5) {
          a.action = 'browse'
          a.phase = 0
          a.timer = 2 * browseCycle
        } else if (arriving) {
          a.bough = undefined
          a.action =
            a.herd.lake && lakeDistance(a.x, a.z) < 1.065
              ? 'drink'
              : species === 'giraffe'
                ? 'browse'
                : a.predator || a.action === 'flee'
                  ? 'alert'
                  : 'graze'
          a.timer = 3 + this.rand() * 9
        }
        if (a.action === 'drink' && a.herd.lake)
          a.yaw = turn(a.yaw, drinkFacing(a, a.herd.lake, species), 3, dt)
        if (a.action === 'browse' && a.bough) a.yaw = turn(a.yaw, lookAt(a, a.bough), 5, dt)
        let alignment = 1
        if (moving && !arriving && a.reaction === 0) {
          const { heading, pace: traffic } = course(a, a.target, neighbours)
          a.yaw = turn(a.yaw, heading, a.action === 'flee' || a.action === 'chase' ? 7 : 4, dt)
          alignment = traffic * smooth(-0.15, 0.85, Math.cos(heading - a.yaw))
        } else if ((a.action === 'alert' && gap < 6) || (a.action === 'rest' && herd.kopje)) {
          a.yaw = turn(a.yaw, lookAt(a, a.target), 4, dt)
        }
        a.speed = damp(a.speed, herdSpeed(a, centre) * alignment, 4, dt)
        if (a.speed > 0.02) {
          const travelled = animalStep(a, a.yaw, a.speed * dt, neighbours, 0.978)
          a.speed = travelled / dt
          a.stride += travelled * strideRate(a)
        }
        const drinking = a.action === 'drink'
        const grazing = a.action === 'graze' || a.action === 'browse'
        a.phase +=
          a.bough && a.action === 'browse' ? dt : (dt * (drinking ? 0.98 : grazing ? 1.19 : 0.67)) / a.scale
        // Several bites per patch, followed by a slower lift to chew. At
        // the bank, hold contact with the water between swallows.
        const cycle = Math.sin(a.phase)
        const lower = drinking ? smooth(-0.88, 0.07, cycle) : grazing ? smooth(-0.95, -0.23, cycle) : 0
        a.headDown = damp(a.headDown, lower, drinking ? 5.8 : 4.7, dt)
        a.lying = damp(a.lying, a.action === 'rest' ? 1 : 0, 3, dt)
      }
    }
    for (const a of young) {
      makeRoom(a, neighbours)
      followAdult(a, neighbours, groups.get(a.herd), dt, this.playRand)
    }
  }
}
