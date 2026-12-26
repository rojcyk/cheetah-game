import { clamp, distance, mix, smooth, TAU, turn, type Point } from './math.ts'
import { hasSpace, offRocks, pathClearance, regroupClearance } from './navigation.ts'
import { clearTrunks, lakeDistance } from './terrain.ts'
import type { Animal, Species } from './wildlife.ts'
import type { Actor } from './player.ts'
import { gallop, pursuing, pursuitSpeed } from './pursuit.ts'

export function centreOf(group: readonly Animal[]): Point {
  let x = 0,
    z = 0
  for (const a of group) {
    x += a.x
    z += a.z
  }
  return { x: x / group.length, z: z / group.length }
}

export function walkTo(a: Animal, p: Point) {
  a.action = 'walk'
  a.target = p
  a.timer = clamp(distance(a, p) * 1.25 + 2, 4, 22)
  a.follow = undefined
}

// Reserve individual destinations so two herd members never aim for the
// same space, including while one is still waiting to start walking.
function freeSpot(a: Animal, p: Point, group: readonly Animal[]) {
  clearTrunks(p, pathClearance(a))
  if (lakeDistance(p.x, p.z) < 1.02 || !offRocks(a, p) || !hasSpace(a, p, group, 0.3)) return false
  for (const b of group) {
    if (b === a) continue
    const target = b.follow ?? (b.action === 'walk' || b.action === 'regroup' ? b.target : undefined)
    if (target && distance(p, target) < a.clearance + b.clearance + 0.5) return false
  }
  return true
}

// Try a neighbouring spot on the same flank before crossing the herd.
function nearbySpot(
  a: Animal,
  group: readonly Animal[],
  centre: Point,
  radius: number,
  bearing: number,
  threats?: readonly Threat[],
) {
  const steps = threats ? 12 : 10
  for (let i = 0; i < steps; i++) {
    const angle = bearing + ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * TAU) / steps
    const p = { x: centre.x + Math.sin(angle) * radius, z: centre.z + Math.cos(angle) * radius }
    if (!freeSpot(a, p, group)) continue
    if (
      threats &&
      (distance(p, centre) > radius + 1 || threats.some((t) => distance(p, t) < regroupClearance(t)))
    )
      continue
    return p
  }
}

// Any member can initiate a trip. The others finish a mouthful before
// setting out. Preserve some of their relative positions and allow the group
// to fan out in the new patch instead of converging on one point.
export function leadHerd(leader: Animal, goal: Point, group: readonly Animal[], rand: () => number) {
  walkTo(leader, goal)
  if (group.length < 2 || leader.predator || distance(leader, goal) < 3) return
  for (const a of group) {
    if (a === leader || a.action === 'flee' || a.action === 'walk' || a.follow || a.bough) continue
    const gap = a.clearance + leader.clearance
    const spread = clamp(distance(a, leader) * 0.74, gap + 0.9, gap + 4)
    const angle = Math.atan2(a.x - leader.x, a.z - leader.z) + (rand() - 0.5) * 0.7
    a.follow = nearbySpot(a, group, goal, spread, angle)
    if (a.follow) a.timer = 0.4 + rand() * 2.2
  }
}

export function wary(species: Species) {
  return species === 'gazelle' || species === 'ostrich' || species === 'zebra' || species === 'giraffe'
}

type Threat = Actor & Partial<Pick<Animal, 'predator' | 'action' | 'target'>>

// If the herd's escape route leads towards another predator, break off
// sideways. When flanked, prefer the way the animal is already facing.
function skirtThreat(a: Animal, threat: Actor, reach: number) {
  const x = threat.x - a.x,
    z = threat.z - a.z
  if (Math.abs(x) >= reach || Math.abs(z) >= reach) return
  const d = Math.hypot(x, z)
  if (d >= reach || d < 0.001) return
  const dx = a.target.x - a.x,
    dz = a.target.z - a.z
  if (dx * x + dz * z <= 0) return
  const side = dx * z - dz * x
  const bias = Math.abs(side) < d ? Math.cos(a.yaw) * x - Math.sin(a.yaw) * z : side
  const step = ((bias < 0 ? -1 : 1) * Math.hypot(dx, dz)) / d
  a.target.x = a.x + z * step
  a.target.z = a.z - x * step
}

// Blend a shared escape direction with each member's own bearing away
// from danger so they stay together in flight.
export function fleeTogether(
  group: readonly Animal[],
  centre: Point,
  threats: readonly Threat[],
  cheetah: Actor,
) {
  if (group[0]!.predator) return
  const herd = group[0]!.herd
  const { species } = herd
  const skittish = wary(species)
  const small = species === 'gazelle' || species === 'ostrich'
  function alarmRange(threat: Threat) {
    // Large grazers tolerate the girl on foot. Give a hunting predator
    // more space than a resting one, and react earlier to a fast mount.
    if (!threat.predator && threat !== cheetah && !skittish) return 0
    return threat.predator
      ? (skittish ? 11 : 8) + (threat.action === 'chase' ? 9 : threat.action === 'stalk' ? 3 : 0)
      : (small ? 6.8 : skittish ? 5 : 4.4) + threat.speed * 0.35
  }
  let danger: Actor | undefined
  let closest = Infinity
  for (const threat of threats) {
    const reach = alarmRange(threat)
    for (const a of group) {
      if (Math.abs(threat.x - a.x) > reach || Math.abs(threat.z - a.z) > reach) continue
      const d = distance(a, threat)
      if (d >= reach) continue
      if (group.length > 1 && threat.action === 'chase' && !herd.regroup) {
        herd.regroup = { wait: 1.25, remaining: 30, chased: group.find((b) => b === threat.target) }
      }
      if (d < closest) {
        danger = threat
        closest = d
      }
    }
  }
  if (!danger) return
  if (herd.regroup) herd.regroup.wait = 1.25
  const away = Math.atan2(centre.x - danger.x, centre.z - danger.z)
  for (const a of group) {
    const gap = distance(a, danger) - closest
    if (gap > 18) continue
    if (a.action !== 'flee') {
      a.reaction = Math.min(0.55, gap * 0.06)
      // Other actions can target a live actor. Own one point for the
      // duration of the escape and steer it as the danger moves.
      a.target = { x: a.x, z: a.z }
    }
    const personal = Math.atan2(a.x - danger.x, a.z - danger.z)
    // Split around a predator in the middle of the herd. Animals on
    // opposite sides can rejoin once the way is clear.
    const sameSide = Math.cos(away - personal) > 0.25
    const angle = sameSide ? turn(away, personal, 1, 0.3) : personal
    const cohesion = sameSide ? 0.56 * smooth(3, 10, distance(a, centre)) : 0
    const run = skittish ? 13 : 8
    a.target.x = mix(a.x, centre.x, cohesion) + Math.sin(angle) * run
    a.target.z = mix(a.z, centre.z, cohesion) + Math.cos(angle) * run
    for (const other of threats) {
      if (other !== danger) skirtThreat(a, other, alarmRange(other))
    }
    a.action = 'flee'
    a.follow = undefined
    a.bough = undefined
    a.timer = 2.2
  }
}

// Choose a member of the tightest cluster. The arithmetic centre could be
// across a lake, on a kopje or right beside the predator that split the herd.
function coreMember(group: readonly Animal[], chased?: Animal) {
  let best = group[0]!
  let smallest = Infinity
  for (const a of group) {
    // In a pair, let the chased animal return to its partner.
    let score = a === chased ? 1 : 0
    for (const b of group) score += Math.min(distance(a, b), 12)
    if (score < smallest) {
      smallest = score
      best = a
    }
  }
  return best
}

export function regroup(group: readonly Animal[], threats: readonly Threat[], dt: number) {
  const herd = group[0]!.herd
  const state = herd.regroup
  if (!state || group.some((a) => a.action === 'flee')) return
  if (state.chased && threats.some((t) => t.action === 'chase' && t.target === state.chased)) return
  state.wait -= dt
  state.remaining -= dt
  if (state.wait > 0) return
  const core = coreMember(group, state.chased)
  let together = true
  for (const a of group) {
    const radius = core.clearance + a.clearance + 1.65
    if (state.remaining <= 0 || distance(a, core) < radius + 1.6) {
      if (a.action === 'walk' || a.action === 'regroup') {
        a.action = 'alert'
        a.bough = undefined
      }
      a.follow = undefined
      continue
    }
    together = false
    if (a.action === 'regroup' && a.timer > 0) continue
    const bearing = Math.atan2(a.x - core.x, a.z - core.z)
    a.follow = undefined
    a.bough = undefined
    const p = nearbySpot(a, group, core, radius, bearing, threats)
    if (p) {
      a.action = 'regroup'
      a.target = p
      a.timer = 3
    } else a.action = 'alert'
  }
  // Retry blocked approaches without searching every simulation step.
  // Release the group if terrain has kept the straggler away too long.
  if (!together) {
    state.wait = 0.7
    return
  }
  herd.regroup = undefined
  for (const a of group) {
    if (a.action === 'alert') a.action = herd.species === 'giraffe' ? 'browse' : 'graze'
    a.timer = Math.max(a.timer, 4 + Math.sin(a.phase))
  }
}

// Radians per metre. The hunters take longer bounds as they accelerate.
export function strideRate(a: Animal) {
  const species = a.herd.species
  if (species === 'giraffe') return 1.7
  if (species === 'elephant') return 2.1
  if (a.predator) return mix(3.47, species === 'lion' ? 1.63 : 1.89, gallop(a))
  return 3.47
}

export function herdSpeed(a: Animal, centre: Point) {
  if (pursuing(a)) return pursuitSpeed(a)
  if (a.action === 'return') return mix(1, 3.8, smooth(1, 9, distance(a, a.target)))
  if (a.action === 'regroup') return mix(1.1, 4.2, smooth(1, 11, distance(a, a.target)))
  if (a.action === 'flee') {
    if (a.reaction > 0) return 0
    const fast = a.herd.species === 'gazelle' || a.herd.species === 'ostrich'
    const speed = fast ? 9 : wary(a.herd.species) || a.predator ? 6 : 3.4
    return speed * (1 + (a.scale - 1) * 0.35 + Math.sin(a.phase) * 0.024)
  }
  if (a.action !== 'walk') return 0
  const d = distance(a, centre)
  const catchUp =
    smooth(4, 10, d) *
    Math.max(0, ((a.x - centre.x) * Math.sin(a.yaw) + (a.z - centre.z) * Math.cos(a.yaw)) / Math.max(1, d))
  const gait = 1.03 + 0.085 * Math.sin(a.phase) + 0.05 * Math.cos(a.phase * 0.48)
  return gait * mix(1, 1.55, catchUp)
}
