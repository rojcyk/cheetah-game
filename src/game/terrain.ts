import { clamp, distance, mix, randomSeed, smooth, TAU, type Point } from './math.ts'
import { formation, rockHeight, rockStyles, type Kopje } from './rocks.ts'

export const REGION = 72
export const BASIN = REGION * 2
export const cell = (coordinate: number, size = REGION) => Math.floor(coordinate / size + 0.5)
export const cellKey = (x: number, z: number) => x + ',' + z
export interface Lake extends Point {
  rx: number
  rz: number
  level: number
  phase: number
}
export const treeVariants = { acacia: 8, baobab: 2, fanPalm: 2, fever: 2, marula: 2, candelabra: 2 } as const
export type TreeKind = keyof typeof treeVariants
export interface Tree extends Point {
  kind: TreeKind
  size: number
  seed: number
  variant: number
}
export interface Cave extends Point {
  id: string
  yaw: number
  mouth: Point
  seed: number
  approach: Point
}
export const caveRadius = 5.55
export interface Region {
  cave?: Cave
  x: number
  z: number
  trees: Tree[]
  kopje?: Kopje
}

// Separate streams for terrain, foliage and wildlife. Visiting cells in a
// different order (including via the map) must never change their contents.
export function seedAt(ix: number, iz: number, stream: number) {
  let n = Math.imul(ix, 0x9e3779b1) ^ Math.imul(iz, 0x85ebca77) ^ Math.imul(stream, 0x27d4eb2d) ^ 816
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
  return (n ^ (n >>> 16)) >>> 0
}

export function cachedCells<T>(generate: (x: number, z: number) => T) {
  const cache = new Map<string, T>()
  let lastX = NaN,
    lastZ = NaN,
    last: T
  return (ix: number, iz: number): T => {
    if (ix === lastX && iz === lastZ) return last
    const key = cellKey(ix, iz)
    if (!cache.has(key)) {
      if (cache.size >= 256) cache.delete(cache.keys().next().value!)
      cache.set(key, generate(ix, iz))
    }
    lastX = ix
    lastZ = iz
    return (last = cache.get(key)!)
  }
}

function noise(x: number, z: number, scale: number, stream: number) {
  x /= scale
  z /= scale
  const i = Math.floor(x),
    j = Math.floor(z)
  const u = smooth(0, 1, x - i),
    v = smooth(0, 1, z - j)
  const a = mix(seedAt(i, j, stream), seedAt(i + 1, j, stream), u)
  const b = mix(seedAt(i, j + 1, stream), seedAt(i + 1, j + 1, stream), u)
  return mix(a, b, v) / 2147483648 - 1
}

// Slow variations in ground cover link greener grass and denser groves.
// The opening clearing keeps its own dry golden palette.
export function moisture(x: number, z: number) {
  const patch = noise(x, z, 107, 72) + 0.32 * noise(x, z, 31, 73)
  return smooth(18, 65, Math.hypot(x, z)) * clamp(patch * 1.35, -1, 1)
}

const trunk: Record<TreeKind, number> = {
  acacia: 0.29,
  baobab: 1.06,
  fanPalm: 0.24,
  fever: 0.27,
  marula: 0.44,
  candelabra: 0.34,
}
export const oldBaobab = (tree: Tree) => tree.kind === 'baobab' && tree.variant === 1
const giantSize = 2.84
const giantRadius = 1.48
export const trunkRadius = (tree: Tree) => tree.size * (oldBaobab(tree) ? giantRadius : trunk[tree.kind])

function chooseTree(p: Point, roll: number): TreeKind {
  const wet = moisture(p.x, p.z)
  if (lakeDistance(p.x, p.z) < 1.9) {
    if (roll < 0.4) return 'fanPalm'
    if (roll < 0.8) return 'fever'
    return 'acacia'
  }
  if (roll < 0.065) return 'baobab'
  if (roll < 0.15 - 0.08 * wet) return 'candelabra'
  if (roll < 0.35) return 'marula'
  if (roll < 0.38 + 0.23 * wet) return 'fever'
  return 'acacia'
}

function plains(x: number, z: number) {
  const hills = 5.3 * noise(x, z, 96, 11) + 2.25 * noise(x, z, 35, 12) + 0.54 * noise(x, z, 13, 13)
  return (
    (hills + 1.15) * smooth(9, 58, Math.hypot(x, z)) +
    0.11 * Math.sin(0.52 * x + 0.18 * z) * Math.sin(0.53 * z) +
    0.065 * Math.sin(0.73 * x - 0.34 * z)
  )
}

// The largest lake and its entire bank fit inside its basin. The same
// invariant holds for rocky outcrops in the smaller regions.
export const basin = cachedCells((ix, iz): Lake | undefined => {
  if (!ix && !iz) return { x: -13, z: -19, rx: 14.5, rz: 10.5, level: -0.5, phase: 0 }
  const rand = randomSeed(seedAt(ix, iz, 41))
  if (rand() > 0.69) return
  const x = ix * BASIN + (rand() - 0.5) * 56,
    z = iz * BASIN + (rand() - 0.5) * 56
  return { x, z, rx: 10 + rand() * 9, rz: 8 + rand() * 10, level: plains(x, z) - 0.66, phase: rand() * TAU }
})
export const localLake = (x: number, z: number) => basin(cell(x, BASIN), cell(z, BASIN))

export function lakeRadius(lake: Lake, x: number, z: number) {
  const dx = (x - lake.x) / lake.rx,
    dz = (z - lake.z) / lake.rz
  const a = Math.atan2(dz, dx) + lake.phase
  return (
    Math.sqrt(dx * dx + dz * dz) *
    (1 + 0.065 * Math.sin(3 * a) + 0.04 * Math.sin(5 * a + 1.3) + 0.03 * Math.sin(8 * a))
  )
}
export function lakeDistance(x: number, z: number) {
  const lake = localLake(x, z)
  return lake ? lakeRadius(lake, x, z) : Infinity
}

// Trails meander. Check the full pad as well as its centre before
// upgrading a site so a landmark never closes the nearby riding route.
function landmarkSpace(x: number, z: number, r: number) {
  if (trailDistance(x, z) < r + 2 || lakeDistance(x, z) < 1.5 + r / 8) return false
  for (let i = 0; i < 32; i++) {
    const a = (TAU * i) / 32
    const px = x + r * Math.cos(a),
      pz = z + r * Math.sin(a)
    if (trailDistance(px, pz) < 2.5 || lakeDistance(px, pz) < 1.2) return false
  }
  return true
}

export const outcrop = cachedCells((ix, iz): Kopje | undefined => {
  const shape = randomSeed(seedAt(ix, iz, 56))
  if (!ix && !iz) return formation({ x: 14, z: -24, r: 5, h: 2.4 }, shape, soil)
  const rand = randomSeed(seedAt(ix, iz, 54))
  if (rand() > 0.42) return
  const x = ix * REGION + (rand() - 0.5) * 36,
    z = iz * REGION + (rand() - 0.5) * 36
  if (lakeDistance(x, z) < 2.35 || trailDistance(x, z) < 5) return
  const style = rockStyles[seedAt(ix, iz, 57) % rockStyles.length]!
  const size = rand()
  const margin = REGION / 2 - Math.max(Math.abs(x - ix * REGION), Math.abs(z - iz * REGION))
  // Among existing outcrops, reserve an occasional isolated one for
  // skyline-scale formations. Two examples are within a short ride of home.
  const east = ix === 1 && iz === 0,
    northwest = ix === -1 && iz === -1
  const monument = randomSeed(seedAt(ix, iz, 587))
  const radius = Math.min((margin - 1) / 2, 12.4 + size * 2.9)
  if ((east || northwest || monument() < 0.23) && radius >= 11.5 && landmarkSpace(x, z, radius * 1.45)) {
    const style = east || (!northwest && monument() < 0.5) ? 'spires' : 'mesa'
    return formation({ x, z, r: radius, h: 12.4 + monument() * 3.2 }, shape, soil, style)
  }
  const r = Math.min((margin - 1) / 2, 3.8 + size ** 1.35 * 7.2)
  const h = (1.65 + 2.45 * size + 1.65 * rand()) * (style === 'terraces' ? 0.68 : style === 'tor' ? 1.16 : 1)
  return formation({ x, z, r, h }, shape, soil, style)
})

export function soil(x: number, z: number) {
  let y = plains(x, z)
  const lake = localLake(x, z)
  if (lake) {
    const d = lakeRadius(lake, x, z)
    if (d < 1.75) {
      const bank = lake.level + clamp((d - 1) * 2.25, -0.91, 0.6)
      y = mix(bank, y, smooth(1.05, 1.75, d))
    }
  }
  return y
}

export function ground(x: number, z: number) {
  const k = outcrop(cell(x), cell(z))
  const y = soil(x, z)
  return k ? Math.max(y, rockHeight(k, x, z)) : y
}

export function waterDepth(x: number, z: number) {
  const lake = localLake(x, z)
  if (!lake || lakeRadius(lake, x, z) >= 1) return 0
  return Math.max(0, lake.level - ground(x, z))
}

export function rockCover(x: number, z: number) {
  const k = outcrop(cell(x), cell(z))
  if (!k) return 0
  const top = rockHeight(k, x, z)
  return Number.isFinite(top) ? smooth(-0.2, 0.02, top - soil(x, z)) : 0
}

// Average the front and back contacts across short ledges. This keeps
// the body clear of a step while the rear feet are still climbing it.
export function footing(p: Point, yaw: number, span: number) {
  const y = ground(p.x, p.z)
  const k = outcrop(cell(p.x), cell(p.z))
  if (!k || Math.abs(p.x - k.x) > 2 * k.r + span || Math.abs(p.z - k.z) > 2 * k.r + span)
    return { y, pitch: 0 }
  const x = Math.sin(yaw) * span,
    z = Math.cos(yaw) * span
  const front = ground(p.x - x, p.z - z),
    rear = ground(p.x + x, p.z + z)
  return {
    y: Math.max(y - 0.045, 0.25 * y + 0.375 * (front + rear)),
    pitch: clamp(Math.atan2(front - rear, span * 2), -0.49, 0.49),
  }
}

export const TRAIL_X = 129,
  TRAIL_Z = 153
export function trailX(z: number, lane: number) {
  return (
    lane * TRAIL_X -
    5.8 * Math.sin(0.088 * z + lane) -
    1.7 * Math.sin(0.23 * z + lane) * smooth(0, 18, Math.abs(z)) +
    24 * noise(lane * 211, z, 63, 61) * (lane === 0 ? smooth(25, 60, Math.abs(z)) : 1)
  )
}
export function trailZ(x: number, lane: number) {
  return (
    lane * TRAIL_Z +
    38 -
    9 * Math.sin(x * 0.071 + lane) +
    4 * Math.cos(0.16 * x) +
    27 * noise(x, lane * 177, 79, 62)
  )
}
export function trailDistance(x: number, z: number) {
  return Math.min(Math.abs(x - trailX(z, cell(x, TRAIL_X))), Math.abs(z - trailZ(x, cell(z - 38, TRAIL_Z))))
}
export function trailWidth(x: number, z: number) {
  return 1.22 + 0.26 * Math.cos(z * 0.76) + 0.17 * Math.cos(x * 1.91 + z * 1.45)
}

// Keep the full outcrop and its approach in one cell. The first opening
// faces the starting clearing. Other mouths face in seeded directions.
function caveSite(ix: number, iz: number, kopje?: Kopje): Cave | undefined {
  const seed = seedAt(ix, iz, 1147)
  const rand = randomSeed(seed)
  const first = !ix && !iz
  if (!first && (kopje || rand() > 0.21)) return
  for (let i = 0; i < 10; i++) {
    const yaw = first ? -1.11 : rand() * TAU
    const dx = Math.sin(yaw),
      dz = Math.cos(yaw)
    const x = first ? -30.4 * dx : ix * REGION + (rand() - 0.5) * 40
    const z = first ? -30.4 * dz : iz * REGION + (rand() - 0.5) * 40
    const mouth = { x: x + dx * caveRadius, z: z + dz * caveRadius }
    const approach = { x: mouth.x + dx * 5.25, z: mouth.z + dz * 5.25 }
    if (
      !first &&
      (lakeDistance(x, z) < 2.35 ||
        trailDistance(x, z) < 11 ||
        lakeDistance(mouth.x, mouth.z) < 1.9 ||
        trailDistance(mouth.x, mouth.z) < 6 ||
        lakeDistance(approach.x, approach.z) < 1.32 ||
        Math.abs(soil(x, z) - soil(mouth.x, mouth.z)) > 1)
    )
      continue
    return { id: cellKey(ix, iz), seed, x, z, yaw, mouth, approach }
  }
}

function ancientTree(ix: number, iz: number): Tree | undefined {
  const rand = randomSeed(seedAt(ix, iz, 588))
  const first = ix === 0 && iz === -1
  if (!first && rand() > 0.075) return
  for (let i = 0; i < 8; i++) {
    const x = first ? 15 : ix * REGION + (rand() - 0.5) * 35
    const z = first ? -55 : iz * REGION + (rand() - 0.5) * 35
    if (landmarkSpace(x, z, 5.6))
      return { x, z, kind: 'baobab', variant: 1, seed: rand() * TAU, size: giantSize - rand() * 0.52 }
  }
}

export const region = cachedCells((ix, iz): Region => {
  const x = ix * REGION,
    z = iz * REGION
  const kopje = outcrop(ix, iz)
  const cave = caveSite(ix, iz, kopje)
  const rand = randomSeed(seedAt(ix, iz, 70))
  // Preserve the established tree locations in cells that previously
  // consumed 20 sets of three random samples for boulders.
  if (kopje) for (let i = 0; i < 60; i++) rand()
  const trees: Tree[] = []
  if (!ix && !iz) {
    trees.push(
      { x: 7.62, z: -6.4, size: 1.18, seed: 56, kind: 'acacia', variant: 0 },
      { x: -9.45, z: -5.8, size: 1.15, seed: 147, kind: 'acacia', variant: 1 },
      { x: -4.7, z: -32, size: 1.14, seed: 881, kind: 'acacia', variant: 2 },
      { x: 22, z: -32, size: 1.36, seed: 567, kind: 'baobab', variant: 0 },
      { x: 3.8, z: 11, size: 0.8, seed: 43, kind: 'marula', variant: 0 },
      { x: -14, z: -32, size: 1.02, seed: 3, kind: 'fanPalm', variant: 0 },
      { x: -20.5, z: -31.2, size: 0.8, seed: 2, kind: 'fanPalm', variant: 1 },
      { x: -29, z: -28, size: 1.04, seed: 17, kind: 'fever', variant: 0 },
      { x: 22.7, z: -4, size: 0.93, seed: 71, kind: 'candelabra', variant: 1 },
    )
  }
  const density = 0.52 + 0.39 * moisture(x, z)
  for (let i = 0; i < 25; i++) {
    if (rand() > density) continue
    const p = {
      x: x + ((i % 5) - 2) * 14.4 + (rand() - 0.5) * 9.4,
      z: z + (Math.floor(i / 5) - 2) * 14.4 + (rand() - 0.5) * 9.4,
    }
    if (
      Math.hypot(p.x, p.z) < 31 ||
      lakeDistance(p.x, p.z) < 1.17 ||
      trailDistance(p.x, p.z) < 2.55 ||
      (kopje &&
        distance(kopje, p) <
          (kopje.style === 'mesa' || kopje.style === 'spires' ? kopje.footprint + 1 : kopje.r * 1.25)) ||
      trees.some((t) => distance(t, p) < 6.2)
    )
      continue
    const size = 0.5 + rand() ** 1.3 * 0.97,
      seed = rand() * TAU
    const kind = chooseTree(p, rand())
    trees.push({
      ...p,
      kind,
      size,
      seed,
      variant:
        kind === 'baobab' ? 0 : Math.floor((seedAt(ix, iz, 110 + i) / 4294967296) * treeVariants[kind]),
    })
  }
  // Filter after generation so neighbouring tree variants stay stable.
  const elder = !kopje && !cave ? ancientTree(ix, iz) : undefined
  const clear = elder
    ? [elder, ...trees.filter((t) => distance(t, elder) > 13)]
    : cave
      ? trees.filter(
          (t) => distance(t, cave) > 8 && distance(t, cave.mouth) > 6 && distance(t, cave.approach) > 4,
        )
      : trees
  return { x, z, kopje, cave, trees: clear }
})

// A large animal can be in reach of a trunk across a region boundary.
// Include even the broadest ancient baobab roots in cross-cell probes.
export function* nearbyTrees(p: Point, reach: number) {
  const r = reach + giantSize * giantRadius
  for (let i = cell(p.x - r); i <= cell(p.x + r); i++)
    for (let j = cell(p.z - r); j <= cell(p.z + r); j++)
      for (const tree of region(i, j).trees) {
        const extent = reach + (oldBaobab(tree) ? trunkRadius(tree) : 1.6)
        if (Math.abs(tree.x - p.x) <= extent && Math.abs(tree.z - p.z) <= extent) yield tree
      }
}

export function entrance(p: Point) {
  const cave = region(cell(p.x), cell(p.z)).cave
  if (cave && distance(p, cave.mouth) < 4.8) return cave
}

// Cave sites are at least 8 m from the boundary, including the entrance.
export function* obstacles(p: Point, reach: number) {
  yield* nearbyTrees(p, reach)
  const r = reach + caveRadius
  for (let i = cell(p.x - r); i <= cell(p.x + r); i++)
    for (let j = cell(p.z - r); j <= cell(p.z + r); j++) {
      const cave = region(i, j).cave
      if (cave && Math.abs(cave.x - p.x) <= r && Math.abs(cave.z - p.z) <= r) yield cave
    }
}
export const obstacleRadius = (object: Tree | Cave) => ('mouth' in object ? caveRadius : trunkRadius(object))

export function clearTrunks(p: Point, clearance: number, shoreline = 0.978) {
  for (const tree of obstacles(p, clearance)) {
    const radius = obstacleRadius(tree) + clearance
    if (distance(p, tree) >= radius - 1e-8) continue
    pushOut(p, tree, radius)
    if (fits(p, tree, clearance, shoreline)) return

    // At a tight bank or a pair of close trunks, the shortest push can
    // cross the other boundary. Slide to the nearest free part of the rim.
    const angle = Math.atan2(p.z - tree.z, p.x - tree.x)
    for (let i = 1; i <= 32; i++) {
      for (const side of [-1, 1]) {
        const a = angle + (side * i * Math.PI) / 32
        p.x = tree.x + Math.cos(a) * radius
        p.z = tree.z + Math.sin(a) * radius
        if (fits(p, tree, clearance, shoreline)) return
      }
    }
  }
}

function fits(p: Point, trunk: Tree | Cave, clearance: number, shoreline: number) {
  if (lakeDistance(p.x, p.z) < shoreline) return false
  for (const other of obstacles(p, clearance))
    if (other !== trunk && distance(p, other) < obstacleRadius(other) + clearance) return false
  return true
}

export function move(p: Point, dx: number, dz: number, clearance = 0.29, shoreline = 0.938) {
  p.x += dx
  p.z += dz
  confine(p, shoreline)
  clearTrunks(p, clearance, shoreline)
}
export function confine(p: Point, shoreline = 0.938) {
  if (shoreline <= 0) return
  const lake = localLake(p.x, p.z)
  if (!lake) return
  const d = lakeRadius(lake, p.x, p.z)
  if (d === 0) p.z += lake.rz * 1.16
  else if (d < shoreline) {
    p.x = lake.x + ((p.x - lake.x) * shoreline) / d
    p.z = lake.z + ((p.z - lake.z) * shoreline) / d
  }
}
export function pushOut(p: Point, center: Point, radius: number) {
  const d = distance(p, center)
  if (d === 0) p.x += radius
  else if (d < radius) {
    p.x = center.x + ((p.x - center.x) * radius) / d
    p.z = center.z + ((p.z - center.z) * radius) / d
  }
}
