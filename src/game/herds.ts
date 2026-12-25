import { clamp, distance, mix, smooth, TAU, turn, type Point } from './math.ts'
import { hasSpace, pathClearance } from './navigation.ts'
import { clearTrunks, lakeDistance } from './terrain.ts'
import type { Animal, Species } from './wildlife.ts'
import type { Actor } from './player.ts'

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

// Any member can initiate a trip. The others finish a mouthful before
// setting out. Preserve some of their relative positions and allow the group
// to fan out in the new patch instead of converging on one point.
export function leadHerd(leader: Animal, goal: Point, group: readonly Animal[], rand: () => number) {
  walkTo(leader, goal)
  if (group.length < 2 || leader.predator || distance(leader, goal) < 3) return
  for (const a of group) {
    if (a === leader || a.action === 'flee' || a.action === 'walk' || a.follow) continue
    const gap = a.clearance + leader.clearance
    const spread = clamp(distance(a, leader) * 0.74, gap + 0.9, gap + 4)
    const angle = Math.atan2(a.x - leader.x, a.z - leader.z) + (rand() - 0.5) * 0.7
    for (let i = 0; i < 10; i++) {
      // Try a neighbouring spot on the same flank before crossing the herd.
      const direction = angle + ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * TAU) / 10
      const p = { x: goal.x + Math.sin(direction) * spread, z: goal.z + Math.cos(direction) * spread }
      clearTrunks(p, pathClearance(a))
      if (lakeDistance(p.x, p.z) < 1.02) continue
      const reserved = group.some((b) => {
        const target = b.follow ?? (b.action === 'walk' ? b.target : undefined)
        return target && distance(p, target) < a.clearance + b.clearance + 0.5
      })
      if (reserved || !hasSpace(a, p, group, 0.3)) continue
      a.follow = p
      a.timer = 0.4 + rand() * 2.2
      break
    }
  }
}

export function wary(species: Species) {
  return species === 'gazelle' || species === 'ostrich' || species === 'zebra' || species === 'giraffe'
}

// A nearby threat startles the group. Blend a shared escape direction with
// each member's own bearing away from danger so they stay together in flight.
export function fleeTogether(group: readonly Animal[], centre: Point, threats: readonly Actor[]) {
  const species = group[0]!.herd.species
  const small = species === 'gazelle' || species === 'ostrich'
  let danger: Actor | undefined
  let closest = Infinity
  for (const threat of threats) {
    const reach = 'predator' in threat && threat.predator ? 11 : (small ? 6.8 : 5) + threat.speed * 0.35
    for (const a of group) {
      const d = distance(a, threat)
      if (d < reach && d < closest) {
        danger = threat
        closest = d
      }
    }
  }
  if (!danger) return
  const away = Math.atan2(centre.x - danger.x, centre.z - danger.z)
  for (const a of group) {
    const gap = distance(a, danger) - closest
    if (gap > 18) continue
    if (a.action !== 'flee') a.reaction = Math.min(0.55, gap * 0.06)
    const personal = Math.atan2(a.x - danger.x, a.z - danger.z)
    const angle = turn(away, personal, 1, 0.3)
    const cohesion = 0.56 * smooth(3, 10, distance(a, centre))
    a.target = {
      x: mix(a.x, centre.x, cohesion) + Math.sin(angle) * 13,
      z: mix(a.z, centre.z, cohesion) + Math.cos(angle) * 13,
    }
    a.action = 'flee'
    a.follow = undefined
    a.timer = 2.2
  }
}

export function herdSpeed(a: Animal, centre: Point) {
  if (a.action === 'stalk') return 2.15
  if (a.action === 'flee') {
    if (a.reaction > 0) return 0
    const fast = a.herd.species === 'gazelle' || a.herd.species === 'ostrich'
    return (fast ? 9 : 6) * (1 + (a.scale - 1) * 0.35 + Math.sin(a.phase) * 0.024)
  }
  if (a.action !== 'walk') return 0
  const d = distance(a, centre)
  const catchUp =
    smooth(4, 10, d) *
    Math.max(0, ((a.x - centre.x) * Math.sin(a.yaw) + (a.z - centre.z) * Math.cos(a.yaw)) / Math.max(1, d))
  const gait = 1.03 + 0.085 * Math.sin(a.phase) + 0.05 * Math.cos(a.phase * 0.48)
  return gait * mix(1, 1.55, catchUp)
}
