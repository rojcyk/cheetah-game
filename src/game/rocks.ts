import { mix, TAU, type Point } from './math.ts'

interface Hill extends Point {
  r: number
  h: number
}
export interface Kopje extends Hill {
  rocks: Stone[]
  footprint: number
}

// Each rim point also stores the plane of the edge to its neighbour.
// The same sections describe the visible facets and the climbable surface.
interface Corner extends Point {
  nx: number
  nz: number
}
export interface Stone extends Point {
  rim: Corner[]
  bounds: number
  base: number
  height: number
  tiltX: number
  tiltZ: number
  profile: [radius: number, rise: number][]
}

export function stoneY(s: Stone, x: number, z: number, rise: number) {
  return s.base + rise * s.height + s.tiltX * (x - s.x) + s.tiltZ * (z - s.z)
}

export function rockHeight(k: Kopje, x: number, z: number) {
  let highest = -Infinity
  if (Math.abs(x - k.x) > k.r * 2 || Math.abs(z - k.z) > k.r * 2) return highest
  for (const s of k.rocks) {
    const dx = x - s.x,
      dz = z - s.z
    if (Math.abs(dx) > s.bounds || Math.abs(dz) > s.bounds) continue
    let radius = 0
    for (const edge of s.rim) radius = Math.max(radius, dx * edge.nx + dz * edge.nz)
    if (radius >= 1) continue
    for (let i = 1; i < s.profile.length; i++) {
      const [r, h] = s.profile[i]!
      if (radius > r) continue
      const [prev, y] = s.profile[i - 1]!
      highest = Math.max(highest, stoneY(s, x, z, mix(y, h, (radius - prev) / (r - prev))))
      break
    }
  }
  return highest
}

export function formation(hill: Hill, rand: () => number, soil: (x: number, z: number) => number): Kopje {
  const rocks: Stone[] = []
  let footprint = 0
  const axis = rand() * TAU,
    c = Math.cos(axis),
    s = Math.sin(axis)
  const { r, h } = hill
  const dip = (rand() - 0.5) * 0.19
  function block(u: number, v: number, width: number, depth: number, rise: number, twist: number) {
    const x = hill.x + (u * c - v * s) * r,
      z = hill.z + (u * s + v * c) * r
    const angle = axis + twist,
      ca = Math.cos(angle),
      sa = Math.sin(angle)
    const tiltX = c * dip + (rand() - 0.5) * 0.13,
      tiltZ = s * dip + (rand() - 0.5) * 0.13
    const rim: Corner[] = []
    const leanX = (rand() - 0.5) * 0.43 * width * r
    const leanZ = (rand() - 0.5) * 0.43 * depth * r
    let bounds = 0,
      base = Infinity
    // Clip the corners of a slab by different amounts. Adjacent blocks
    // follow a common fracture direction but have their own weathering.
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) * TAU) / 8 + (rand() - 0.5) * 0.28
      const localX = Math.cos(a),
        localZ = Math.sin(a)
      const scale = r / (localX ** 4 + localZ ** 4) ** 0.25
      const dx = scale * (localX * width * ca - localZ * depth * sa) + leanX
      const dz = scale * (localX * width * sa + localZ * depth * ca) + leanZ
      rim.push({ x: dx, z: dz, nx: 0, nz: 0 })
      // Include loose boulders beyond the crown when routing wildlife.
      footprint = Math.max(footprint, Math.hypot(x + dx - hill.x, z + dz - hill.z))
      bounds = Math.max(bounds, Math.hypot(dx, dz))
      base = Math.min(base, soil(x + dx, z + dz) - tiltX * dx - tiltZ * dz - 0.09)
    }
    for (const [i, p] of rim.entries()) {
      const q = rim[(i + 1) % rim.length]!
      const det = p.x * q.z - p.z * q.x
      p.nx = (q.z - p.z) / det
      p.nz = (p.x - q.x) / det
    }
    const height = soil(x, z) + rise * h - base
    const cap = 0.33 + rand() * 0.16
    rocks.push({
      x,
      z,
      rim,
      bounds,
      base,
      height,
      tiltX,
      tiltZ,
      profile: [
        [0, 1],
        [cap, 0.976],
        [cap + 0.17, 0.83],
        [0.8, 0.47],
        [1, 0],
      ],
    })
  }
  // Broad exposed bed, broken steps, and one higher off-centre crown.
  block(0, 0, 0.79, 0.57, 0.71, 0)
  block(-0.15, 0.05, 0.61, 0.46, 0.96, 0.08)
  block(-0.47, -0.23, 0.35 + 0.12 * rand(), 0.34, 1.08 + 0.31 * rand(), -0.18)
  block(0.52, -0.18, 0.41, 0.37, 0.78 + rand() * 0.15, 0.14)
  block(0.22, 0.49, 0.46, 0.27, 0.51, 0.06)
  block(-0.52, 0.44, 0.34, 0.32, 0.42 + rand() * 0.18, -0.24)
  block(0.06, -0.51, 0.42, 0.28, 0.58, -0.08)
  const clusters = 4 + Math.floor(rand() * 3)
  for (let i = 0; i < clusters; i++) {
    const a = rand() * TAU
    const u = Math.cos(a) * (0.83 + rand() * 0.19),
      v = Math.sin(a) * (0.67 + rand() * 0.2)
    const size = 0.19 + rand() * 0.18
    block(u, v, size, size * 0.77, size * (0.96 + rand() * 0.75), rand() - 0.5)
    for (let j = 0; j < 3; j++) {
      const w = 0.048 + rand() * 0.13
      block(
        u * 1.21 + rand() * 0.36 - 0.18,
        v * 1.21 + rand() * 0.36 - 0.18,
        w,
        w * 0.7,
        w * (0.66 + rand() * 0.66),
        rand() * TAU,
      )
    }
  }
  return { ...hill, rocks, footprint }
}
