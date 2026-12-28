import * as T from 'three'
import { mix, randomSeed, TAU } from '../game/math.ts'
import { treeVariants, type TreeKind } from '../game/terrain.ts'
import { lowBranches } from '../game/browse.ts'
import { Forms, shade, type Ring, type Tint, type Vec } from '../models/forms.ts'

// Build both silhouettes from the same branch and leaf placements. The
// smaller mesh needs no second random stream, fruit, flowers or fine twigs.
class TreeForms extends Forms {
  readonly distant = new Forms()

  override rod(start: Vec, end: Vec, r1: number, r2: number, tint: Tint, sides = 6) {
    super.rod(start, end, r1, r2, tint, sides)
    if (r1 >= 0.07) this.distant.rod(start, end, r1, r2, tint, r1 >= 0.24 ? 5 : 3)
  }

  override loft(rings: Ring[], tint: Tint, sides: number, vertical: boolean) {
    super.loft(rings, tint, sides, vertical)
    this.distant.loft(rings, tint, Math.max(3, Math.ceil(sides / 2)), vertical)
  }

  leaves(center: Vec, size: Vec, tint: Tint, detail: 0 | 1, keep = true) {
    this.oval(center, size, tint, detail)
    if (keep) this.distant.oval(center, size, tint, 0)
  }
}

export function makeTrees() {
  return (Object.keys(treeVariants) as TreeKind[]).flatMap((kind) =>
    Array.from({ length: treeVariants[kind] }, (_, variant) => {
      const tips: Vec[] = []
      const f = new TreeForms()
      treeShape(f, kind, variant, tips)
      return { kind, variant, shape: f.geometry(), distant: f.distant.geometry(), tips }
    }),
  )
}

function lowFoliage(f: TreeForms, kind: TreeKind, variant: number, fork: Vec, wood: number) {
  for (const { x, y, z } of lowBranches(kind, variant)) {
    const bend: Vec = [x * 0.71, y - 0.65, z * 0.71]
    f.rod(fork, bend, 0.14, 0.08, wood)
    f.rod(bend, [x, y, z], 0.09, 0.045, wood)
    const h = kind === 'marula' ? 0.65 : 0.4
    f.leaves([x, y, z], [1.22, h, 1.08], 0x547c30, 1)
    for (const side of [-1, 1]) {
      f.leaves(
        [x + side * 0.56, y + side * 0.08, z - 0.21],
        [0.83, h * 0.86, 0.82],
        side < 0 ? 0x65893a : 0x74953b,
        0,
      )
    }
    f.leaves([x, y + h * 0.61, z], [1.05, h * 0.68, 0.95], 0x899f3a, 0)
  }
}

function treeShape(f: TreeForms, kind: TreeKind, seed: number, tips: Vec[]) {
  const rand = randomSeed(177 + seed * 2796)
  if (kind === 'fanPalm') return fanPalm(f, rand, tips)
  if (kind === 'candelabra') return candelabra(f, rand, tips)
  if (kind === 'marula' || kind === 'fever') return woodland(f, kind, rand, seed, tips)
  const wood = 0x4c3021
  const crown = (p: Vec, r: number) => {
    const h = r * (0.19 + rand() * 0.14)
    tips.push([p[0] + r * 0.42, p[1] - 0.85 * h, p[2]])
    if (kind === 'acacia') tips.push([p[0] - r * 0.63, p[1] - 0.74 * h, p[2] + r * 0.18])
    const tint = new T.Color(0x598432).lerp(new T.Color(0x92ac38), rand() * 0.8)
    f.leaves(p, [r, h, r * 0.84], shade(tint, 0.75), 1)
    for (let j = 0; j < 9; j++) {
      const a = (TAU * j) / 9,
        size = r * (0.31 + 0.47 * rand())
      const x = p[0] + Math.cos(a) * r * 0.69,
        z = p[2] + Math.sin(a) * r * 0.64
      f.leaves(
        [x, p[1] + (rand() - 0.37) * h, z],
        [size, h * (0.45 + rand() * 0.57), size * 0.87],
        shade(tint, 0.55 + rand() * 0.87),
        0,
        size > r * 0.46,
      )
    }
    f.leaves([p[0] - 0.21 * r, p[1] + 0.63 * h, p[2]], [0.78 * r, h * 0.58, r * 0.61], shade(tint, 1.17), 1)
  }
  if (kind === 'baobab') {
    if (seed === 1) {
      ancientBaobab(f, rand, crown)
      return
    }
    // Fluted trunk with thick, upward-sweeping limbs under sparse crowns.
    const bark = 0x87523b
    f.loft(
      [
        [0, -0.52, 0, 1.48],
        [0, 0.54, 0, 1.06],
        [0.06, 2.1, 0, 1.13],
        [0.24, 4.35, -0.1, 0.84],
        [0.16, 5.1, -0.12, 0.93],
        [0.14, 5.58, -0.12, 0.54],
      ],
      bark,
      11,
      true,
    )
    for (let i = 0; i < 9; i++) {
      const angle = (i * TAU) / 9
      const x = Math.cos(angle),
        z = Math.sin(angle)
      const reach = 1.5 + rand() * 1.7
      const fork: Vec = [x * reach, 5.9 + rand() * 1.4, z * reach]
      f.rod([x * 1.81, -0.32, z * 1.81], [x * 0.75, 1.72, z * 0.75], 0.32, 0.19, bark)
      f.rod([0.13, 4.88, -0.11], fork, 0.46, 0.24, bark, 7)
      for (const side of [-1, 1]) {
        const end: Vec = [
          fork[0] + x * 0.85 + z * side * 0.73,
          fork[1] + 1 + rand() * 1.36,
          fork[2] + z * 0.85 - x * side * 0.73,
        ]
        f.rod(fork, end, 0.246, 0.089, bark)
        f.rod(end, [end[0] + x * 0.7, end[1] + 0.86, end[2] + z * 0.74], 0.1, 0.036, bark)
        if (rand() < 0.74) crown(end, 0.93 + rand() * 0.63)
      }
    }
    return
  }
  const tilt = rand() * 1.7 - 0.85
  const fork: Vec = [tilt, 2.4 + rand() * 0.69, 0]
  lowFoliage(f, kind, seed, fork, wood)
  f.rod([0, -0.34, 0], [tilt * 0.18, 1.15, 0.12], 0.39, 0.242, wood, 8)
  f.rod([tilt * 0.18, 1.05, 0.12], fork, 0.254, 0.177, wood, 7)
  for (let i = 0; i < 6; i++) {
    const a = (TAU * i) / 6
    f.rod([Math.cos(a) * 0.79, -0.08, Math.sin(a) * 0.79], [tilt * 0.1, 0.73, 0], 0.135, 0.119, wood, 5)
  }
  const broad = 0.83 + rand() * 0.37
  for (let i = 0; i < 7; i++) {
    const a = ((i + rand() * 0.41) * TAU) / 6
    const reach = i === 6 ? 0.42 : (2.18 + rand() * 1.12) * broad
    const top = 5.85 + rand() * 0.56 - reach * (0.29 + rand() * 0.37)
    const p: Vec = [Math.cos(a) * reach + tilt, top, Math.sin(a) * reach]
    const b: Vec = [tilt + Math.cos(a) * reach * 0.64, mix(fork[1], top, 0.39), p[2] * 0.55]
    const base: Vec = i % 2 === 0 ? fork : [tilt * 0.64, fork[1] * 0.77, 0.05]
    f.rod(base, b, 0.158, 0.09, wood, 6)
    f.rod(b, p, 0.102, 0.049, wood, 5)
    for (let j = 0; j < 3; j++) {
      const end: Vec = [p[0] + (rand() - 0.5) * 2.34, top - 0.12, p[2] + (rand() - 0.5) * 2.31]
      f.rod(b, end, 0.056, 0.024, wood, 4)
      f.rod(
        [mix(end[0], b[0], 0.48), mix(end[1], b[1], 0.48), mix(end[2], b[2], 0.48)],
        [end[0] + rand() - 0.5, top - 0.15, end[2] + rand() - 0.5],
        0.038,
        0.017,
        wood,
        4,
      )
    }
    crown(p, (i === 6 ? 2.16 : 1.45) + rand() * 0.54)
  }
}

// A much older tree has a swollen, furrowed trunk. The heavy limbs divide
// and turn up again, leaving windows of sky under the outer crowns.
function ancientBaobab(f: Forms, rand: () => number, crown: (p: Vec, r: number) => void) {
  const bark = 0x9b6246
  f.loft(
    [
      [0, -0.7, 0, 1.79],
      [0, 0.41, 0, 1.36],
      [0.05, 1.63, 0.02, 1.42],
      [0.04, 2.52, 0.04, 1.36],
      [-0.12, 3.98, 0.11, 1.09],
      [-0.22, 4.87, 0.08, 1.21],
      [-0.26, 5.51, 0.1, 0.76],
    ],
    bark,
    15,
    true,
  )
  for (let i = 0; i < 15; i++) {
    const a = (TAU * i) / 15
    const x = Math.cos(a),
      z = Math.sin(a)
    const tone = shade(bark, 0.7 + 0.48 * rand())
    const at = (d: number, h: number, bend: number): Vec => [x * d + z * bend, h, z * d - x * bend]
    const high = at(1.12, 2.72 + rand(), 0.04)
    const root = at(1.86 + rand() * 0.45, -0.43, 0.23)
    const swell = Math.sin(i * 2.39)
    f.loft(
      [
        [...root, 0.23],
        [...at(1.33, 0.16, 0.03), 0.36],
        [...at(1.19 + 0.13 * swell, 1.64 + 0.42 * swell, 0.14), 0.265],
        [...high, 0.13],
        [x * 0.87 - 0.2, 4.7 + rand() * 0.48, z * 0.87 + 0.08, 0.055],
      ],
      tone,
      7,
      true,
    )
  }
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8 + 0.15 * rand()
    const x = Math.cos(a),
      z = Math.sin(a)
    const at = (d: number, h: number, bend: number): Vec => [
      x * d + z * bend - 0.22,
      h,
      z * d - x * bend + 0.1,
    ]
    const reach = 1.84 + rand() * 1.34
    const h = 7.6 + rand() * 1.9 - 0.83 * (reach - 2)
    const crook = at(reach * 0.71, 5.22 + rand() * 0.51, -0.28)
    const fork = at(reach, h - 1.42, 0.09)
    const tint = shade(bark, 0.62 + rand() * 0.34)
    f.rod(at(0.47, 4.15 + rand() * 0.45, 0), crook, 0.63, 0.41, tint, 9)
    f.rod(crook, fork, 0.443, 0.31, tint, 8)
    for (const side of [-1, 1]) {
      const joint = at(reach + 0.55, h - 0.81, 0.74 * side)
      const end = at(reach + rand() * 1.26, h + rand() * 0.46, 0.94 * side)
      f.rod(fork, joint, 0.272, 0.16, tint, 7)
      f.rod(joint, end, 0.172, 0.089, tint)
      const spur = at(reach + 1.27, h - 0.29, 1.15 * side)
      f.rod(joint, spur, 0.112, 0.049, tint, 5)
      f.rod(spur, at(reach + 1.47, h + 0.43, 1.25 * side), 0.053, 0.009, tint, 5)
      if (i === 3 && side === 1) continue
      crown(end, 1.14 + rand() * 0.74)
      // Pendulous fruit and a scattering of cream flowers.
      for (let j = 0; j < 3; j++) {
        const x = end[0] + rand() - 0.5,
          z = end[2] + rand() - 0.5
        const y = end[1] - 0.61 - 0.64 * rand()
        f.rod([x, end[1], z], [x, y, z], 0.017, 0.009, 0x645439, 4)
        if (j) f.oval([x, y - 0.084, z], [0.079, 0.165, 0.079], j === 1 ? 0xd4a03e : 0xb67c34, 0)
        else {
          for (let petal = 0; petal < 5; petal++) {
            const angle = (petal * TAU) / 5
            f.oval(
              [x + 0.081 * Math.cos(angle), y, z + 0.081 * Math.sin(angle)],
              [0.083, 0.062, 0.083],
              0xffefd0,
              0,
            )
          }
          f.oval([x, y - 0.06, z], [0.076, 0.071, 0.076], 0xfba434, 0)
        }
      }
    }
  }
  f.rod([-0.22, 4.81, 0.1], [0.12, 8.48, -0.62], 0.46, 0.125, bark, 8)
  crown([0.12, 8.48, -0.62], 1.96)
}

// Fan leaves alternate lit and shaded folds, with split tips that droop
// farther on older fronds at the bottom of the crown.
function fanPalm(f: TreeForms, rand: () => number, tips: Vec[]) {
  const h = 5.4 + rand() * 2.15,
    lean = rand() * 1.25 - 0.625
  const crown: Vec = [lean, h, 0]
  f.loft(
    [
      [0, -0.3, 0, 0.43],
      [0, 0.84, 0, 0.23],
      [lean * 0.25, h * 0.5, 0, 0.19],
      [lean * 0.81, h * 0.84, 0, 0.183],
      [lean, h, 0, 0.32],
    ],
    0x895237,
    9,
    true,
  )
  for (let i = 0; i < 26; i++) {
    const angle = i * 2.4,
      x = Math.cos(angle),
      z = Math.sin(angle)
    const lift = i / 25,
      reach = 0.55 + 1.23 * Math.sin(lift * 2.9 + 0.43)
    const stem: Vec = [lean + reach * 0.49 * x, h + lift * 0.99 - 0.21, z * reach * 0.49]
    f.rod(crown, stem, 0.073, 0.032, 0x94853c, 4)
    const leaf = i < 4 ? 0xbb782c : i < 11 ? 0x587539 : 0x829e32
    const at = (u: number, t: number): Vec => {
      const r = reach * (0.49 + t * 0.95) - u * u * 0.33
      const y = stem[1] + t * (lift * 2.86 - 0.43) - t * t * (1.18 - lift * 0.69) - 0.21 * u * u
      return [lean + x * r + z * u, y, z * r - x * u]
    }
    for (let j = 0; j < 10; j++) {
      const left = j / 5 - 1,
        right = left + 0.2
      const a = at(left, 0.62),
        b = at(right, 0.62)
      const tint = shade(leaf, (0.78 + 0.48 * (j % 2)) * (0.96 + rand() * 0.16))
      const tip = at((left + right) * 0.5, 0.87 + rand() * 0.24)
      if (j === 4 && i < 14) tips.push(tip)
      f.tri(stem, a, b, shade(leaf, 0.64), tint, tint)
      f.tri(a, b, tip, tint, tint, shade(tint, 1.28))
      // Keep the hanging, split tips even with half the pleats.
      if (j % 2 === 0) {
        const edge = at(left + 0.4, 0.62)
        const fold = shade(leaf, j % 4 === 0 ? 0.78 : 1.26)
        f.distant.tri(stem, a, edge, shade(leaf, 0.64), fold, fold)
        f.distant.tri(a, edge, tip, fold, fold, shade(fold, 1.28))
      }
    }
  }
}

function woodland(f: TreeForms, kind: 'marula' | 'fever', rand: () => number, variant: number, tips: Vec[]) {
  const fever = kind === 'fever'
  const bark = fever ? 0xcaca76 : 0x69402c
  const fork: Vec = [0.17, fever ? 2.54 : 1.95, -0.13]
  lowFoliage(f, kind, variant, fork, bark)
  const radius = fever ? 0.24 : 0.42
  f.loft(
    [
      [0, -0.39, 0, radius * 1.82],
      [0, 0.5, 0, radius * 1.19],
      [0.04, 1.22, -0.15, radius],
      [...fork, radius * 0.98],
    ],
    bark,
    9,
    true,
  )
  const branches = fever ? 10 : 7
  for (let i = 0; i < branches; i++) {
    const angle = ((i + rand() * 0.33) * TAU) / branches,
      x = Math.cos(angle),
      z = Math.sin(angle)
    const r = 1 + rand() * 2.24
    const y = (fever ? 9.1 : 6.25) - r * 0.71 + rand() * 0.87
    const elbow: Vec = [x * r * 0.65, fork[1] + (y - fork[1]) * 0.35, z * r * 0.63]
    f.rod([fork[0], fork[1] - 0.15, fork[2]], elbow, radius * 0.72, radius * 0.5, bark)
    for (const side of [-1, 1]) {
      const end: Vec = [r * x + side * z * 0.66, y + rand() - 0.5, r * z - side * x * 0.66]
      f.rod(elbow, end, radius * 0.51, radius * 0.24, bark, 5)
      const size = (fever ? 0.93 : 1.65) * (0.84 + rand() * 0.52)
      const green = shade(fever ? 0xa9b63b : 0x508044, 0.66 + rand() * 0.58)
      for (let j = 0; j < 5; j++) {
        const a = (j * TAU) / 5,
          w = size * (0.52 + rand() * 0.37)
        const p: Vec = [
          end[0] + Math.cos(a) * size * 0.6,
          end[1] + rand() * 0.56,
          end[2] + Math.sin(a) * size * 0.6,
        ]
        if (j === 1) tips.push([p[0], p[1] - w * (fever ? 0.42 : 0.8), p[2]])
        if (fever) f.rod([end[0] * 0.85, end[1] - 0.85, end[2] * 0.85], p, 0.043, 0.019, bark, 4)
        f.leaves(
          p,
          [w, w * (fever ? 0.43 : 0.82), w * 0.94],
          shade(green, 0.84 + rand() * 0.42),
          0,
          w > size * 0.62,
        )
      }
      f.leaves(
        [end[0], end[1] + size * 0.39, end[2]],
        [size, size * (fever ? 0.36 : 0.9), size],
        shade(green, 1.2),
        1,
      )
    }
  }
}

// Succulent euphorbia with a woody trunk and upright, ribbed arms.
function candelabra(f: TreeForms, rand: () => number, tips: Vec[]) {
  f.loft(
    [
      [0, -0.3, 0, 0.49],
      [0.06, 1.3, 0, 0.32],
      [0, 2.4, 0, 0.245],
      [0, 4.7, 0, 0.13],
    ],
    0x68643b,
    8,
    true,
  )
  for (let i = 0; i < 20; i++) {
    const a = 2.4 * i,
      x = Math.cos(a),
      z = Math.sin(a)
    const r = 2.25 - i * 0.088,
      y = 1.89 + i * 0.127,
      top = 5.87 - r * 0.56 + rand() * 1.16
    const tint = shade(0x487847, 0.76 + rand() * 0.56)
    f.rod([0, y, 0], [r * 0.71 * x, y + 0.46, r * 0.71 * z], 0.152, 0.129, tint, 5)
    for (const side of [-1, 1]) {
      const tx = r * x + side * z * 0.176,
        tz = r * z - side * x * 0.176
      const tip = top + rand() * 0.28
      if (side === 1 && i < 12) tips.push([tx + x * 0.16, y + 0.88, tz + z * 0.16])
      f.loft(
        [
          [r * 0.71 * x, y + 0.4, r * 0.71 * z, 0.114],
          [tx, y + 0.89, tz, 0.135],
          [tx, tip - 0.57, tz, 0.144],
          [tx, tip - 0.29, tz, 0.093],
          [tx, tip - 0.16, tz, 0.117],
          [tx, tip, tz, 0.037],
        ],
        tint,
        5,
        true,
      )
      if (rand() < 0.38) f.oval([tx, tip, tz], [0.092, 0.075, 0.09], 0xffb23a, 0)
    }
  }
}
