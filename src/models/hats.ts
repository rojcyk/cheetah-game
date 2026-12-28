import { TAU } from '../game/math.ts'
import type { Look } from '../game/wardrobe.ts'
import { shade, type Vec } from './forms.ts'
import { Sculpt, sides } from './sculpt.ts'

function rancher(f: Sculpt) {
  // Gently curled felt, bound at the edge with a lighter strip of leather.
  const brim = (a: number, r: number, below: number): Vec => {
    const x = Math.cos(a),
      z = Math.sin(a)
    return [0.412 * r * x, 0.182 + r * r * (0.101 * x ** 4 - 0.026 * z * z) - below, 0.367 * r * z]
  }
  const band = 0x48212a,
    gold = 0xffc65b
  for (let i = 0; i < 40; i++) {
    const a = (TAU * i) / 40,
      b = (TAU * (i + 1)) / 40
    const row = (r: number, h: number): [Vec, Vec] => [brim(a, r, h), brim(b, r, h)]
    f.strip([row(0.45, 0), row(0.78, 0), row(0.984, 0)], 0xbe6325)
    f.strip([row(0.984, 0), row(1, 0.003), row(1, 0.014), row(0.982, 0.018)], 0xffb052)
    f.strip([row(0.982, 0.018), row(0.78, 0.018), row(0.45, 0.018)], 0x97411c)
  }
  f.profile(
    [
      [0, 0.162, 0, 0.228, 0.226, 0x84401e],
      [0, 0.216, 0, 0.236, 0.241, 0x9e4221],
      [0, 0.31, 0.012, 0.213, 0.217, 0xbf612a],
      [0, 0.353, 0.015, 0.201, 0.204, 0xde8136],
      [0, 0.377, 0.018, 0.166, 0.178, 0xda7431],
      [0, 0.372, 0.018, 0.127, 0.144, 0xa74823],
    ],
    24,
    true,
  )
  f.profile(
    [
      [0, 0.187, 0, 0.25, 0.255, band],
      [0, 0.195, 0, 0.248, 0.253, 0x733125],
      [0, 0.2, 0, 0.246, 0.251, band],
      [0, 0.249, 0, 0.236, 0.243, band],
      [0, 0.253, 0, 0.235, 0.242, 0xb85d2c],
    ],
    24,
    true,
  )
  for (const s of sides) {
    for (let i = 0; i < 5; i++) {
      const a = i * 0.584 + 0.405
      f.oval([s * 0.239 * Math.sin(a), 0.22, 0.246 * Math.cos(a)], [0.012, 0.013, 0.012], gold, 0)
    }
    f.oval([0, 0.222, s * 0.245], [0.045, 0.046, 0.014], gold)
    f.oval([0, 0.222, s * 0.255], [0.031, 0.031, 0.012], 0x18b9ad)
    f.oval([0.009, 0.231, s * 0.266], [0.008, 0.007, 0.003], shade(0xd0ffff, 1.35), 0)
  }
}

const gold = 0xffc553,
  cream = 0xffedb5
const fabric = {
  cap: [0x197e94, 0x10385d, 0x69e4cd],
  straw: [0xffce65, 0xbc3932, 0xffefb5],
  beret: [0xd52e53, 0x762038, 0xff8395],
  safari: [0xd8ae6d, 0x465841, 0xffdf97],
  plume: [0x12575e, 0x142444, 0x45d2bd],
  velvet: [0x45247d, 0x251538, 0xc07ded],
  crown: [0x6a244d, 0xeb8b29, gold],
  bloom: [0x438052, 0x184748, 0xa9d543],
  lynx: [0xff9234, 0x6d3031, 0xffce70],
} as const

function flower(f: Sculpt, x: number, y: number, z: number, angle: number, tint: number) {
  const pos = (u: number, v: number, d: number): Vec => [
    x + Math.cos(angle) * u + Math.sin(angle) * d,
    y + v,
    z + Math.sin(angle) * u - Math.cos(angle) * d,
  ]
  for (let i = 0; i < 6; i++) {
    const a = (TAU * i) / 6
    f.oval(pos(0.044 * Math.cos(a), 0.044 * Math.sin(a), 0), [0.041, 0.029, 0.016], tint, 0, [0, -angle, a])
  }
  f.oval(pos(0, 0, 0.022), [0.032, 0.032, 0.02], gold, 1, [0, -angle, 0])
}

export function hat(id: Look['hat']) {
  const f = new Sculpt()
  if (id === 'rancher') {
    rancher(f)
    return f
  }
  const [base, band, edge] = fabric[id]
  const beret = id === 'beret',
    tall = id === 'velvet'
  const brim = id === 'straw' ? 0.457 : id === 'safari' ? 0.328 : id === 'plume' ? 0.38 : tall ? 0.34 : 0
  if (brim) {
    // Radial fluting on the straw, swept sides on the kingfisher.
    function at(a: number, r: number, drop = 0): Vec {
      const curve =
        id === 'plume'
          ? 0.115 * Math.cos(a) ** 4
          : id === 'safari'
            ? -0.062
            : -0.031 + 0.015 * Math.sin(a * 3)
      return [r * brim * Math.cos(a), 0.196 + curve * r * r - drop, r * brim * 0.95 * Math.sin(a)]
    }
    for (let i = 0; i < 40; i++) {
      const row = (r: number, h = 0): [Vec, Vec] => [at((TAU * i) / 40, r, h), at((TAU * (i + 1)) / 40, r, h)]
      f.strip([row(0.47), row(0.77), row(0.96)], i % 2 && id === 'straw' ? edge : base, base)
      f.strip([row(0.96), row(1), row(1, 0.018), row(0.96, 0.021)], tall || id === 'plume' ? gold : edge)
      f.strip([row(0.96, 0.021), row(0.73, 0.021), row(0.47, 0.021)], shade(base, 0.63))
    }
  }
  const top = tall ? 0.5 : beret ? 0.338 : 0.376
  const spread = tall ? 0.263 : beret ? 0.32 : 0.208
  f.profile(
    [
      [0, 0.143, 0.01, 0.242, 0.247, band],
      [0, 0.198, 0.01, 0.255, 0.25, base],
      [beret ? 0.028 : 0, 0.262, 0.01, beret ? 0.327 : 0.247, beret ? 0.29 : 0.247, base],
      [beret ? 0.056 : 0, top - 0.045, 0.01, spread, spread * 0.98, base],
      [
        beret ? 0.064 : 0,
        top,
        0.01,
        spread * (tall ? 0.96 : 0.61),
        spread * (tall ? 0.96 : 0.61),
        shade(base, 1.34),
      ],
      [beret ? 0.065 : 0, top + 0.012, 0.01, 0.058, 0.063, base],
    ],
    24,
    true,
  )
  const h = brim ? 0.196 : 0.15
  f.profile(
    [
      [0, h, 0.01, 0.263, 0.259, edge],
      [0, h + 0.012, 0.01, 0.266, 0.262, band],
      [0, h + 0.059, 0.01, 0.263, 0.258, band],
      [0, h + 0.068, 0.01, 0.262, 0.257, id === 'velvet' || id === 'plume' ? gold : edge],
    ],
    24,
    true,
  )
  switch (id) {
    case 'cap':
      f.oval([0, 0.148, -0.222], [0.227, 0.019, 0.177], band, 2, [0.13, 0, 0])
      f.oval([0, 0.155, -0.22], [0.223, 0.022, 0.17], base, 2, [0.13, 0, 0])
      f.oval([0, 0.39, 0.01], [0.039, 0.02, 0.039], edge)
      f.oval([0, 0.25, -0.237], [0.056, 0.054, 0.018], cream)
      f.oval([0, 0.25, -0.25], [0.032, 0.03, 0.012], base, 0)
      break
    case 'beret':
      f.oval([0.068, 0.357, 0], [0.041, 0.027, 0.039], band)
      flower(f, 0.176, 0.234, -0.201, 0.72, cream)
      break
    case 'straw':
      for (const s of sides)
        f.oval([s * 0.07, 0.236, 0.274], [0.095, 0.055, 0.036], band, 1, [0, 0, s * 0.45])
      f.oval([0, 0.235, 0.293], [0.042, 0.044, 0.033], 0xee483a)
      flower(f, 0.197, 0.245, -0.164, 0.85, cream)
      break
    case 'safari':
      for (const s of sides) {
        f.rod([0, 0.422, 0], [s * 0.269, 0.212, 0], 0.014, 0.016, edge)
        f.oval([s * 0.26, 0.223, 0], [0.021, 0.031, 0.034], gold)
      }
      f.oval([0, 0.396, 0], [0.06, 0.029, 0.06], band)
      break
    case 'plume':
      for (const s of sides) {
        f.oval([s * 0.257, 0.288, -0.025], [0.03, 0.12, 0.038], gold, 1, [0.65, 0, -s * 0.28])
        f.oval([s * 0.27, 0.365, 0.035], [0.043, 0.194, 0.058], edge, 1, [0.61, 0, -s * 0.29])
        f.oval([s * 0.29, 0.35, 0.1], [0.028, 0.138, 0.047], 0x277cb5, 1, [1.06, 0, -s * 0.45])
      }
      break
    case 'velvet':
    case 'crown':
      for (let i = 0; i < 12; i++) {
        const a = (i * TAU) / 12
        const point = (angle: number, y: number, r: number): Vec => [
          r * Math.sin(angle),
          y,
          -r * Math.cos(angle),
        ]
        const peak = id === 'crown' ? (i % 2 ? 0.42 : 0.5) : 0.351
        f.fan(
          point(a, 0.286, 0.277),
          [
            point(a - 0.26, 0.25, 0.258),
            point(a, peak, 0.28),
            point(a + 0.26, 0.25, 0.258),
            point(a, 0.197, 0.27),
          ],
          cream,
          gold,
        )
        f.oval(point(a, 0.285, 0.28), [0.027, 0.04, 0.027], id === 'crown' ? 0x0ccbba : edge, 0)
        if (id === 'crown') f.oval(point(a, peak, 0.28), [0.02, 0.024, 0.02], cream)
      }
      break
    case 'lynx':
      for (const s of sides) {
        f.profile(
          [
            [s * 0.154, 0.283, 0.01, 0.116, 0.112, base],
            [s * 0.201, 0.41, 0.018, 0.074, 0.061, base],
            [s * 0.238, 0.488, 0.018, 0.038, 0.033, band],
            [s * 0.277, 0.564, 0.015, 0.006, 0.009, band],
          ],
          8,
          true,
        )
        f.tri(
          [s * 0.116, 0.333, -0.087],
          [s * 0.228, 0.449, -0.032],
          [s * 0.24, 0.345, -0.076],
          0xffb79a,
          cream,
          cream,
        )
        for (let i = 0; i < 3; i++)
          f.oval(
            [s * (0.047 + i * 0.043), 0.317 - 0.018 * i, -0.192 + i * 0.003],
            [0.015, 0.022, 0.017],
            band,
            0,
          )
      }
      break
    case 'bloom':
      for (let i = 0; i < 12; i++) {
        const a = (i * TAU) / 12
        const x = Math.sin(a),
          z = -Math.cos(a)
        f.oval([0.23 * x, 0.284, 0.23 * z], [0.04, 0.082, 0.038], edge, 0, [0, -a, 0.58])
        flower(
          f,
          0.264 * x,
          0.21 + 0.014 * Math.sin(i * 3),
          0.264 * z,
          a,
          [0xff5366, cream, 0xff963a][i % 3]!,
        )
      }
      break
  }
  return f
}
