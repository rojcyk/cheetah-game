import { mix, TAU, type Point } from './math.ts'

interface Hill extends Point {
  r: number
  h: number
}
export const rockStyles = ['granite', 'terraces', 'ridge', 'domes', 'tor'] as const
export const monumentStyles = ['mesa', 'spires'] as const
export type RockStyle = (typeof rockStyles)[number] | (typeof monumentStyles)[number]
export interface Kopje extends Hill {
  style: RockStyle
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

function crossSection(style: RockStyle, variation: number): Stone['profile'] {
  switch (style) {
    case 'mesa':
      // Resistant pale cap sandstone, recessed red beds and a talus skirt.
      return [
        [0, 1],
        [0.52 + variation, 0.988],
        [0.69 + variation * 0.35, 0.946],
        [0.73 + variation * 0.26, 0.85],
        [0.755 + variation * 0.2, 0.805],
        [0.78 + variation * 0.16, 0.69],
        [0.798 + variation * 0.16, 0.65],
        [0.84, 0.36],
        [0.9, 0.31],
        [1, 0],
      ]
    case 'spires':
      return [
        [0, 1],
        [0.07 + variation, 0.97],
        [0.24 + variation, 0.81],
        [0.37 + variation, 0.48],
        [0.54 + variation, 0.36],
        [0.69 + variation, 0.19],
        [1, 0],
      ]
    case 'terraces':
      return [
        [0, 1],
        [0.46 + variation, 0.98],
        [0.58 + variation, 0.9],
        [0.84, 0.29],
        [1, 0],
      ]
    case 'domes':
      return [
        [0, 1],
        [0.19 + variation, 0.95],
        [0.56, 0.78],
        [0.86, 0.4],
        [1, 0],
      ]
    default:
      return [
        [0, 1],
        [0.33 + variation, 0.976],
        [0.5 + variation, 0.83],
        [0.8, 0.47],
        [1, 0],
      ]
  }
}

export function formation(
  hill: Hill,
  rand: () => number,
  soil: (x: number, z: number) => number,
  style: RockStyle = 'granite',
): Kopje {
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
      const scale = style === 'domes' ? r : r / (localX ** 4 + localZ ** 4) ** 0.25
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
    rocks.push({
      x,
      z,
      rim,
      bounds,
      base,
      height,
      tiltX,
      tiltZ,
      profile: crossSection(style, rand() * 0.16),
    })
  }
  // Each formation keeps a broad bed for the pride. Vary the fracture
  // pattern above it, including the spacing and height of the shoulders.
  block(0, 0, 0.79, 0.57, style === 'mesa' || style === 'spires' ? 0.22 : 0.71, 0)
  if (style === 'mesa') {
    block(-0.18, 0, 0.69, 0.58, 1.08, -0.04)
    block(0.32, 0.08, 0.51, 0.51, 0.82, 0.06)
    block(0.64, -0.11, 0.41, 0.38, 0.51, -0.08)
    block(0.69, 0.35, 0.32, 0.27, 0.39, 0.18)
    block(-0.53, -0.42, 0.39, 0.33, 0.72, 0.15)
    block(-0.48, 0.46, 0.32, 0.28, 0.59, -0.18)
    block(0.13, 0.5, 0.49, 0.28, 0.31, 0.05)
    block(-0.19, -0.54, 0.46, 0.32, 0.38, 0.12)
    block(-0.89, 0.12, 0.27, 0.36, 0.33, -0.14)
  } else if (style === 'spires') {
    // Two eroded pinnacles above a lower saddle of broken stone.
    for (const side of [-1, 1]) {
      const rise = side === 1 ? 1.64 : 1.18
      block(0.42 * side, 0.06 * side, side === 1 ? 0.51 : 0.43, 0.52, rise, side * 0.11)
      block(0.59 * side, -0.17, 0.29, 0.34, rise * (side === 1 ? 0.61 : 0.91), -0.21)
      block(0.67 * side, 0.19, 0.33, 0.28, rise * (side === 1 ? 0.72 : 0.47), 0.23)
      block(0.34 * side, 0.34, 0.31, 0.37, rise * 0.53, -0.12)
      block(0.32 * side, -0.51, 0.44, 0.32, 0.29, 0.1)
      block(0.88 * side, -0.21, 0.27, 0.24, 0.3, -0.12)
    }
    block(0.23, 0.05, 0.22, 0.33, 1.31, -0.27)
    block(-0.27, -0.28, 0.29, 0.26, 0.7, 0.25)
  } else if (style === 'terraces') {
    block(0.05, 0.04, 1.02, 0.82, 0.38, 0.04)
    block(-0.2, 0.04, 0.66, 0.55, 0.98, -0.05)
    block(-0.31, 0.12, 0.52, 0.36, 1.24, 0.07)
    block(0.63, 0.17, 0.36, 0.46, 0.64, -0.18)
    block(0.24, -0.52, 0.46, 0.38, 0.54, 0.14)
  } else if (style === 'ridge') {
    for (let i = -3; i <= 3; i++) {
      const rise = 0.46 + 0.64 * (1 - Math.abs(i) / 3) + rand() * 0.32
      block(
        i * 0.31,
        (rand() - 0.5) * 0.27,
        0.28 + rand() * 0.09,
        0.35 + rand() * 0.23,
        rise,
        0.26 + rand() * 0.19,
      )
      block(i * 0.3, 0.48, 0.33, 0.24, 0.28 + rand() * 0.2, -0.21)
    }
  } else if (style === 'domes') {
    block(-0.16, 0, 0.65, 0.61, 1.16, 0)
    for (let i = 0; i < 6; i++) {
      const angle = (i * TAU) / 6
      const size = 0.34 + rand() * 0.27
      block(0.63 * Math.cos(angle), 0.58 * Math.sin(angle), size, size * 0.9, 0.44 + rand() * 0.62, angle)
    }
  } else if (style === 'tor') {
    block(-0.27, 0.13, 0.56, 0.6, 0.88, -0.2)
    block(-0.35, 0.18, 0.42, 0.48, 1.24, 0.12)
    block(-0.29, 0.2, 0.31, 0.36, 1.45 + rand() * 0.22, 0.34)
    block(0.41, -0.21, 0.4, 0.42, 0.94, -0.18)
    block(0.61, 0.27, 0.37, 0.31, 0.48, 0.22)
    block(-0.12, -0.55, 0.46, 0.3, 0.54, -0.15)
  } else {
    block(-0.15, 0.05, 0.61, 0.46, 0.96, 0.08)
    block(-0.47, -0.23, 0.35 + 0.12 * rand(), 0.34, 1.08 + 0.31 * rand(), -0.18)
    block(0.52, -0.18, 0.41, 0.37, 0.78 + rand() * 0.15, 0.14)
    block(0.22, 0.49, 0.46, 0.27, 0.51, 0.06)
    block(-0.52, 0.44, 0.34, 0.32, 0.42 + rand() * 0.18, -0.24)
    block(0.06, -0.51, 0.42, 0.28, 0.58, -0.08)
  }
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
  return { ...hill, style, rocks, footprint }
}
