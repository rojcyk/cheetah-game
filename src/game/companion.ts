import { clamp, damp, distance, smooth, TAU, turn, type Point } from './math.ts'
import { offset, withinCamp, type CampSite } from './camp.ts'
import {
  animalStep,
  course,
  freeTravel,
  hasSpace,
  offRocks,
  pathClearance,
  skirtRocks,
} from './navigation.ts'
import type { Actor } from './player.ts'
import { clearTrunks, confine, lakeDistance, rockCover } from './terrain.ts'
import type { Animal } from './wildlife.ts'

// Aim just off the rider's shoulder. Keep a short record of the path around
// trees and shorelines so a sprint around a bend doesn't strand the animal.
export class Companion {
  readonly animal: Animal
  private readonly side: number
  private readonly trail: Point[] = []
  private restingAt?: CampSite
  private bed?: Point
  private approachTime = 0

  constructor(animal: Animal, focus: Actor) {
    this.animal = animal
    const right = (animal.x - focus.x) * Math.cos(focus.yaw) - (animal.z - focus.z) * Math.sin(focus.yaw)
    this.side = right < 0 ? -1 : 1
  }

  // Choose the closest open patch on the perimeter once, so a moving
  // neighbour doesn't make the follower switch sides every frame.
  private restSpot(site: CampSite, neighbours: readonly Actor[]) {
    const a = this.animal
    let best: Point | undefined
    let cost = Infinity
    for (const radius of [3.05, 3.8, 4.6]) {
      for (let i = 0; i < 24; i++) {
        const angle = (i * TAU) / 24
        const p = offset(site, site.yaw, Math.sin(angle) * radius, Math.cos(angle) * radius)
        const score = distance(a, p) + radius + Math.max(0, Math.cos(angle) - 0.86) * 8
        if (score >= cost || lakeDistance(p.x, p.z) < 1.07 || rockCover(p.x, p.z) || !offRocks(a, p)) continue
        if (!hasSpace(a, p, neighbours, 0.13)) continue
        clearTrunks(p, a.clearance + 0.2)
        if (Math.abs(distance(p, site) - radius) > 0.05 || !hasSpace(a, p, neighbours, 0.13)) continue
        cost = score
        best = p
      }
      if (best) break
    }
    return best
  }

  private rest(dt: number, site: CampSite, neighbours: readonly Actor[]) {
    const a = this.animal
    const target = this.bed
    this.approachTime += dt
    const d = target ? distance(a, target) : 0
    // Let her settle where she is if another animal blocks the last step.
    if (a.action !== 'rest' && target && d > 0.2 && (this.approachTime < 3.5 || distance(a, site) > 5)) {
      const { heading, pace } = course(a, target, neighbours)
      a.yaw = turn(a.yaw, heading, 6, dt)
      const travel = animalStep(a, heading, Math.min(d, dt * pace * Math.min(3, d * 3)), neighbours, 0.99)
      a.speed = travel / dt
      a.stride += travel * 3.47
      a.action = 'walk'
    } else {
      a.speed = 0
      a.action = 'rest'
      a.yaw = turn(a.yaw, Math.atan2(a.x - site.x, a.z - site.z), 4, dt)
      a.lying = Math.min(1, a.lying + dt * 0.88)
    }
    a.phase += dt * 0.62
  }

  update(dt: number, focus: Actor, neighbours: readonly Actor[], camp?: CampSite) {
    const a = this.animal
    if (a.action === 'recover' && a.lying > 0) return
    const site =
      camp &&
      a.action !== 'recover' &&
      withinCamp(focus, camp, this.restingAt === camp) &&
      distance(a, camp) < 7
        ? camp
        : undefined
    // A replacement camp can be close enough that we never left the old one.
    // Stand up before walking over to the new resting spot.
    if (this.restingAt !== site) {
      a.lying = Math.max(0, a.lying - dt * 2)
      if (a.lying > 0) return
      this.restingAt = site
      this.bed = site && this.restSpot(site, neighbours)
      this.trail.length = 0
      this.approachTime = 0
      a.action = 'alert'
    }
    if (site) {
      this.rest(dt, site, neighbours)
      return
    }
    const sin = Math.sin(focus.yaw),
      cos = Math.cos(focus.yaw)
    // Drop behind when the rider has to slide around a trunk or cave.
    // Holding the usual shoulder position can block the only way past.
    const narrow = freeTravel(focus, focus.yaw, 2.8, []) < 2.8
    const offset = this.side * (narrow ? 0.62 : a.clearance + 1.53)
    const behind = narrow ? a.clearance + focus.clearance + 1.24 : 0.36
    const last = this.trail.at(-1)
    const x = focus.x + offset * cos + sin * behind,
      z = focus.z - offset * sin + cos * behind
    if (!last || Math.hypot(x - last.x, z - last.z) > 0.68) {
      const p = { x, z }
      skirtRocks(a, p)
      confine(p, 0.96)
      clearTrunks(p, pathClearance(a), 0.96)
      if (!last || distance(last, p) > 0.45) this.trail.push(p)
    }
    const gap = distance(a, focus)
    // Only rejoin out of view, e.g. after a jump across streamed regions.
    if (gap > 96) {
      this.trail.length = 0
      const p = { x: focus.x + sin * 24, z: focus.z + cos * 24 }
      skirtRocks(a, p)
      confine(p, 0.96)
      clearTrunks(p, pathClearance(a), 0.96)
      if (offRocks(a, p) && hasSpace(a, p, neighbours)) {
        a.x = p.x
        a.z = p.z
        a.yaw = focus.yaw
      }
      return
    }
    const trail = this.trail
    while (
      trail.length > 1 &&
      (trail.length > 24 || gap < 5.4 || distance(a, trail[0]!) < 1.4 || !hasSpace(a, trail[0]!, neighbours))
    )
      trail.shift()
    const target = trail[0]!
    const d = distance(a, target)
    const waiting = focus.speed < 0.25 && gap < 4.2 && (!narrow || d < 0.75)
    const catchUp = (d - 0.65) * 2.9 + (trail.length - 1) * 1.4
    const desired = waiting ? 0 : clamp(focus.speed + catchUp, 0, 20)
    const pace = damp(a.speed, desired, 7, dt)
    if (pace > 0.08 && d > 0.1) {
      const { heading, pace: traffic } = course(a, target, neighbours)
      a.yaw = turn(a.yaw, heading, 8, dt)
      const alignment = smooth(-0.2, 0.75, Math.cos(heading - a.yaw))
      const step = animalStep(a, heading, Math.min(d, pace * traffic * alignment * dt), neighbours, 0.96)
      a.speed = step / dt
      a.stride += Math.min(step * 3.47, dt * (14 + 0.32 * a.speed))
    } else {
      a.speed = 0
      if (waiting) a.yaw = turn(a.yaw, Math.atan2(a.x - focus.x, a.z - focus.z), 2, dt)
    }
    a.phase += dt * 0.67
    if (a.action !== 'recover') a.action = a.speed > 0 ? 'walk' : 'alert'
  }
}
