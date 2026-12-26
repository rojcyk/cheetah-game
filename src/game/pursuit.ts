import { distance, smooth, TAU, type Point } from './math.ts'
import { hasSpace } from './navigation.ts'
import { ground, soil } from './terrain.ts'
import type { Kopje } from './rocks.ts'
import type { Actor } from './player.ts'
import type { Animal } from './wildlife.ts'

const safeGap = 6

export function pursuing(a: Animal) {
  return a.action === 'stalk' || a.action === 'chase'
}

function canChase(a: Animal, follower?: Animal) {
  if (a.guardian || a === follower || a.action === 'sick' || a.action === 'recover') return false
  const species = a.herd.species
  return species === 'gazelle' || species === 'zebra' || species === 'ostrich'
}

// One hunter per pride or clan. Finish the approach before accelerating,
// then give the whole group a break so the herd has time to settle.
export function tryPursuit(
  hunter: Animal,
  group: readonly Animal[],
  animals: readonly Animal[],
  follower: Animal | undefined,
  night: boolean,
  rand: () => number,
) {
  if (group.some((a) => a !== hunter && pursuing(a))) return false
  const stalking = hunter.action === 'stalk'
  let prey: Animal | undefined
  let nearest = 39
  for (const other of animals) {
    if (!canChase(other, follower)) continue
    if (stalking && other !== hunter.target) continue
    const gap = distance(hunter, other)
    if (gap < nearest) {
      prey = other
      nearest = gap
    }
  }
  if (!prey || nearest < 10) return false
  hunter.target = prey
  if (stalking && nearest <= 30) {
    hunter.action = 'chase'
    hunter.timer = 3 + rand() * 1.2
    hunter.herd.huntCooldown = (night ? 31 : 52) + rand() * 24
    // Recall any group mates still out on patrol.
    for (const other of group)
      if (other !== hunter && other.action === 'walk') other.timer = Math.min(other.timer, 1.5)
  } else {
    hunter.action = 'stalk'
    hunter.timer = nearest > 30 ? 4 : 1.3 + rand() * 0.8
  }
  return true
}

// Find a bearing along the ledge where the shoulders and hips are supported.
// Prefer looking out over the plain when two directions are equally flat.
export function restingView(a: Animal): Point {
  const y = ground(a.x, a.z)
  const outward = Math.atan2(a.herd.x - a.x, a.herd.z - a.z)
  let best = outward,
    score = Infinity
  for (let i = -4; i < 4; i++) {
    const yaw = outward + (i * TAU) / 16
    const dx = Math.sin(yaw) * a.clearance * 0.6
    const dz = Math.cos(yaw) * a.clearance * 0.6
    const front = ground(a.x - dx, a.z - dz)
    const rear = ground(a.x + dx, a.z + dz)
    const slope = Math.abs(front - y) + Math.abs(rear - y) + Math.abs(i) * 0.012
    if (slope < score) {
      best = yaw
      score = slope
    }
  }
  return { x: a.x - 4 * Math.sin(best), z: a.z - 4 * Math.cos(best) }
}

export function settleOnRocks(a: Animal) {
  // Brake at the lip of a narrow shelf before folding the legs.
  a.speed = Math.min(a.speed, 0.42)
  a.action = 'rest'
  a.target = restingView(a)
  a.timer = Math.max(15, a.herd.huntCooldown ?? 0)
}

// The same kopje that spawned the group has several broad stone caps.
// Prefer one on the approach side. Reserve it while the animal climbs.
export function returnToRocks(
  a: Animal,
  hill: Kopje,
  group: readonly Animal[],
  neighbours: readonly Actor[],
) {
  if (distance(a, hill) < hill.r * 0.65 && ground(a.x, a.z) > soil(a.x, a.z) + 0.5) {
    settleOnRocks(a)
    return
  }
  let best: Point | undefined
  let nearest = Infinity
  function consider(p: Point) {
    const gap = distance(a, p)
    if (gap >= nearest || distance(p, hill) > hill.r * 0.67) return
    if (!hasSpace(a, p, neighbours, 0.4) || ground(p.x, p.z) < soil(p.x, p.z) + 0.6) return
    for (const b of group)
      if (b !== a && b.action === 'return' && distance(p, b.target) < a.clearance + b.clearance + 0.5) return
    best = p
    nearest = gap
  }
  for (const stone of hill.rocks) consider(stone)
  if (!best) {
    // A group mate or the rider can be standing on a slab's centre.
    for (let i = 0; i < 16; i++) {
      const angle = (i * TAU) / 16
      consider({ x: hill.x + Math.cos(angle) * hill.r * 0.57, z: hill.z + Math.sin(angle) * hill.r * 0.57 })
    }
  }
  if (!best) {
    a.action = 'alert'
    a.timer = 1.5
    return
  }
  a.action = 'return'
  a.target = best
  a.timer = 4 + nearest / 3
}

// End the run well before contact, including when a bank, tree or another
// animal blocks the way. Drop the live target and watch the herd escape.
export function updatePursuit(a: Animal, focus: Point) {
  const gap = distance(a, a.target)
  if (gap > 8 && gap < 42 && distance(a.target, focus) < 110 && (a.action !== 'chase' || a.timer > 0)) return
  a.action = 'alert'
  // Limit residual momentum even if the prey stops abruptly. Wildlife
  // decelerates at a damping rate of 4/s after the chase ends.
  a.speed = Math.min(a.speed, Math.max(0, gap - safeGap) * 3)
  a.timer = 4
  a.target = a.herd
  a.herd.huntCooldown = Math.max(a.herd.huntCooldown ?? 0, 15)
}

export function pursuitSpeed(a: Animal) {
  const pace = a.action === 'stalk' ? 2.15 : a.herd.species === 'lion' ? 10.4 : 9.5
  // Ease off while there is still room to coast to a stop.
  return pace * smooth(safeGap, 14, distance(a, a.target)) * (1 - a.lying)
}

export function gallop(a: Animal) {
  return a.predator ? smooth(2.4, 7, a.speed) : 0
}
