import * as T from 'three'
import { Grid } from '../game/grid.ts'
import { mix, randomSeed, smooth, TAU, type Point } from '../game/math.ts'
import { bracketLength, type CavePlan, floorY, torchHeight, tunnelEnd } from '../game/passage.ts'
import { seedAt } from '../game/terrain.ts'
import { Forms, shade, type Vec } from '../models/forms.ts'
import { brazier, crag } from './caveMouth.ts'
import { graniteMaterial } from './outcrops.ts'
import { landmark } from './landmarks.ts'

function remains(f: Forms, x: number, z: number, rand: () => number, skull: boolean) {
  const ivory = 0xefd6a6
  const p = (u: number, h: number, v: number): Vec => [x + u, floorY(z + v) + h, z + v]
  for (let i = 0; i < 4; i++) {
    const u = rand() * 1.7 - 0.85,
      v = rand() * 1.5 - 0.75
    const a = rand() * TAU
    const at = (d: number, s: number) =>
      p(u + Math.cos(a) * d - Math.sin(a) * s, 0.07, v + Math.sin(a) * d + Math.cos(a) * s)
    f.rod(at(-0.26, 0), at(0.26, 0), 0.041, 0.037, ivory)
    for (const end of [-0.26, 0.26])
      for (const side of [-0.04, 0.04]) f.oval(at(end, side), [0.073, 0.066, 0.068], ivory, 0)
  }
  if (skull) {
    f.oval(p(0, 0.19, 0), [0.31, 0.23, 0.32], ivory)
    f.oval(p(0, 0.115, 0.25), [0.155, 0.126, 0.28], ivory)
    for (const side of [-1, 1]) {
      f.oval(p(side * 0.153, 0.27, 0.227), [0.085, 0.077, 0.076], 0x281f2b)
      f.rod(p(side * 0.17, 0.27, -0.1), p(side * 0.44, 0.39, -0.23), 0.095, 0.057, ivory)
      f.rod(p(side * 0.44, 0.39, -0.23), p(side * 0.53, 0.48, -0.53), 0.061, 0.006, 0xa88761)
    }
  } else {
    f.rod(p(0, 0.31, -0.37), p(0, 0.3, 0.39), 0.06, 0.05, ivory)
    for (let i = 0; i < 5; i++)
      for (const side of [-1, 1]) {
        const v = -0.3 + 0.15 * i,
          r = side * (0.34 - i * 0.024)
        f.rod(p(0, 0.31, v), p(r, 0.19, v + 0.03), 0.034, 0.029, ivory)
        f.rod(p(r, 0.19, v + 0.03), p(r * 0.94, 0.02, v + 0.08), 0.03, 0.016, ivory)
      }
  }
}

// Bands of darker stone cross the route at different depths in each cave.
const layers = [
  { sand: 0x9b6951, rock: 0x604456, ledge: 0x825858 },
  { sand: 0x897169, rock: 0x474359, ledge: 0x675a6a },
  { sand: 0xa36c47, rock: 0x72453d, ledge: 0x975f45 },
] as const
function seam(plan: CavePlan, z: number) {
  const d = z / plan.gate.z - plan.profile * 0.17
  return smooth(0.13, 0.37, d) * smooth(0.79, 0.56, d)
}

// Clip each triangle of a 2 m grid against the tunnel boundary. Reuse
// the same intersection for the floor, vaulted roof and exposed wall.
// The halo of grid samples shared by two chunks must be identical.
function sample(plan: CavePlan, x: number, z: number, depth: number) {
  const y = floorY(z)
  const noise = seedAt(Math.round(x * 100), Math.round(z * 100), 7) / 4294967296
  const height = plan.vaultHeight(x, z, depth) + noise * 0.74
  const floor: Vec = [x, y - 0.015, z]
  const roof: Vec = [x, y + height, z]
  const slate = seam(plan, z)
  const layer = layers[plan.profile]!
  const sand = new T.Color(0x493849).lerp(new T.Color(layer.sand), smooth(0, 4, depth))
  sand.lerp(new T.Color(0x665b75), slate * 0.68)
  // Bake contact shadows into the floor where formations meet the sand.
  for (const rock of plan.obstacles) {
    if (Math.abs(rock.z - z) > rock.radius + 2.4) continue
    const gap = Math.hypot(x - rock.x, z - rock.z) - rock.radius
    sand.multiplyScalar(0.35 + 0.65 * smooth(-0.9, 2.4, gap))
  }
  const stratum = new T.Color(layer.rock).lerp(new T.Color(0x494667), slate)
  return {
    x,
    z,
    depth,
    floor,
    roof,
    sand: shade(sand, 0.8 + noise * 0.26),
    rock: shade(stratum, 0.6 + noise * 0.56),
  }
}
type Sample = ReturnType<typeof sample>

function shell(plan: CavePlan, stone: Forms, rand: () => number, triangle: Sample[]) {
  const face: Sample[] = [],
    edge: Sample[] = []
  for (let i = 0; i < 3; i++) {
    const a = triangle[i]!,
      b = triangle[(i + 1) % 3]!
    const inside = a.depth >= 0
    if (inside) face.push(a)
    const nextInside = b.depth >= 0
    if (inside === nextInside) continue
    const t = a.depth / (a.depth - b.depth)
    const cut = sample(plan, mix(a.x, b.x, t), mix(a.z, b.z, t), 0)
    face.push(cut)
    edge.push(cut)
  }
  for (let i = 2; i < face.length; i++) {
    const a = face[0]!,
      b = face[i - 1]!,
      c = face[i]!
    stone.tri(a.floor, b.floor, c.floor, a.sand, b.sand, c.sand)
    stone.tri(a.roof, c.roof, b.roof, a.rock, c.rock, b.rock)
  }
  if (!edge.length) return
  const a = edge[0]!,
    b = edge[1]!
  stone.tri(a.floor, a.roof, b.floor, a.sand, a.rock, b.sand)
  stone.tri(b.floor, a.roof, b.roof, b.sand, a.rock, b.rock)
  const length = Math.hypot(a.x - b.x, a.z - b.z)
  if (length < 0.92) return
  const x = (a.x + b.x) * 0.5,
    z = (a.z + b.z) * 0.5,
    y = floorY(z)
  let dx = (a.z - b.z) / length,
    dz = (b.x - a.x) / length
  if (plan.clearanceAt(x + dx, z + dz) > plan.clearanceAt(x - dx, z - dz)) {
    dx = -dx
    dz = -dz
  }
  const height = a.roof[1] - y
  const tone = seam(plan, z) > 0.5 ? 0x5b526d : rand() < 0.65 ? layers[plan.profile]!.ledge : 0x665064
  // Exposed strata break up long flat walls. Broad caps follow the
  // ceiling and overhang the rubble, above the riding clearance.
  const ledge = 0.5 + 0.5 * Math.sin(0.37 * x + 0.21 * z)
  crag(
    stone,
    rand,
    [x + dx * 0.96, y - 1.11, z + dz * 0.96],
    [1.18 + 0.27 * ledge, height * (0.62 + 0.62 * rand()) + 1, 1.26 + 0.18 * ledge],
    tone,
  )
  if (ledge > 0.42 && height > 4.5) {
    crag(
      stone,
      rand,
      [x + dx * 0.75, y + 3.75 + 0.82 * rand(), z + dz * 0.75],
      [1 + 1.35 * ledge, height - 2, 1.3 + 1.12 * ledge],
      tone,
    )
  }
  const size = 0.36 + rand() * 0.8
  crag(stone, rand, [x + dx * 0.2, y - 0.43, z + dz * 0.2], [size, size * 1.72, size], 0x795260)
}

// Grow both ends of a column into their surrounding rock. The smaller
// stalagmites form around the dripping, fluted edge of the column.
function column(
  f: Forms,
  plan: CavePlan,
  { x, z, radius: r }: Point & { radius: number },
  rand: () => number,
) {
  const y = floorY(z),
    h = plan.vaultHeight(x, z, plan.clearanceAt(x, z)) + 2
  const tone = z > -100 ? 0x8c5c52 : 0x626078
  f.loft(
    [
      [x, y - 0.45, z, r],
      [x, y + 1, z, r * 0.82],
      [x + r * 0.17, y + 2.9, z, r * 0.71],
      [x - 0.18, y + h * 0.63, z + 0.28, r * 0.55],
      [x, y + h * 0.81, z, r * 0.91],
      [x, y + h, z, r * 1.42],
    ],
    tone,
    9,
    true,
  )
  for (let i = 0; i < 17; i++) {
    const a = (TAU * i) / 17
    const u = Math.sin(a),
      v = Math.cos(a)
    const s = 0.16 + rand() * 0.32,
      t = r * (0.6 + rand() * 0.28)
    const top = h * (0.41 + rand() * 0.42)
    f.loft(
      [
        [x + t * u, y - 0.34, z + t * v, s * 1.6],
        [x + t * u, y + 1.5, z + t * v, s],
        [x + t * u * 0.7, y + top, z + t * v * 0.7, s * 0.52],
        [x + t * u, y + h, z + t * v, s * 1.47],
      ],
      shade(tone, 0.76 + rand() * 0.58),
      6,
      true,
    )
    crag(f, rand, [x + r * u * 0.89, y - 0.36, z + r * v * 0.89], [0.49, rand() * 1.28 + 0.54, 0.47], tone)
  }
}

export const gallerySize = 32
const rock = graniteMaterial()
export function galleries(scene: T.Scene, plan: CavePlan) {
  return new Grid(
    2,
    (ix, iz) => {
      const x0 = ix * gallerySize,
        z0 = iz * gallerySize
      const rand = randomSeed(seedAt(ix, iz, plan.seed))
      const stone = new Forms(),
        details = new Forms()
      let last: Sample[] = []
      for (let z = z0; z <= Math.min(z0 + gallerySize, tunnelEnd); z += 2) {
        const row: Sample[] = []
        for (let x = x0; x <= x0 + gallerySize; x += 2) {
          const d = Math.max(-4, plan.clearanceAt(x, z))
          const i = row.length
          const a = sample(plan, x, z, d)
          row.push(a)
          if (!i || !last.length) continue
          const b = last[i]!,
            c = last[i - 1]!,
            e = row[i - 1]!
          if (Math.max(d, b.depth, c.depth, e.depth) < 0) continue
          shell(plan, stone, rand, [a, b, c])
          shell(plan, stone, rand, [a, c, e])
          if (d > 0.55 && rand() < 0.14) {
            const h = a.roof[1] - floorY(z)
            const extent = Math.max(0, h - 4.9) * (0.28 + rand() * 0.65)
            if (extent > 0.55) {
              for (let j = 0; j < 3; j++) {
                const u = x + (j ? rand() * 1.25 - 0.62 : 0),
                  v = z + (j ? rand() * 1.25 - 0.62 : 0)
                const length = extent * (j ? 0.34 + rand() * 0.43 : 1)
                stone.rod(
                  [u, a.roof[1] + 0.62, v],
                  [u + 0.18, a.roof[1] - length, v],
                  0.26 + length * 0.12,
                  0.014,
                  0x514056,
                  6,
                )
              }
            }
          }
          if (d > 0)
            for (let j = 0; j < 4; j++) {
              const v = z - rand() * 2,
                size = 0.03 + rand() ** 2 * (d < 2 ? 0.31 : 0.11)
              details.oval(
                [x - rand() * 2, floorY(v), v],
                [size, size * (0.25 + rand() * 0.4), size * 0.84],
                rand() < 0.5 ? 0x916457 : 0x574352,
                0,
              )
            }
        }
        last = row
      }
      const group = new T.Group()
      if (!stone.count) return group
      for (const pillar of plan.pillars) {
        if (pillar.x >= x0 && pillar.x < x0 + gallerySize && pillar.z >= z0 && pillar.z < z0 + gallerySize)
          column(stone, plan, pillar, rand)
      }
      for (const fork of plan.junctions) {
        const { x, z } = fork.outcrop
        if (x >= x0 && x < x0 + gallerySize && z >= z0 && z < z0 + gallerySize)
          landmark(group, details, fork, randomSeed(seedAt(x, z, plan.seed)))
      }
      for (const [i, { x, z, dx, dz }] of plan.torchSites.entries()) {
        if (x < x0 || x >= x0 + gallerySize || z < z0 || z >= z0 + gallerySize) continue
        const y = floorY(z) + torchHeight
        brazier(details, x, y, z)
        if (z === plan.gate.z) continue
        details.rod(
          [x, y - 1.21, z],
          [x + dx * bracketLength, y - 0.88, z + dz * bracketLength],
          0.078,
          0.12,
          0x3c2431,
        )
        details.rod(
          [x, y - 0.46, z],
          [x + dx * bracketLength, y - 0.46, z + dz * bracketLength],
          0.072,
          0.12,
          0x392631,
        )
        if (i % 5 === 0 && plan.junctionDistance({ x, z }) > 14)
          remains(details, x - dx * 1.6, z - dz * 1.6, rand, i % 2 === 0)
      }
      stone.build(group, rock, false)
      if (details.count) details.build(group, undefined, false)
      scene.add(group)
      return group
    },
    (group) => {
      group.removeFromParent()
      for (const mesh of group.children) if (mesh instanceof T.Mesh) mesh.geometry.dispose()
    },
  )
}
