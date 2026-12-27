import { Bone, type Group } from 'three'
import { clamp, mix, smooth, TAU } from '../game/math.ts'
import { color, joint, matte, shade, type Forms, type Vec } from './forms.ts'
import { rig, Sculpt, sides, weights } from './sculpt.ts'

// A flattened, tapered lock. The highlight travels along its curved ridge.
type Section = [x: number, y: number, z: number, width: number, depth: number]
function lock(f: Sculpt, path: Section[], angle: number, base: number, streak = 0) {
  const c = Math.cos(angle),
    s = Math.sin(angle)
  const rings = path.map(([x, y, z, w, d], i) => {
    const tint = color(base).lerp(color(0xffad31), i === path.length - 1 ? 0.72 : i === 2 ? 0.18 : 0)
    return Array.from({ length: 10 }, (_, k) => {
      const a = (TAU * k) / 10,
        u = w * Math.cos(a),
        v = d * Math.sin(a)
      const point: Vec = [x + c * u + s * v, y, z + s * u - c * v]
      const light = (k === 3 ? 1.45 : k === 2 ? 1 : k === 4 ? 0.81 : 0.59) * (i === 0 ? 0.67 : 1)
      return { point, tint: shade(tint, light) }
    })
  })
  for (let i = 1; i < path.length; i++) {
    for (let k = 0; k < 10; k++) {
      const j = (k + 1) % 10
      const a = rings[i - 1]![k]!,
        b = rings[i - 1]![j]!,
        c = rings[i]![k]!,
        d = rings[i]![j]!
      f.tri(a.point, c.point, b.point, a.tint, c.tint, b.tint)
      f.tri(b.point, c.point, d.point, b.tint, c.tint, d.tint)
    }
  }
  if (streak) {
    // A slim copper reflection, tapered at both ends on the same skin weights.
    const start = streak === 1 ? 2 : 4
    const stripe = rings.slice(start, start + 7)
    f.strip(
      stripe.map((ring, i) => {
        const a = ring[2]!.point,
          b = ring[3]!.point
        const u = 0.22 + 0.05 * i
        const width = 0.24 * Math.sin((Math.PI * i) / (stripe.length - 1))
        const point = (t: number): Vec => [
          mix(a[0], b[0], t) + s * 0.002,
          a[1],
          mix(a[2], b[2], t) - c * 0.002,
        ]
        return [point(u), point(u + width)]
      }),
      base,
      0xffac37,
    )
  }
}

// Each lock has a pinned root, a flexible middle and a lighter tip. Split
// the motion across three bones so a gust bends it without stretching it.
export class Hair {
  private readonly bones = [new Bone()]
  private readonly locks: { start: number; index: number; length: number }[] = []
  private previous = 0
  private height = 0
  private back = 0
  private side = 0
  private backSpeed = 0
  private sideSpeed = 0

  style(f: Sculpt, head: Group) {
    // Fringe and temple pieces move with the face so the eyes stay clear.
    f.profile(
      [
        [0, -0.186, 0.097, 0.142, 0.125, 0x972310],
        [0, -0.135, 0.083, 0.194, 0.137, 0xaa2c11],
        [0, -0.063, 0.078, 0.221, 0.162, 0xc33610],
        [0, 0.068, 0.063, 0.234, 0.18, 0xed5711],
        [0, 0.15, 0.03, 0.225, 0.208, 0xeb4c0c],
        [0, 0.195, 0.024, 0.195, 0.198, 0xbe360c],
      ],
      22,
      true,
    )
    for (const s of sides) {
      const offset = s < 0 ? 0.021 : 0
      lock(
        f,
        [
          [s * 0.145, 0.178, -0.114, 0.08, 0.063],
          [s * 0.178, 0.092, -0.105, 0.056, 0.075],
          [s * 0.187, 0.026, -0.095, 0.042, 0.063],
          [s * 0.178, -0.064, -0.09, 0.033, 0.053],
          [s * 0.169, -0.126, -0.094, 0.022, 0.035],
          [s * 0.18, -0.163 - offset, -0.116, 0.012, 0.02],
          [s * 0.192, -0.196 - offset, -0.13, 0.001, 0.002],
        ],
        -0.58 * s,
        0xf55c12,
      )
      lock(
        f,
        [
          [s * 0.157, 0.157, -0.062, 0.056, 0.05],
          [s * 0.21, 0.055, -0.018, 0.032, 0.051],
          [s * 0.219, -0.019, 0.008, 0.017, 0.041],
          [s * 0.209, -0.066, 0.046, 0.001, 0.003],
        ],
        -0.84 * s,
        0xfa6913,
      )
    }
    lock(
      f,
      [
        [0.055, 0.196, -0.154, 0.083, 0.05],
        [0.082, 0.149, -0.169, 0.087, 0.049],
        [0.116, 0.092, -0.156, 0.067, 0.041],
        [0.133, 0.056, -0.147, 0.044, 0.035],
        [0.131, 0.02, -0.16, 0.002, 0.003],
      ],
      -0.6,
      0xff7218,
    )
    lock(
      f,
      [
        [-0.013, 0.185, -0.169, 0.105, 0.05],
        [-0.03, 0.15, -0.183, 0.111, 0.055],
        [-0.072, 0.105, -0.188, 0.085, 0.044],
        [-0.121, 0.072, -0.172, 0.057, 0.032],
        [-0.161, 0.049, -0.15, 0.027, 0.02],
        [-0.193, 0.046, -0.122, 0.001, 0.002],
      ],
      0.44,
      0xff7013,
    )
    lock(
      f,
      [
        [0.046, 0.175, -0.217, 0.035, 0.025],
        [0.009, 0.125, -0.228, 0.043, 0.022],
        [-0.034, 0.087, -0.228, 0.029, 0.017],
        [-0.075, 0.061, -0.212, 0.003, 0.002],
      ],
      0.29,
      0xff8118,
    )

    const h = new Sculpt()
    // Stagger the longer underlayer and the lighter, shorter outer locks.
    for (let layer = 0; layer <= 1; layer++) {
      const n = layer ? 7 : 8
      for (let i = 0; i < n; i++) {
        const u = (2 * i + 1 - n) / (n - 1),
          x = u * (layer ? 0.184 : 0.204)
        const z = 0.105 - 0.084 * u * u + 0.063 * layer + 0.011 * Math.sin(i * 2.41)
        const bend = 0.022 * Math.sin(i * 2.7 + layer) + 0.019 - 0.005 * u
        const wave = 0.023 * Math.cos(i * 1.56 + layer * 2.4)
        const l = 0.667 - 0.119 * u * u - 0.114 * layer + 0.048 * Math.sin(2 * i + layer * 7)
        const tint = (layer ? [0xe2420e, 0xff6214, 0xf6530c] : [0xbc300e, 0xcf330e, 0xe3490e])[i % 3]!
        this.lock(h.count, x, z, l)
        lock(
          h,
          [
            [x * 0.79, 0.135, z - 0.083, 0.071, 0.042],
            [x * 0.97, 0.073, z - 0.037, 0.08, 0.063],
            [x * 1.03 + 0.013, -0.012, z - 0.003, 0.083, 0.073],
            [x * 1.02 + 0.006, -0.078, z + 0.021, 0.081, 0.072],
            [x * 0.982 - 0.013 + wave * 0.5, -l * 0.32, z + 0.042, 0.076, 0.064],
            [x * 0.965 - 0.021 + wave, -l * 0.47, z + 0.052, 0.073, 0.06],
            [x * 0.93 - 0.017 + wave * 0.78, -l * 0.58, z + 0.057 + wave * 0.22, 0.071, 0.059],
            [x * 0.908 + 0.4 * bend + wave * 0.31, -l * 0.698, z + 0.06 + wave * 0.6, 0.063, 0.05],
            [x * 0.9 + bend, -l * 0.797, z + 0.068 + wave, 0.053, 0.041],
            [x * 0.855 + bend * 1.16, -l * 0.888, z + 0.074 + wave, 0.038, 0.029],
            [x * 0.78 + bend * 0.94, -l * 0.962, z + 0.093 + wave * 0.67, 0.016, 0.014],
            [x * 0.71 + bend * 0.19, -l, z + 0.119, 0.001, 0.002],
          ],
          Math.PI - u * 0.81,
          tint,
          layer ? (i % 2) + 1 : 0,
        )
      }
    }
    this.bind(h, joint(head, 0, 0.039, 0.078))
  }
  private lock(start: number, x: number, z: number, length: number) {
    const index = this.bones.length
    this.locks.push({ start, index, length })
    const root = new Bone(),
      middle = new Bone(),
      end = new Bone()
    root.position.set(x, -0.085, z + 0.052)
    middle.position.set(0, -0.154, 0.038)
    end.position.set(0, -length * 0.68 + 0.239, 0.061)
    this.bones[0]!.add(root)
    root.add(middle)
    middle.add(end)
    this.bones.push(root, middle, end)
  }
  private bind(forms: Forms, parent: Group) {
    let lock = -1
    const g = weights(forms.geometry(), (i, y) => {
      if (i === this.locks[lock + 1]?.start) lock++
      if (lock < 0) return [0]
      const { index, length } = this.locks[lock]!
      const d = -y
      if (d < 0.16) return [0, index, smooth(0.018, 0.16, d)]
      if (d < 0.31) return [index, index + 1, smooth(0.16, 0.31, d)]
      return [index + 1, index + 2, smooth(0.31, length * 0.87, d)]
    })
    rig(parent, g, matte, this.bones)
  }

  update(
    t: number,
    yaw: number,
    speed: number,
    steering: number,
    height: number,
    wind: number,
    stride: number,
    walking: number,
    leap: number,
  ) {
    const dt = clamp(t - this.previous, 0, 0.1)
    if (!dt) return
    const vertical = this.previous ? clamp((height - this.height) / dt, -7, 7) : 0
    this.height = height
    this.previous = t
    // Wind travels along the same world direction as the rain and grass.
    const sideWind = wind * (7 * Math.cos(yaw) + 2 * Math.sin(yaw))
    const tailWind = wind * (7 * Math.sin(yaw) - 2 * Math.cos(yaw))
    const run = smooth(0, 16, speed)
    const pace = walking * smooth(0, 5.2, speed)
    // When the rider folds over the neck, guide the roots back over her
    // shoulders. The ends still trail the change in vertical speed.
    const sweep = pace + leap
    const lift = clamp(
      0.045 + 0.38 * pace + 0.31 * leap + Math.atan((speed + tailWind) * 0.073) - vertical * 0.043,
      0,
      1.08,
    )
    const sway = clamp(sideWind * 0.095 - steering * (run * 0.53 + pace * 0.26), -0.87, 0.87)
    for (let left = dt; left > 0; left -= 1 / 120) {
      const step = Math.min(left, 1 / 120)
      this.backSpeed += ((lift - this.back) * 134 - 14 * this.backSpeed) * step
      this.sideSpeed += ((sway - this.side) * 103 - 12 * this.sideSpeed) * step
      this.back += this.backSpeed * step
      this.side += this.sideSpeed * step
    }
    const force = 0.02 + 0.082 * wind + 0.084 * run
    for (const [i, { index }] of this.locks.entries()) {
      for (let j = 0; j < 3; j++) {
        const bone = this.bones[index + j]!
        const phase = i * 0.58 - j * 0.94
        const weight = j === 0 ? 0.42 + sweep * 0.26 : j === 1 ? 0.35 - sweep * 0.12 : 0.23 - sweep * 0.14
        const flutter = force * (0.23 + 0.4 * j)
        const wave = Math.sin(t * (3.4 + wind * 3 + run * 5) + phase)
        const bounce = Math.sin(stride - 0.8 * j + 0.18 * i) * run * 0.07 * (1 - leap)
        bone.rotation.x =
          -weight * (this.back - j * 0.027 * this.backSpeed) +
          flutter * wave +
          bounce +
          pace * 0.074 * Math.sin(2 * stride - 0.85 * j + 0.09 * i)
        bone.rotation.z =
          weight * (this.side - j * 0.032 * this.sideSpeed) +
          flutter * Math.sin(t * 5.7 + phase) +
          walking * (0.036 + 0.045 * pace) * Math.sin(stride - 0.76 * j + 0.095 * i)
      }
    }
  }
}
