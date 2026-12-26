import { distance, type Point } from './math.ts'
import { hasSpace, offRocks, pathClearance } from './navigation.ts'
import { clearTrunks, ground, lakeDistance, nearbyTrees, type TreeKind } from './terrain.ts'
import type { Animal } from './wildlife.ts'

export interface Bough extends Point {
  y: number
}

// Shared by the tree mesh and the animal simulation. These two outer
// branches hang below the main canopy, in local tree coordinates.
export function lowBranches(kind: TreeKind, variant: number): Bough[] {
  if (kind !== 'acacia' && kind !== 'marula') return []
  return [0, 1].map((i) => {
    const angle = variant * 2.63 + i * 2.81
    const r = i ? 2.1 : 2.46
    return { x: Math.cos(angle) * r, z: Math.sin(angle) * r, y: (kind === 'acacia' ? 3.65 : 3.45) + i * 0.38 }
  })
}

export const browseCycle = 4.9

// Choose a stance outside the crown, facing the leaves. The raised trunk
// starts 2.13 m ahead of the feet, 2.6 m high, and reaches another 2 m.
export function browseSite(a: Animal, group: readonly Animal[]) {
  let best: { stance: Point; leaves: Bough } | undefined
  let nearest = 17
  for (const tree of nearbyTrees(a, 21)) {
    if (distance(tree, a.herd) > a.herd.range + 10) continue
    for (const branch of lowBranches(tree.kind, tree.variant)) {
      const sin = Math.sin(tree.seed),
        cos = Math.cos(tree.seed)
      const leaves = {
        x: tree.x + tree.size * (branch.x * cos + branch.z * sin),
        z: tree.z + tree.size * (branch.z * cos - branch.x * sin),
        y: ground(tree.x, tree.z) + tree.size * (branch.y - 0.19),
      }
      const yaw = Math.atan2(leaves.x - tree.x, leaves.z - tree.z)
      const at = (reach: number) => ({
        x: leaves.x + Math.sin(yaw) * reach * a.scale,
        z: leaves.z + Math.cos(yaw) * reach * a.scale,
      })
      const base = at(3.65)
      const rise = (leaves.y - ground(base.x, base.z)) / a.scale - 2.6
      if (rise < 0.06 || rise > 1.86) continue
      const stance = at(2.13 + Math.sqrt(4 - rise * rise))
      const d = distance(a, stance)
      if (d >= nearest || lakeDistance(stance.x, stance.z) < 1.09 || !offRocks(a, stance)) continue
      if (!hasSpace(a, stance, group, 0.2)) continue
      const probe = { ...stance }
      clearTrunks(probe, pathClearance(a))
      if (distance(stance, probe) > 0.01) continue
      const height = (leaves.y - ground(stance.x, stance.z)) / a.scale
      if (height < 2.6 || height > 4.5) continue
      nearest = d
      best = { stance, leaves }
    }
  }
  return best
}
