import * as T from 'three'
import { randomSeed, TAU } from '../game/math.ts'
import { ground, type Cave } from '../game/terrain.ts'
import { Forms, shade, type Tint, type Vec } from '../models/forms.ts'
import type { TorchFire } from './fire.ts'

// Broken columns with broad planar faces and chipped, tilted caps.
export function crag(f: Forms, rand: () => number, [x, y, z]: Vec, [rx, h, rz]: Vec, tint: Tint) {
  const count = 5 + Math.floor(rand() * 3),
    phase = rand() * 2
  const dx = rand() * 0.43 - 0.21,
    dz = rand() * 0.48 - 0.24
  const levels = [0, 0.22, 0.78, 1],
    scales = [0.78, 1, 0.91, 0.56]
  const ribs = Array.from({ length: count }, (_, i) => {
    const a = phase + (TAU * (i + rand() * 0.3)) / count
    const u = Math.cos(a),
      v = Math.sin(a)
    return levels.map((level, j): Vec => {
      const r = scales[j]! * (0.89 + 0.19 * rand())
      return [
        x + rx * (u * r + dx * level),
        y + h * (level + u * dx * 0.52 + v * dz * 0.51 + rand() * 0.067),
        z + rz * (v * r + dz * level),
      ]
    })
  })
  const colors = [shade(tint, 0.42), shade(tint, 0.8), shade(tint, 1.04), shade(tint, 1.35)]
  for (let i = 0; i < count; i++) {
    const a = ribs[i]!,
      b = ribs[(i + 1) % count]!
    for (let k = 0; k < 3; k++) {
      const lo = colors[k]!,
        hi = colors[k + 1]!
      f.tri(a[k]!, a[k + 1]!, b[k]!, lo, hi, lo)
      f.tri(b[k]!, a[k + 1]!, b[k + 1]!, lo, hi, hi)
    }
    f.tri(a[3]!, [x + dx * rx, y + 1.04 * h, z + dz * rz], b[3]!, colors[3]!)
  }
}

export function brazier(f: Forms, x: number, y: number, z: number) {
  const iron = 0x392736,
    gold = 0xb77839
  f.rod([x, y - 1.42, z], [x, y - 0.13, z], 0.076, 0.095, 0x542a22)
  f.rod([x, y - 0.45, z], [x, y - 0.09, z], 0.11, 0.23, iron, 8)
  for (const [dy, r] of [
    [-0.44, 0.13],
    [-0.22, 0.203],
    [-0.08, 0.246],
  ] as const)
    f.rod([x, y + dy, z], [x, y + dy + 0.055, z], r, r + 0.009, gold, 8)
  for (let i = 0; i < 5; i++) {
    const a = (TAU * i) / 5
    f.rod(
      [x + 0.16 * Math.sin(a), y - 0.29, z + 0.16 * Math.cos(a)],
      [x + 0.26 * Math.sin(a), y + 0.13, z + 0.26 * Math.cos(a)],
      0.036,
      0.009,
      iron,
    )
  }
}

export function addCaveMouth(
  group: T.Group,
  cave: Cave,
  material: T.Material,
  shadow: T.Material,
  fire: TorchFire,
) {
  const rock = new Forms(),
    torches = [],
    rand = randomSeed(cave.seed)
  const base = ground(cave.mouth.x, cave.mouth.z)
  const n = 14
  // Arch sections run from the throat to the lip, then back down
  // over the roof. Below-grade ends bury the seams in the hillside.
  const sections = [
    [1.32, 2.4, 0.35, 0x0d0915],
    [1.68, 2.66, 2.6, 0x231828],
    [2.28, 3.46, 4.52, 0x573342],
    [2.65, 3.78, 4.88, 0x93644c],
    [3.33, 4.74, 4.11, 0xbc845c],
    [5.3, 6.35, 1.47, 0xa37362],
    [5.65, 5.3, -1.62, 0x966053],
    [4.27, 3.7, -3.85, 0x875049],
    [2.4, 0.42, -5, 0x5c3840],
  ] as const
  const arcs = sections.map(([w, h, z]) =>
    Array.from({ length: n + 1 }, (_, i): Vec => {
      const a = ((i - 1) * Math.PI) / (n - 2)
      return [
        w * Math.cos(a) * (0.94 + rand() * 0.11),
        i === 0 || i === n ? -2.4 : h * Math.sin(a) * (0.94 + rand() * 0.12) + 0.48,
        z + rand() * 0.45,
      ]
    }),
  )
  for (let i = 0; i < n; i++) {
    for (let k = 1; k < arcs.length; k++) {
      const a = arcs[k - 1]!,
        b = arcs[k]!
      const v = 0.82 + rand() * 0.29,
        c = shade(sections[k - 1]![3], v),
        d = shade(sections[k]![3], v)
      rock.tri(a[i]!, b[i]!, a[i + 1]!, c, d, c)
      rock.tri(b[i]!, b[i + 1]!, a[i + 1]!, d, d, c)
    }
    for (const edge of [arcs[0]!, arcs.at(-1)!])
      rock.tri(edge[i]!, edge[i + 1]!, [0, -2.5, edge[i]![2]], 0x110b19)
  }
  for (const side of [-1, 1]) {
    for (let j = 0; j < 9; j++) {
      const x = side * (j < 3 ? 3.48 + 0.44 * j : 4.7 + rand() * 0.75)
      const z = j < 3 ? 3.5 - j * 0.95 : rand() * 5.3 - 3.1
      crag(
        rock,
        rand,
        [x, -1.87, z],
        [1.64, j < 3 ? 5.7 + rand() * 1.41 : 2.17 + rand() * 2.9, 1.61],
        j % 2 ? 0xa5654a : 0x9b6552,
      )
    }
    for (let i = 0; i < 14; i++) {
      const size = 0.26 + rand() * 0.67
      rock.oval(
        [side * (2.5 + rand() * 2.55), -0.067, 4 + rand() * 1.57],
        [size, size * 0.83, size * 0.86],
        0xa06549,
        0,
      )
    }
    const x = side * 2.35
    crag(rock, rand, [x, -1.14, 5.09], [0.65, 1.94, 0.63], 0x835044)
    brazier(rock, x, 1.96, 5.09)
    const sin = Math.sin(cave.yaw),
      cos = Math.cos(cave.yaw)
    torches.push(fire.add(cave.x + x * cos + 5.09 * sin, base + 1.96, cave.z - x * sin + 5.09 * cos, 24))
  }
  const body = rock.build(group, material)
  body.customDepthMaterial = shadow
  body.position.set(cave.x - group.position.x, base, cave.z - group.position.z)
  body.rotation.y = cave.yaw
  return torches
}
