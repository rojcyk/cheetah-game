import { clamp, damp, distance, smooth, turn, type Point } from './math.ts'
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
import { clearTrunks, confine } from './terrain.ts'
import type { Animal } from './wildlife.ts'

// Aim just off the rider's shoulder. Keep a short record of the path around
// trees and shorelines so a sprint around a bend doesn't strand the animal.
export class Companion {
  readonly animal: Animal
  private readonly side: number
  private readonly trail: Point[] = []

  constructor(animal: Animal, focus: Actor) {
    this.animal = animal
    const right = (animal.x - focus.x) * Math.cos(focus.yaw) - (animal.z - focus.z) * Math.sin(focus.yaw)
    this.side = right < 0 ? -1 : 1
  }

  update(dt: number, focus: Actor, neighbours: readonly Actor[]) {
    const a = this.animal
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
    if (a.lying > 0) return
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
