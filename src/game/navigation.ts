import { distance, type Point } from './math.ts'
import type { Actor } from './player.ts'
import { nearbyTrees, trunkRadius } from './terrain.ts'

// Leave space for the body to finish turning before a physical collision.
export const pathClearance = (actor: Actor) => actor.clearance + 0.32

// Aim along the nearer tangent to the first trunk in the path. Keeping the
// original destination lets an animal resume its route as soon as it is clear.
export function pathHeading(actor: Actor, target: Point) {
  const length = distance(actor, target)
  if (length < 0.001) return actor.yaw
  const dx = (target.x - actor.x) / length
  const dz = (target.z - actor.z) / length
  let heading = Math.atan2(-dx, -dz)
  const margin = pathClearance(actor)
  const ahead = Math.min(length, 2.4 + actor.speed * 0.68 + margin)
  let nearest = ahead
  for (const tree of nearbyTrees(actor, ahead + margin)) {
    const x = tree.x - actor.x
    const z = tree.z - actor.z
    const along = x * dx + z * dz
    if (along <= 0 || along > length) continue
    const side = z * dx - x * dz
    const radius = margin + trunkRadius(tree)
    if (Math.abs(side) >= radius) continue
    const entry = along - Math.sqrt(radius * radius - side * side)
    if (entry >= nearest) continue
    nearest = entry
    const angle = Math.asin(Math.min(1, radius / Math.hypot(x, z)))
    heading = Math.atan2(-x, -z) + (side >= 0 ? angle : -angle)
  }
  return heading
}
