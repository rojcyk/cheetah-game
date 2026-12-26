import type { Group } from 'three'
import { randomSeed, TAU } from '../game/math.ts'
import { floorY, type Junction } from '../game/passage.ts'
import { Forms, shade, type Vec } from '../models/forms.ts'
import { crag } from './caveMouth.ts'
import { spring, springWater } from './spring.ts'

type Random = ReturnType<typeof randomSeed>
type At = (x: number, y: number, z: number) => Vec
type Knot = [number, number, number, number]

// Tapered lengths with overlapping knuckles give roots and bones an
// irregular silhouette without gaps at sharp changes of direction.
function curve(f: Forms, p: At, tint: number, ...knots: Knot[]) {
  let prev = knots[0]!
  for (const next of knots.slice(1)) {
    const [x, y, z, r] = prev
    const [u, h, v, s] = next
    f.rod(p(x, y, z), p(u, h, v), r, s, tint, 7)
    if (s > 0.065) f.oval(p(u, h, v), [s, s, s], tint, 0)
    prev = next
  }
}

function fronds(f: Forms, p: At, rand: Random, x: number, y: number, z: number, size: number) {
  for (let i = 0; i < 13; i++) {
    const a = 2.4 * i + rand() * 0.43
    const len = size * (0.6 + rand() * 0.55),
      reach = len * (0.35 + 0.052 * i)
    const h = len * (1.34 - i * 0.066)
    const leaf = (d: number, lift: number, w = 0) =>
      p(
        x + Math.cos(a) * d * reach - Math.sin(a) * w * len,
        y + lift * h,
        z + Math.sin(a) * d * reach + Math.cos(a) * w * len,
      )
    const base = leaf(0, 0),
      rib = leaf(0.52, 0.87),
      tip = leaf(1, 1 - i * 0.049)
    const green = i % 3 ? 0x529342 : 0x99b849
    for (const side of [-1, 1]) {
      const mid = leaf(0.46, 0.75, side * 0.122)
      f.tri(base, mid, rib, 0x243527, green, 0x92be40)
      f.tri(rib, mid, tip, 0x92be40, green, 0xbddc65)
    }
  }
}

function rootGarden(f: Forms, p: At, rand: Random) {
  // A tree above the cave has split a shelf. Its roots trail down into
  // the damp rubble, and creepers spill from the upper ledges.
  crag(f, rand, p(0, -0.5, -0.3), [2.26, 4.7, 1.64], 0x525141)
  for (let i = 0; i < 14; i++) {
    const a = i * 2.39
    const x = 1.69 * Math.cos(a),
      z = 0.25 + 1.3 * Math.sin(a)
    const y = rand() * 0.75
    f.oval(p(x, y, z), [0.92, 0.79, 0.82], 0x474235, 0)
    f.oval(p(x, y + 0.45, z), [0.98, 0.47, 0.92], i % 2 ? 0x527136 : 0x6f873b, 0)
    fronds(f, p, rand, x, y + 0.52, z, 0.92 + rand() * 0.9)
  }
  for (const side of [-1, 1]) {
    curve(
      f,
      p,
      0x74502e,
      [side * 2.3, 8.5, 0, 0.91],
      [side * 1.1, 5.1, 0.58, 0.58],
      [side * 0.68, 4, 0.94, 0.45],
      [side * 0.17, 3.2, 1.29, 0.32],
      [side * 0.44, 2.1, 1.55, 0.29],
      [side * 1.7, 0.68, 1.3, 0.19],
      [side * 2.53, -0.12, 1, 0.044],
    )
    curve(
      f,
      p,
      0x92673b,
      [side * 0.6, 4.1, 0.92, 0.27],
      [side * 1.16, 3.36, 1.15, 0.21],
      [side * 1.86, 2.86, 0.79, 0.15],
      [side * 2.1, 1.1, 0.51, 0.11],
      [side * 2.8, 0.05, 0.39, 0.02],
    )
    for (let i = 0; i < 5; i++) {
      const x = side * (0.45 + i * 0.56 + rand() * 0.43),
        z = 0.38 + rand() * 0.94
      const top = 4.65 + 0.7 * side + rand() * 1.34
      const radius = 0.54 + rand() * 0.6
      f.oval(p(x, top - 0.24, z - 0.63), [radius * 1.38, 0.63, 1.26], 0x4c4940, 0)
      f.oval(p(x, top, z), [radius, 0.4, 0.9], 0x394b25, 1)
      fronds(f, p, rand, x, top - 0.18, z, 0.97)
      const n = 4 + Math.floor(rand() * 19)
      let last = p(x, top, z)
      for (let j = 0; j < n; j++) {
        const u = x + 0.23 * Math.sin(j * 0.43 + i),
          y = top - j * 0.16
        const base = p(u, y, z + 0.39)
        f.rod(last, base, 0.028, 0.022, 0x404628, 4)
        const s = (j % 2 ? -1 : 1) * (0.13 + rand() * 0.21)
        const tip = p(u + s, y - 0.29, z + 0.46)
        f.tri(base, p(u + s * 0.92, y - 0.05, z + 0.41), tip, 0x526925, 0x54732b, 0x91aa43)
        f.tri(base, tip, p(u + s * 0.31, y - 0.21, z + 0.52), 0x6e8e34, 0x668330, 0x314d27)
        last = base
      }
    }
  }
  for (let i = 0; i < 13; i++) {
    const a = rand() * TAU
    const u = Math.cos(a),
      v = Math.sin(a)
    curve(
      f,
      p,
      0x654730,
      [u * 1.2, 1.97, v * 1.25, 0.23],
      [u * 1.75, 0.61, v * 1.83, 0.16],
      [u * 2.7, 0.16, v * 2.41, 0.12],
      [u * 3.3 + v * 0.49, 0.085, v * 3.02, 0.059],
      [u * 3.59 + v * 0.53, -0.05, v * 3.53, 0.019],
    )
  }
  for (let i = 0; i < 34; i++) {
    const a = i * 2.4,
      r = 2 + rand() * 1.38,
      x = r * Math.cos(a),
      z = r * Math.sin(a)
    fronds(f, p, rand, x, -0.07, z, 0.38 + rand() * 0.49)
    if (i % 3 === 0) {
      const h = 0.19 + rand() * 0.33
      f.rod(p(x, 0, z), p(x, h, z), 0.048, 0.026, 0xf6d09b)
      f.oval(p(x, h, z), [0.17, 0.11, 0.17], 0xd35a24, 0)
    }
  }
}

function mineralBed(f: Forms, p: At, rand: Random) {
  // Separate faces and broken points catch a different amount of the
  // torchlight as the player rounds the outcrop. No emissive material.
  function prism(x: number, z: number, h: number, r: number, lean: number, blue: boolean) {
    const base = blue ? 0x31395b : 0x3b3250
    const color = blue ? 0x6199ab : 0x9186b9
    const shift = rand() * 0.68 - 0.28
    const angle = rand() * TAU
    const rim = (i: number, top: boolean) => {
      const a = angle + (i * TAU) / 6
      const t = top ? 0.79 : 0
      return p(
        x + lean * t + Math.cos(a) * r,
        top ? h * t + 0.12 * r * Math.sin(a) : -0.32,
        z + shift * t + Math.sin(a) * r,
      )
    }
    const tip = p(x + lean, h, z + shift)
    for (let i = 0; i < 6; i++) {
      const a = rim(i, false),
        b = rim(i + 1, false),
        c = rim(i, true),
        d = rim(i + 1, true)
      const facet = shade(color, 0.58 + rand() * 0.86)
      f.tri(a, b, c, base, base, facet)
      f.tri(b, d, c, base, facet, facet)
      f.tri(c, d, tip, facet, shade(0xd0e9fa, 0.52 + rand() * 0.45), 0xe6f4f1)
    }
  }
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4
    crag(f, rand, p(Math.cos(a) * 1.57, -0.54, Math.sin(a) * 1.38), [1, 1.1 + rand() * 0.88, 0.83], 0x4a425b)
  }
  prism(-0.2, 0.46, 5.34, 0.63, -0.65, true)
  prism(0.74, 0.32, 4.17, 0.49, 1.28, false)
  prism(-1, 0.35, 3.16, 0.48, -1.84, true)
  for (let i = 0; i < 41; i++) {
    const a = i * 2.4,
      r = 1.23 + rand() * 1.11
    const x = r * Math.cos(a),
      z = r * Math.sin(a)
    const h = (3.25 - r) * (0.65 + rand() * 1.11)
    prism(x, z, h, h * 0.13 + 0.082, x * 0.45, rand() < 0.67)
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 17; i++) {
      const x = side * (1.73 + rand() * 1.43),
        z = 0.87 - rand() * 2.13
      const h = 0.24 + rand() * 1.5
      prism(x, z, h, h * 0.155, x * 0.29, i % 2 === 0)
    }
  }
  for (let i = 0; i < 36; i++) {
    const a = rand() * TAU,
      r = 2.15 + rand() * 1.45
    prism(
      Math.cos(a) * r,
      Math.sin(a) * r,
      0.19 + rand() * 0.53,
      0.08 + rand() * 0.07,
      Math.cos(a) * 0.27,
      i % 3 !== 0,
    )
  }
}

function skeleton(f: Forms, p: At, rand: Random) {
  const bone = 0xddbf8c,
    pale = 0xf5dfb2,
    earth = 0x9b694c
  // A collapsed rib cage follows the sweep of the spine into the scree.
  for (let i = 0; i < 12; i++) {
    const x = 3.12 - i * 0.46,
      h = 1.26 + Math.sin(i * 0.31) * 1.22,
      z = 0.35 + i * 0.068
    f.oval(p(x, h, z), [0.31, 0.21, 0.23], bone, 0)
    f.rod(p(x, h, z), p(x + 0.14, h + 0.42, z - 0.13), 0.13, 0.045, pale)
    for (const side of [-1, 1]) {
      const w = side * (0.64 + Math.sin(i * 0.27) * 0.73)
      const end = i === 3 || i === 8 ? 0.83 : 0.11 + rand() * 0.21
      curve(
        f,
        p,
        bone,
        [x, h, z, 0.13],
        [x + 0.09, h - 0.14, z + w * 0.56, 0.12],
        [x + 0.16, h * 0.74, z + w, 0.095],
        [x + 0.1, h * 0.46, z + w * 1.08, 0.08],
        [x - 0.2, end, z + w * 0.85, 0.043],
      )
    }
  }
  for (let i = 0; i < 21; i++) {
    const x = rand() * 6.44 - 3.22,
      z = rand() * 2.2 - 0.71
    f.oval(p(x, -0.15, z), [0.85, 0.4 + rand() * 0.63, 0.86], i % 2 ? earth : 0x694642, 0)
  }
  // The split horn and intact hook make the two approaches asymmetric.
  const skull: At = (x, y, z) => p(x - 1.42 + z * 0.22, y, z + 1.53 - x * 0.22)
  f.oval(skull(0, 0.015, 0.8), [0.76, 0.13, 0.78], 0x754836, 1)
  f.oval(skull(0, 1.12, 0), [0.83, 0.86, 0.78], pale, 1)
  f.oval(skull(0, 0.65, 0.51), [0.61, 0.54, 0.69], bone, 1)
  f.oval(skull(0, 0.34, 0.98), [0.44, 0.29, 0.48], pale, 1)
  for (const s of [-1, 1]) {
    f.oval(skull(s * 0.45, 1.24, 0.61), [0.249, 0.243, 0.16], 0x392937, 1)
    f.oval(skull(s * 0.17, 0.49, 1.34), [0.091, 0.118, 0.08], 0x52353a, 0)
    f.rod(skull(s * 0.17, 1.58, 0.62), skull(s * 0.79, 1.46, 0.46), 0.112, 0.162, bone)
    for (let j = 0; j < 5; j++)
      f.oval(skull(s * 0.35, 0.136, 1.24 - j * 0.1), [0.079, 0.119, 0.08], 0xffffff, 0)
    curve(
      f,
      skull,
      bone,
      [s * 0.49, 1.66, 0, 0.26],
      [s * 1.04, 1.72, -0.09, 0.24],
      [s * 1.4, 1.98, -0.25, 0.18],
    )
    if (s < 0)
      curve(
        f,
        skull,
        bone,
        [-1.4, 1.98, -0.25, 0.18],
        [-1.65, 2.46, -0.39, 0.12],
        [-1.59, 2.95, -0.23, 0.06],
        [-1.35, 3.24, 0, 0.008],
      )
  }
  curve(
    f,
    p,
    bone,
    [0.42, 0.12, 2.61, 0.12],
    [1.04, 0.12, 2.92, 0.1],
    [1.63, 0.19, 2.82, 0.044],
    [2, 0.13, 2.54, 0.02],
  )
}

// Fan-shaped brackets grow in overlapping tiers down the wet face of a
// fallen trunk. Pale gills catch the torchlight from below.
function mushroomShelf(f: Forms, p: At, rand: Random) {
  crag(f, rand, p(0, -0.3, -0.6), [2.15, 3.8, 1.52], 0x534142)
  curve(
    f,
    p,
    0x513334,
    [-1.42, 0, -0.1, 0.84],
    [-0.58, 2, 0.38, 0.74],
    [0.68, 4.24, 0.13, 0.52],
    [1.38, 5.04, -0.3, 0.29],
  )
  for (let i = 0; i < 8; i++) {
    const x = rand() * 3.8 - 1.9,
      z = rand() * 1.7
    f.oval(p(x, 0.18, z), [0.9, 0.62, 0.77], 0x494539, 0)
    f.oval(p(x, 0.48, z), [0.78, 0.4, 0.74], 0x577239, 1)
    fronds(f, p, rand, x, 0.58, z, 0.75)
  }
  for (let i = 0; i < 11; i++) {
    const h = 0.9 + i * 0.34,
      x = -1.52 + 0.48 * h,
      side = i % 2 ? 1 : -1
    const radius = 0.65 + rand() * 0.72
    const cap = (u: number, v: number, w: number) =>
      p(x + side * 0.58 + u * radius, h + (v + side * u * 0.14) * radius, 0.82 + w * radius)
    const ring = (j: number, r: number, y: number) => {
      const a = (j * TAU) / 14
      return cap(Math.cos(a) * r, y + 0.045 * Math.sin(3 * a), Math.sin(a) * r)
    }
    const rust = i % 3 ? 0xd95122 : 0xf88929
    for (let j = 0; j < 14; j++) {
      const a = ring(j, 1, 0),
        b = ring(j + 1, 1, 0),
        c = ring(j, 0.86, 0.1),
        d = ring(j + 1, 0.86, 0.1)
      f.tri(a, b, cap(0, -0.23, 0), j % 2 ? 0xffbe70 : 0xe79148)
      f.tri(a, c, b, 0xffdb85)
      f.tri(b, c, d, 0xffbb4b)
      f.tri(d, c, cap(0, 0.28, 0), rust, rust, 0x902436)
    }
  }
}

export function landmark(group: Group, f: Forms, { kind, outcrop, facing }: Junction, rand: Random) {
  const sin = Math.sin(facing),
    cos = Math.cos(facing)
  const p: At = (x, y, z) => {
    const depth = outcrop.z + z * cos - x * sin
    return [outcrop.x + x * cos + z * sin, floorY(depth) + y, depth]
  }
  if (kind === 'spring') {
    spring(f, p, rand).build(group, springWater, false)
    for (const side of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const x = side * (1.46 + rand() * 0.88)
        const z = 0.59 + rand() * 1.03
        f.oval(p(x, 0.09, z), [0.65, 0.42, 0.48], i % 2 ? 0x577442 : 0x55515a, 0)
        fronds(f, p, rand, x, 0.21, z, 0.47 + rand() * 0.77)
      }
    }
  } else if (kind === 'roots') rootGarden(f, p, rand)
  else if (kind === 'quartz') mineralBed(f, p, rand)
  else if (kind === 'mushrooms') mushroomShelf(f, p, rand)
  else skeleton(f, p, rand)
}
