import { clamp, distance, smooth, type Point } from './math.ts'
import type { Actor } from './player.ts'
import {
  cell,
  ground,
  entrance,
  lakeDistance,
  move,
  obstacles,
  outcrop,
  pushOut,
  rockCover,
  obstacleRadius,
} from './terrain.ts'
import type { Animal } from './wildlife.ts'

type Walker = Actor & Partial<Pick<Animal, 'herd' | 'action' | 'predator'>>

// Give the hunter room on the way back, even if it is standing between
// two halves of a herd. The rider and cheetah also need a quiet approach.
export function regroupClearance(other: Walker) {
  if (other.predator && other.action !== 'sick') return 13
  return other.herd ? 0 : 7.5
}

function barrier(a: Walker, p: Point) {
  const species = a.herd?.species
  if (species === 'elephant' || species === 'gazelle' || species === 'giraffe')
    return outcrop(cell(p.x), cell(p.z))
}

// Steer around the whole hill, but let the animal use clear ground between
// the edge of the rubble and a nearby tree when the gap is narrow.
export function offRocks(a: Walker, p: Point) {
  const k = barrier(a, p)
  const padding = a.clearance * 0.45
  if (!k || distance(p, k) >= k.footprint + padding - 1e-6) return true
  for (const s of k.rocks) if ((s.x - p.x) ** 2 + (s.z - p.z) ** 2 < (s.bounds + padding) ** 2) return false
  return true
}

export function skirtRocks(a: Walker, p: Point) {
  const k = barrier(a, p)
  if (k) pushOut(p, k, k.footprint + a.clearance * 0.45)
}

// Leave space for the body to finish turning before a physical collision.
export const pathClearance = (actor: Actor) => actor.clearance + 0.32

// Aim beside the first obstruction. Keep the destination so an animal can
// resume its route once the path is clear.
export function course(actor: Walker, target: Point, neighbours: readonly Walker[]) {
  const length = distance(actor, target)
  if (length < 0.001) return { heading: actor.yaw, pace: 0 }
  const dx = (target.x - actor.x) / length
  const dz = (target.z - actor.z) / length
  let heading = Math.atan2(-dx, -dz)
  let pace = 1
  const margin = pathClearance(actor)
  const ahead = Math.min(length, 2.4 + actor.speed * 0.68 + margin)
  let nearest = ahead
  function avoid(x: number, z: number, radius: number, kind: 'tree' | 'rock' | 'animal' = 'tree') {
    const along = x * dx + z * dz
    if (along <= 0 || (kind !== 'rock' && along > length)) return
    const side = z * dx - x * dz
    if (Math.abs(side) >= radius) return
    const entry = along - Math.sqrt(radius * radius - side * side)
    if (entry >= nearest) return
    nearest = entry
    const angle = Math.asin(Math.min(1, radius / Math.hypot(x, z)))
    // Both animals keep right in a head-on encounter.
    heading = Math.atan2(-x, -z) + (side >= (kind === 'animal' ? 0.12 : 0) ? angle : -angle)
  }
  const k = barrier(actor, actor)
  if (k) avoid(k.x - actor.x, k.z - actor.z, k.footprint + actor.clearance * 0.45 + 0.42, 'rock')
  for (const tree of obstacles(actor, ahead + margin)) {
    avoid(tree.x - actor.x, tree.z - actor.z, margin + obstacleRadius(tree))
  }
  for (const other of neighbours) {
    if (actor === other) continue
    const x = other.x - actor.x
    const z = other.z - actor.z
    if (actor.action === 'regroup') {
      const buffer = regroupClearance(other)
      if (buffer) {
        avoid(x, z, buffer, 'animal')
        continue
      }
    }
    const radius = margin + other.clearance
    if (Math.abs(x) > ahead + radius + other.speed || Math.abs(z) > ahead + radius + other.speed) continue
    // Project the other animal to the time of closest approach. This
    // lets a crossing herd member pass in front, and leaves room behind it.
    const ox = -Math.sin(other.yaw),
      oz = -Math.cos(other.yaw)
    const vx = ox * other.speed,
      vz = oz * other.speed
    const speed = Math.max(1, actor.speed)
    const along = x * dx + z * dz
    const side = z * dx - x * dz
    const alignment = ox * dx + oz * dz
    if (along > 0 && along < length && other.speed > 0.2) {
      // Follow a travelling neighbour without constantly overtaking it.
      if (alignment > 0.88 && Math.abs(side) < radius * 0.72 && other.speed > 0.7 * speed) {
        pace = Math.min(pace, smooth(radius - 0.3, radius + 1, along))
        continue
      }
      // Yield to a crossing animal coming from the right. Choosing only
      // one to slow down prevents them both turning into the same gap.
      const crossing = vz * dx - vx * dz
      if (
        Math.abs(alignment) < 0.65 &&
        side * crossing < 0 &&
        Math.abs(side + crossing * (along / speed)) < radius + 0.5
      ) {
        if (side > 0) pace = Math.min(pace, smooth(radius + 0.25, radius + 2.2, along))
        continue
      }
    }
    const rx = dx * speed - vx
    const rz = dz * speed - vz
    const time = clamp((rx * x + rz * z) / (rx * rx + rz * rz + 0.01), 0, 1)
    avoid(x + vx * time, z + vz * time, radius, 'animal')
  }
  return { heading, pace }
}

export function hasSpace(actor: Actor, p: Point, neighbours: readonly Actor[], extra = 0) {
  for (const other of neighbours) {
    if (other === actor) continue
    const gap = actor.clearance + other.clearance + extra
    const dx = p.x - other.x
    if (Math.abs(dx) >= gap) continue
    const dz = p.z - other.z
    if (dx * dx + dz * dz < gap * gap - 1e-8) return false
  }
  return true
}

// Check the final position after terrain corrections, too. When there is no
// space to pass, wait instead of shoving another animal through the herd.
export function animalStep(
  actor: Walker,
  yaw: number,
  step: number,
  neighbours: readonly Actor[],
  shoreline: number,
) {
  const p = { x: actor.x, z: actor.z }
  move(p, -Math.sin(yaw) * step, -Math.cos(yaw) * step, actor.clearance, shoreline)
  if (!offRocks(actor, p)) return 0
  const travelled = distance(actor, p)
  // Radial corrections along a curved shore can lengthen the step. Allow
  // the animal to round the bend without feeding that extra distance into
  // its next frame's speed. Reject large jumps across blocked ground.
  if (travelled > step * 2 + 0.001 || !hasSpace(actor, p, neighbours)) return 0
  actor.x = p.x
  actor.z = p.z
  return Math.min(travelled, step)
}

// A probe for the rider and dismounts. Stone is walkable terrain.
export function freeTravel(actor: Actor, yaw: number, step: number, animals: readonly Actor[]) {
  const dx = -Math.sin(yaw),
    dz = -Math.cos(yaw)
  let travel = step
  function limit(center: Point, radius: number) {
    const x = center.x - actor.x,
      z = center.z - actor.z
    const along = dx * x + dz * z
    if (along <= 0 || along >= travel + radius) return
    const side = dx * z - dz * x
    if (Math.abs(side) < radius) {
      travel = Math.min(travel, Math.max(0, along - Math.sqrt(radius * radius - side * side)))
    }
  }
  for (const tree of obstacles(actor, step + actor.clearance))
    limit(tree, obstacleRadius(tree) + actor.clearance)
  for (const animal of animals) {
    if (Math.abs(animal.x - actor.x) <= step + actor.clearance + animal.clearance)
      limit(animal, actor.clearance + animal.clearance)
  }
  if (travel < 1e-8) return 0
  const bank = (d: number) => lakeDistance(actor.x + dx * d, actor.z + dz * d)
  const start = bank(0)
  // A long probe can cross a small inlet and end back on dry ground.
  if (start > 1.65) return travel
  const segments = Math.ceil(travel / 0.18)
  for (let i = 1; i <= segments; i++) {
    const end = (travel * i) / segments
    const depth = bank(end)
    if (depth >= 0.938 || depth >= start) continue
    let low = (travel * (i - 1)) / segments
    travel = end
    for (let i = 0; i < 10; i++) {
      const mid = (low + travel) / 2
      if (bank(mid) >= 0.938) low = mid
      else travel = mid
    }
    return low
  }
  return travel
}

// Probe an arc, favouring the smallest detour and the side the player is
// steering towards. Only the step changes, so the camera stays on course.
export function assistedStep(
  actor: Actor,
  heading: number,
  step: number,
  steering: number,
  animals: readonly Actor[],
) {
  if (step <= 0) return 0
  const ahead = Math.max(step, 0.45 + actor.speed * 0.105)
  let travel = freeTravel(actor, heading, ahead, animals)
  let angle = 0
  if (travel < ahead) {
    // Stop at a doorway on a direct approach. Turning still skirts the rock.
    const cave = entrance(actor)
    if (cave && Math.cos(heading - cave.yaw) > 0.93 && Math.abs(steering) < 0.12) {
      const moved = Math.min(step, travel)
      actor.x -= Math.sin(heading) * moved
      actor.z -= Math.cos(heading) * moved
      return moved
    }
    let best = travel / ahead
    for (let i = 1; i <= 10; i++) {
      const offset = (i * Math.PI) / 18
      if (1 - 0.26 * offset < best) break
      for (const sign of [-1, 1]) {
        const detour = sign * offset
        const room = freeTravel(actor, heading + detour, ahead, animals)
        const score = room / ahead - 0.26 * offset - 0.12 * Math.max(0, sign * steering)
        if (score <= best || room < step) continue
        angle = detour
        best = score
        travel = room
      }
    }
  }
  let moved = Math.min(travel, step * (0.65 + 0.35 * Math.cos(angle)))
  const dx = -Math.sin(heading + angle),
    dz = -Math.cos(heading + angle)
  const x = actor.x + dx * moved,
    z = actor.z + dz * moved
  if (moved && (rockCover(x, z) || rockCover(actor.x, actor.z))) {
    // Measure the step along the surface so steep ledges take a little
    // longer to scramble up without ever becoming an impassable wall.
    const rise = ground(x, z) - ground(actor.x, actor.z)
    moved *= Math.max(0.22, moved / Math.hypot(moved, rise))
  }
  actor.x += dx * moved
  actor.z += dz * moved
  return moved
}
