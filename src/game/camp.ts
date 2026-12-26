import { clamp, distance, mix, TAU, type Point } from './math.ts'
import type { Actor } from './player.ts'
import { ground, lakeDistance, obstacleRadius, obstacles, pushOut, rockCover } from './terrain.ts'

// Camp coordinates face the same direction as the girl at setup. All
// rendering, placement checks and paths use these same landmarks.
export interface CampSite extends Point {
  yaw: number
  tent: Point & { yaw: number }
  bed: Point & { yaw: number }
  readonly barriers: readonly Actor[]
}

// Give the girl room to walk around the fire without waking the animals.
export function withinCamp(p: Point, site: CampSite, resting = false) {
  return distance(p, site) < (resting ? 5.5 : 3.15)
}

// Stationary neighbours participate in steering and separation only. They
// never enter the wildlife list or influence herd or predator decisions.
function barrier({ x, z }: Point, clearance: number): Actor {
  return { x, z, clearance, yaw: 0, speed: 0, stride: 0 }
}
export function offset(p: Point, yaw: number, x: number, z: number): Point {
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  return { x: p.x + x * c + z * s, z: p.z - x * s + z * c }
}

function suitable(p: Point, radius: number, animals: readonly Actor[]) {
  for (const obstacle of obstacles(p, radius)) {
    if (distance(p, obstacle) < radius + obstacleRadius(obstacle)) return false
  }
  for (const animal of animals) if (distance(p, animal) < radius + animal.clearance) return false
  const y = ground(p.x, p.z)
  for (let i = 0; i <= 12; i++) {
    const a = (TAU * i) / 12
    const x = p.x + (i ? radius * Math.cos(a) : 0),
      z = p.z + (i ? radius * Math.sin(a) : 0)
    if (lakeDistance(x, z) < 1.02 || rockCover(x, z) > 0 || Math.abs(ground(x, z) - y) > 0.21 * radius)
      return false
  }
  return true
}

// Keep a route around the outside of the fire. A nearby trunk can leave
// both the bed and the fire clear but pinch off the gap between them.
function approachClear(cat: Actor, fire: Point, bed: Point) {
  const start = Math.atan2(cat.z - fire.z, cat.x - fire.x)
  const end = Math.atan2(bed.z - fire.z, bed.x - fire.x)
  const sweep = Math.atan2(Math.sin(end - start), Math.cos(end - start))
  for (const obstacle of obstacles(fire, 3.8)) {
    const radius = obstacleRadius(obstacle) + cat.clearance
    for (let i = 1; i <= 8; i++) {
      const angle = start + (sweep * i) / 8
      const x = fire.x + 1.83 * Math.cos(angle),
        z = fire.z + 1.83 * Math.sin(angle)
      if (Math.hypot(x - obstacle.x, z - obstacle.z) < radius) return false
    }
  }
  return true
}

export function pitchCamp(girl: Actor, cat: Actor, animals: readonly Actor[]): CampSite | undefined {
  if (lakeDistance(girl.x, girl.z) < 1 || rockCover(girl.x, girl.z) > 0) return
  // Rotate the layout around the girl before asking her to move elsewhere.
  for (let i = 0; i < 16; i++) {
    const yaw = girl.yaw + ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * TAU) / 16
    // Keep the blanket on the cheetah's side of the rider, whichever
    // flank was free when she dismounted.
    const side = (cat.x - girl.x) * Math.cos(yaw) - (cat.z - girl.z) * Math.sin(yaw) < 0 ? -1 : 1
    const fire = offset(girl, yaw, side * 1.04, -1.12)
    // Turn the open end towards the fire and the sleeping cheetah.
    const tent = { ...offset(fire, yaw, -side * 0.94, -2.24), yaw: yaw + side * 0.645 }
    const bed = { ...offset(fire, yaw, side * 1.85, -0.27), yaw: yaw + Math.PI }
    if (distance(cat, fire) < 1.72 || distance(cat, tent) < 1.96) continue
    const approach = offset(fire, yaw, side * 1.35, 1.29)
    if (
      suitable(fire, 1.2, animals) &&
      suitable(bed, 1.48, animals) &&
      suitable(tent, 1.76, animals) &&
      suitable(approach, 1.04, animals) &&
      approachClear(cat, fire, bed)
    )
      return {
        ...fire,
        yaw,
        tent,
        bed,
        barriers: [barrier(fire, 1.2), barrier(tent, 1.64), barrier(bed, 1.38), barrier(approach, 1.04)],
      }
  }
}

// Sit just behind the tied-back flaps and look out between the fire and bed.
export function tentSeat(site: CampSite) {
  const { tent, bed } = site
  const seat = offset(tent, tent.yaw, 0, 0.22)
  const yaw = Math.atan2(seat.x - mix(site.x, bed.x, 0.375), seat.z - mix(site.z, bed.z, 0.375))
  return { ...seat, yaw }
}

export function avoidCamp(p: Point, site: CampSite, cheetah: boolean) {
  pushOut(p, site.tent, cheetah ? 1.96 : 1.45)
  pushOut(p, site, cheetah ? 1.72 : 1.08)
}

// On departure skirt the whole camp so the cheetah can't get wedged in
// the gap between fire and tent. On arrival the bed is inside that circle,
// so steer around the individual obstacles instead.
export function campDetour(cat: Point, site: CampSite, target: Point) {
  const dx = target.x - cat.x,
    dz = target.z - cat.z
  const length = Math.hypot(dx, dz)
  if (length < 0.01) return target
  function detour(center: Point, radius: number) {
    const x = center.x - cat.x,
      z = center.z - cat.z
    const along = clamp((x * dx + z * dz) / length, 0, length)
    if (!along || Math.hypot(x - (along * dx) / length, z - (along * dz) / length) >= radius) return
    const side = x * dz - z * dx > 0 ? -1 : 1
    return {
      x: center.x + (side * dz * (radius + 0.3)) / length,
      z: center.z - (side * dx * (radius + 0.3)) / length,
    }
  }
  if (target === site.bed) return detour(site.tent, 2) ?? detour(site, 1.76) ?? target
  const center = { x: (site.x + site.tent.x) / 2, z: (site.z + site.tent.z) / 2 }
  return detour(center, 3.25) ?? target
}
