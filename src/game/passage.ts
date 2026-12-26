import { clamp, distance, mix, randomSeed, smooth, type Point } from './math.ts'
import type { Actor } from './player.ts'
import type { Dungeon } from './dungeon.ts'
import { hasSpace } from './navigation.ts'

// The mouth is at z=0. All the galleries share a gently sloping floor,
// so even two routes meeting at an angle join at exactly the same height.
export const gateZ = -170
export const gateHalfWidth = 3.25
export const tunnelEnd = 8
export const backZ = gateZ - 9
export const floorY = (z: number) => z * 0.095
export const slope = (actor: Actor) => ({
  y: floorY(actor.z),
  pitch: -Math.atan(0.095 * Math.cos(actor.yaw)),
})

type Section = Point & { radius: number }
type Landmark = 'roots' | 'quartz' | 'bones'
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
}

// Work downhill, one fork and chamber at a time. Reserving a straight
// approach to every fork keeps the landmark visible from both passages.
function layout(rand: () => number) {
  const range = (low: number, high: number) => mix(low, high, rand())
  const section = (x: number, z: number, radius: number): Section => ({ x, z, radius })
  const descent = [section(0, tunnelEnd, 5.1), section(0, -9, range(3.35, 3.8))]
  const junctions: JunctionPlan[] = []
  const hollows: Section[][] = []
  const pillars: Section[] = []
  const chambers: Section[] = []
  const kinds: Landmark[] = ['roots', 'quartz', 'bones']
  const forks = [-range(21, 26), -range(69, 74), -range(117, 122), gateZ]
  const bareChamber = Math.floor(rand() * 3)
  let x = 0
  for (let i = 0; i < forks.length - 1; i++) {
    const z = forks[i]!,
      nextZ = forks[i + 1]!
    const last = nextZ === gateZ
    // A bend near the edge turns back towards the gate. The main passage
    // and its blind spur always leave the room on opposite sides.
    const side = Math.abs(x) > (last ? 1 : 7) ? -Math.sign(x) : rand() < 0.5 ? -1 : 1
    const origin = section(x, z, range(8.7, 9.7))
    const kind = kinds.splice(Math.floor(rand() * kinds.length), 1)[0]!
    const bend = section(x - side * range(10.6, 11.35), z - range(8.3, 9), range(3.1, 3.65))
    const end = section(bend.x - side * range(5.35, 6.1), bend.z + range(-2, 1.65), range(4.95, 5.85))
    const outcrop = section(x - side * 0.75, z - origin.radius + 0.32, kind === 'bones' ? 3.25 : 2.55)
    junctions.push({ kind, origin, branch: [origin, bend, end], outcrop })
    const neck = section(x + side * range(10.5, 12.5), z - 12, range(3.35, 3.85))
    const nextX = last ? 0 : x + side * range(1, 17)
    const hall = section(x + side * range(13, 19), mix(z, nextZ, range(0.47, 0.55)), range(8.4, 10.5))
    const approach = section(nextX, nextZ + 10, last ? 6 : range(3.4, 4.1))
    descent.push(origin, neck, hall, approach)
    chambers.push(hall)
    // Extend the outer wall, leaving the middle free for the fleeing animal.
    const pocket = section(hall.x + side * range(7.5, 10), hall.z + range(-3, 3), range(5.5, 7.2))
    hollows.push([hall, pocket])
    if (i !== bareChamber) pillars.push(section(hall.x + side * 7.1, hall.z, range(1.45, 2)))
    x = nextX
  }
  descent.push(section(0, gateZ, 6))
  const length = descent.slice(1).reduce((sum, p, i) => sum + distance(descent[i]!, p), -tunnelEnd)
  return { descent, junctions, pillars, hollows, chambers, length }
}

export function cavePlan(seed: number) {
  const rand = randomSeed(seed)
  // Limit detours to keep the walk 25–33% shorter than the old 282 m.
  let route = layout(rand)
  for (let i = 0; i < 16 && (route.length < 188 || route.length > 211); i++) route = layout(rand)
  const { descent, junctions, pillars, hollows, chambers } = route
  const obstacles = [...pillars, ...junctions.map((j) => j.outcrop)]
  const pen = [descent.at(-1)!, { x: 0, z: gateZ - 3, radius: 6 }]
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
  function vaultHeight(x: number, z: number, depth: number) {
    const vault = 0.5 + 0.5 * Math.sin(z * 0.127 + phase + 0.12 * x)
    const hall = smooth(3.2, 9, depth)
    return 3.75 + 1.12 * Math.sqrt(Math.max(0, depth)) + vault * 1.6 + hall * (2.5 + vault * 2.7)
  }
  const torchSites = [-1, 1].map((side) => ({ x: side * gateHalfWidth, z: gateZ, dx: 0, dz: 0 }))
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
  const radius = actor.clearance
  const open = room.freed && (!room.animals[0] || room.animals[0].z > gateZ + 3)
  p.z = clamp(p.z, open ? backZ + 1.3 + radius : gateZ + radius + 1.35, 0.65)
  // The door leaves fold against the sides of the short pen.
  if (
    open &&
    p.z < gateZ + radius &&
    p.z > gateZ - gateHalfWidth - radius &&
    Math.abs(p.x) > gateHalfWidth - 0.1 - radius
  ) {
    if (actor.z >= gateZ + radius) p.z = gateZ + radius
    else if (actor.z <= gateZ - gateHalfWidth - radius) p.z = gateZ - gateHalfWidth - radius
    else p.x = clamp(p.x, radius + 0.1 - gateHalfWidth, gateHalfWidth - 0.1 - radius)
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
