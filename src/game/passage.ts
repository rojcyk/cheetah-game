import { clamp, distance, mix, randomSeed, smooth, type Point } from './math.ts'
import type { Actor } from './player.ts'
import type { Dungeon } from './dungeon.ts'
import { hasSpace } from './navigation.ts'

// The mouth is at z=0. All the galleries share a gently sloping floor,
// so even two routes meeting at an angle join at exactly the same height.
export const gateHalfWidth = 3.25
export const tunnelEnd = 8
export const floorY = (z: number) => z * 0.095
export const slope = (actor: Actor) => ({
  y: floorY(actor.z),
  pitch: -Math.atan(0.095 * Math.cos(actor.yaw)),
})

type Section = Point & { radius: number }
const landmarks = ['roots', 'quartz', 'bones', 'spring', 'mushrooms'] as const
type Landmark = (typeof landmarks)[number]
export const bracketLength = 2
export const torchHeight = 2.24

// Sweep a circle of varying radius along each leg. The slope moves the
// point of tangency toward the wider end of a taper, including on bends.
function sweep(points: Section[]) {
  return points.slice(1).map((b, i) => {
    const a = points[i]!,
      length = distance(a, b)
    const slope = (b.radius - a.radius) / length
    if (Math.abs(slope) >= 1) throw new Error('Tunnel sections must have a common tangent')
    const normal = Math.sqrt(1 - slope * slope)
    const ux = (b.x - a.x) / length,
      uz = (b.z - a.z) / length
    const pad = Math.max(a.radius, b.radius) + 4
    return {
      a,
      b,
      length,
      ux,
      uz,
      slope,
      skew: slope / normal,
      left: Math.min(a.x, b.x) - pad,
      right: Math.max(a.x, b.x) + pad,
      top: Math.min(a.z, b.z) - pad,
      bottom: Math.max(a.z, b.z) + pad,
    }
  })
}

type JunctionPlan = {
  kind: Landmark
  origin: Section
  branch: Section[]
  outcrop: Section
  facing: number
}

// Three straight runs, two easy-to-read turns. Only the widths change
// between corners, so every path off the main route is a short dead end.
function layout(rand: () => number) {
  const range = (low: number, high: number) => mix(low, high, rand())
  const section = (x: number, z: number, radius: number): Section => ({ x, z, radius })
  const side = rand() < 0.5 ? -1 : 1
  const heading = side * range(0.61, 0.98)
  const dx = Math.sin(heading),
    dz = -Math.cos(heading)
  const first = section(0, -range(19, 28), range(8.4, 10.1))
  const span = range(36, 46)
  const along = (d: number, radius: number) => section(dx * d, first.z + dz * d, radius)
  const second = along(span, range(8.5, 10.4))
  const gate = section(second.x, second.z - range(26, 36), 6)
  const throat = () => range(3.1, 4)
  const hall = along(span * range(0.46, 0.54), range(5.5, 10.3))
  const descent = [
    section(0, tunnelEnd, 5.1),
    section(0, first.z * 0.46, throat()),
    first,
    along(9, throat()),
    hall,
    along(span - 9, throat()),
    second,
    section(gate.x, second.z - range(9, 13), throat()),
    section(gate.x, gate.z + 9, 6),
    gate,
  ]
  const kinds = [...landmarks]
  const junctions: JunctionPlan[] = [first, second].map((origin, i) => {
    const kind = kinds.splice(Math.floor(rand() * kinds.length), 1)[0]!
    const fork = i === 0 ? -side * range(1.05, 1.35) : side * range(1.57, 1.86)
    const middle = (fork + (i === 0 ? heading : 0)) / 2
    const off = (angle: number, d: number, r: number) =>
      section(origin.x + Math.sin(angle) * d, origin.z - Math.cos(angle) * d, r)
    const outcrop = off(middle, origin.radius - 0.18, kind === 'bones' ? 3.25 : 2.6)
    const branch = [origin, off(fork, 9.5, range(3, 4)), off(fork, range(13, 17.5), range(4.1, 5.9))]
    return { origin, kind, branch, outcrop, facing: -middle }
  })
  // Hollow out either flank of the middle chamber. A few have a fluted
  // column at the edge, never in the lane used by the escaping animal.
  const pillars: Section[] = [],
    hollows: Section[][] = []
  const flank = rand() < 0.5 ? -1 : 1
  const wings = rand() < 0.3 ? 2 : 1
  for (let i = 0; i < wings; i++) {
    const sign = i ? -flank : flank
    const wall = (d: number, r: number) => section(hall.x - dz * d * sign, hall.z + dx * d * sign, r)
    hollows.push([hall, wall(range(6.8, 10), range(4.2, 7.4))])
    if (rand() < 0.65) pillars.push(wall(range(5.7, 7), range(1.1, 1.75)))
  }
  return { descent, junctions, pillars, hollows, chambers: [hall], gate }
}

export function cavePlan(seed: number) {
  const rand = randomSeed(seed)
  const { descent, junctions, pillars, hollows, chambers, gate } = layout(rand)
  const gateZ = gate.z,
    backZ = gateZ - 9
  const obstacles = [...pillars, ...junctions.map((j) => j.outcrop)]
  const pen = [gate, { ...gate, z: gateZ - 3 }]
  const routes = [descent, ...junctions.map((j) => j.branch)].flatMap(sweep)
  const segments = [...routes, ...hollows.flatMap(sweep), ...sweep(pen)]

  function clearanceAt(x: number, z: number, axis?: Point) {
    let best = -Infinity
    for (const seg of segments) {
      if (x < seg.left || x > seg.right || z < seg.top || z > seg.bottom) continue
      const { a, ux, uz, skew, slope, length } = seg
      const dx = x - a.x,
        dz = z - a.z
      const t = clamp(dx * ux + dz * uz + skew * Math.abs(dx * uz - dz * ux), 0, length)
      const cx = a.x + t * ux,
        cz = a.z + t * uz
      const d = a.radius + slope * t - Math.sqrt((x - cx) ** 2 + (z - cz) ** 2)
      if (d <= best) continue
      best = d
      if (axis) {
        axis.x = cx
        axis.z = cz
      }
    }
    return best
  }

  function junctionDistance(p: Point) {
    let nearest = Infinity
    for (const { origin } of junctions) nearest = Math.min(nearest, distance(origin, p))
    return nearest
  }
  function inside(x: number, z: number, margin: number) {
    if (z < backZ + margin || z > tunnelEnd - margin || clearanceAt(x, z) < margin) return false
    for (const o of obstacles) if ((x - o.x) ** 2 + (z - o.z) ** 2 < (o.radius + margin) ** 2) return false
    return true
  }
  // The rescue always takes the downhill route in reverse.
  function uphill(z: number) {
    for (let i = 1; i < descent.length; i++) {
      const a = descent[i - 1]!,
        b = descent[i]!
      if (z >= b.z) {
        const t = clamp((z - a.z) / (b.z - a.z), 0, 1)
        return { x: mix(a.x, b.x, t), radius: mix(a.radius, b.radius, t) }
      }
    }
    return descent.at(-1)!
  }
  const phase = rand() * Math.PI * 2
  // Narrow rifts, rounded chambers and broad low shelves share a clear
  // riding lane. Vary both the cross section and the spacing of high vaults.
  const profile = (seed >>> 0) % 3
  const peak = mix(3.8, 8.6, rand())
  const frequency = mix(0.13, 0.28, rand())
  function vaultHeight(x: number, z: number, depth: number) {
    const vault = 0.5 + 0.5 * Math.sin(z * frequency + phase + 0.12 * x)
    const hall = smooth(3.2, 9, depth)
    const arch =
      profile === 0
        ? smooth(0, 6, depth) * 2.1
        : profile === 1
          ? 0.54 * Math.max(0, depth)
          : 0.83 * Math.sqrt(Math.max(0, depth))
    return 3.9 + arch + vault * 2.15 + hall * (1.6 + peak * vault)
  }
  const torchSites = [-1, 1].map((side) => ({ x: gate.x + side * gateHalfWidth, z: gateZ, dx: 0, dz: 0 }))
  for (const { a, ux, uz, length } of routes) {
    const count = Math.ceil(length / 8.5)
    for (let i = 0; i < count; i++) {
      const t = (length * (i + 0.5)) / count
      const x = a.x + ux * t,
        z = a.z + uz * t
      if (z > 0 || z < gateZ + 5) continue
      const side = torchSites.length % 2 ? 1 : -1
      for (const sign of [side, -side]) {
        const dx = uz * sign,
          dz = -ux * sign
        // Find the actual rock face, including across a side hollow.
        let reach = 1
        for (let j = 0; j < 12 && reach < 18; j++) {
          const space = clearanceAt(x + dx * reach, z + dz * reach)
          if (space <= 1) break
          reach += space - 0.9
        }
        const site = { x: x + dx * reach, z: z + dz * reach, dx, dz }
        if (
          reach > 17 ||
          site.z > 0 ||
          site.z < gateZ + 4 ||
          clearanceAt(site.x, site.z) > 1.1 ||
          clearanceAt(site.x + dx * bracketLength, site.z + dz * bracketLength) > -0.35 ||
          obstacles.some((o) => distance(o, site) < o.radius + 1.6) ||
          torchSites.some((p) => distance(p, site) < 4.6)
        )
          continue
        torchSites.push(site)
        break
      }
    }
  }
  return {
    seed,
    profile,
    gate,
    backZ,
    descent,
    junctions,
    chambers,
    pillars,
    obstacles,
    segments,
    clearanceAt,
    junctionDistance,
    inside,
    uphill,
    vaultHeight,
    torchSites,
  }
}

export type CavePlan = ReturnType<typeof cavePlan>
export type Junction = CavePlan['junctions'][number]

export function confineToPassage(p: Point, actor: Actor, room: Dungeon) {
  const {
    gate: { x: gateX, z: gateZ },
    backZ,
  } = room.plan
  const radius = actor.clearance
  const open = room.freed && (!room.animals[0] || room.animals[0].z > gateZ + 3)
  p.z = clamp(p.z, open ? backZ + 1.3 + radius : gateZ + radius + 1.35, 0.65)
  // The door leaves fold against the sides of the short pen.
  if (
    open &&
    p.z < gateZ + radius &&
    p.z > gateZ - gateHalfWidth - radius &&
    Math.abs(p.x - gateX) > gateHalfWidth - 0.1 - radius
  ) {
    if (actor.z >= gateZ + radius) p.z = gateZ + radius
    else if (actor.z <= gateZ - gateHalfWidth - radius) p.z = gateZ - gateHalfWidth - radius
    else p.x = clamp(p.x, gateX + radius + 0.1 - gateHalfWidth, gateX + gateHalfWidth - 0.1 - radius)
  }
  for (const stone of room.plan.obstacles) {
    if (Math.abs(stone.z - p.z) > radius + stone.radius) continue
    const d = distance(stone, p)
    if (d > 0 && d < radius + stone.radius) {
      const scale = (radius + stone.radius) / d
      p.x = mix(stone.x, p.x, scale)
      p.z = mix(stone.z, p.z, scale)
    }
  }
  const axis = { x: 0, z: 0 }
  const gap = room.plan.clearanceAt(p.x, p.z, axis)
  if (!Number.isFinite(gap)) {
    p.x = actor.x
    p.z = actor.z
    return
  }
  if (gap < radius) {
    const t = (radius - gap) / distance(axis, p)
    p.x = mix(p.x, axis.x, t)
    p.z = mix(p.z, axis.z, t)
    // At a wall/outcrop seam, sliding along the wall can push us back inside the rock.
    if (room.plan.obstacles.some((o) => distance(p, o) < o.radius + radius - 1e-6)) {
      p.x = actor.x
      p.z = actor.z
    }
  }
}

export function passageStep(a: Actor, heading: number, step: number, room: Dungeon) {
  const p = { x: a.x - Math.sin(heading) * step, z: a.z - Math.cos(heading) * step }
  confineToPassage(p, a, room)
  if (!hasSpace(a, p, room.animals)) return 0
  const travelled = distance(p, a)
  a.x = p.x
  a.z = p.z
  return travelled
}
