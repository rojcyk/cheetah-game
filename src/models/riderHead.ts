import { BufferAttribute, Mesh, type Group } from 'three'
import { mix, smooth, TAU } from '../game/math.ts'
import { color, joint, matte, type Vec } from './forms.ts'
import { Hair } from './hair.ts'
import { Sculpt, sides } from './sculpt.ts'

// Height, width, depth and setback, from the chin up to the hairline.
const face = [
  [-0.198, 0.021, 0.036, -0.084],
  [-0.189, 0.063, 0.083, -0.067],
  [-0.166, 0.107, 0.127, -0.041],
  [-0.13, 0.153, 0.163, -0.021],
  [-0.094, 0.18, 0.183, -0.009],
  [-0.067, 0.193, 0.192, -0.003],
  [-0.038, 0.199, 0.197, 0.002],
  [0.01, 0.2, 0.201, 0.006],
  [0.065, 0.201, 0.208, 0.01],
  [0.126, 0.194, 0.202, 0.01],
  [0.188, 0.155, 0.162, 0.008],
] as const

// The features follow the curve of the cheeks, including in profile.
function surface(x: number, y: number) {
  const i = face.findIndex(([height]) => height >= y)
  const a = face[i - 1]!,
    b = face[i]!
  const t = (y - a[0]) / (b[0] - a[0])
  const width = mix(a[1], b[1], t)
  return mix(a[3], b[3], t) - mix(a[2], b[2], t) * Math.sqrt(Math.max(0, 1 - (x / width) ** 2))
}

export function cheeks(f: Sculpt, skin = 0xffcb9e, browColor = 0x923219) {
  f.profile(
    face.map(([y, w, d, z]) => [0, y, z, w, d, skin]),
    36,
    true,
  )
  const end = f.count
  const merchant = skin !== 0xffcb9e
  f.profile(
    [
      [0, -0.091, -0.19, 0.009, 0.006, merchant ? 0x814031 : 0xd97556],
      [0, -0.077, -0.195, 0.014, 0.014, merchant ? 0xb05d39 : 0xffbd92],
      [0, -0.067, -0.195, 0.012, 0.014, merchant ? 0xd88653 : 0xffcfa3],
      [0, -0.042, -0.19, 0.01, 0.006, merchant ? 0xbd6947 : 0xffc897],
    ],
    8,
    true,
  )
  const lip: Parameters<Sculpt['sweep']>[0] = []
  for (let i = -4; i <= 4; i++) {
    const x = i * 0.0105,
      y = -0.125 + 0.00062 * i * i
    lip.push([x, y, surface(x, y) - 0.002, 0.0036 - 0.00016 * i * i, merchant ? 0x58162b : 0x8c362b])
  }
  f.sweep(lip, 5)
  for (const s of sides) {
    f.oval([s * 0.198, -0.05, 0.006], [0.035, 0.051, 0.035], merchant ? 0x93492e : 0xffb27f)
    f.oval([s * 0.216, -0.047, -0.013], [0.016, 0.031, 0.013], merchant ? 0x682b28 : 0xda7858)
    const brow: Parameters<Sculpt['sweep']>[0] = []
    for (let i = -4; i <= 4; i++) {
      const x = s * (0.088 + i * 0.012),
        y = 0.059 - 0.00078 * (i + 0.33) ** 2
      brow.push([x, y, surface(x, y) - 0.003, 0.0055 - 0.00021 * i * i, browColor])
    }
    f.sweep(brow, 5)
    if (merchant) continue
    for (const [x, y, r] of [
      [0.078, -0.069, 0.003],
      [0.094, -0.078, 0.0036],
      [0.107, -0.063, 0.004],
      [0.129, -0.073, 0.0032],
      [0.139, -0.058, 0.0027],
    ] as const)
      f.oval([x * s, y, surface(x, y) - 0.001], [r, r, r], 0xc56340, 0)
  }
  return end
}

export function eyes(parent: Group) {
  const f = new Sculpt()
  const lash = 0x391724
  for (const s of sides) {
    const point = (u: number, v: number, depth: number): Vec => {
      const x = s * (0.086 + 0.051 * u),
        y = -0.009 + 0.041 * v + 0.003 * u
      return [x, y, surface(x, y) - depth]
    }
    // Cream sclera, a narrow lower rim and a heavier swept upper lash.
    const contour = [
      [-1, -0.16],
      [-0.91, 0.37],
      [-0.59, 0.78],
      [-0.14, 0.96],
      [0.32, 0.93],
      [0.73, 0.69],
      [0.96, 0.29],
      [0.96, -0.16],
      [0.73, -0.53],
      [0.33, -0.77],
      [-0.21, -0.8],
      [-0.64, -0.59],
    ] as const
    f.fan(
      point(0, 0, 0.005),
      contour.map(([x, y]) => point(x, y, 0.003)),
      0xfffdf5,
      0xffead8,
    )
    const iris = (u: number, v: number, rx: number, ry: number, d: number, top: number, bottom = top) => {
      const rim = Array.from({ length: 20 }, (_, i) => {
        const angle = (i * TAU) / 20
        return {
          p: point(u + rx * Math.cos(angle), v + ry * Math.sin(angle), d),
          tint: color(top).lerp(color(bottom), smooth(0.2, -0.95, Math.sin(angle))),
        }
      })
      for (let i = 0; i < rim.length; i++) {
        const a = rim[i]!,
          b = rim[(i + 1) % rim.length]!
        f.tri(point(u, v, d + 0.0006), a.p, b.p, top, a.tint, b.tint)
      }
    }
    iris(-0.074, 0.095, 0.64, 0.895, 0.006, 0x21182a, 0x085147)
    iris(-0.074, 0.09, 0.55, 0.8, 0.008, 0x104347, 0x6fff98)
    iris(-0.07, 0.23, 0.336, 0.581, 0.0095, 0x0d1021, 0x123734)
    iris(-0.07 + 0.237 * s, 0.5, 0.153, 0.197, 0.011, 0xffffff)
    iris(-0.07 - 0.25 * s, -0.319, 0.072, 0.089, 0.011, 0xebffe7)
    f.strip(
      contour
        .slice(0, 8)
        .map(([x, y], i) => [
          point(x, y - 0.05, 0.012),
          point(x + 0.055 * x, y + [0, 0.07, 0.14, 0.19, 0.205, 0.185, 0.09, -0.04][i]!, 0.012),
        ]),
      lash,
    )
    f.tri(point(0.67, 0.665, 0.012), point(1.25, 0.78, 0.012), point(0.96, 0.18, 0.012), lash)
    f.tri(point(0.93, 0.34, 0.012), point(1.18, 0.377, 0.012), point(0.97, 0.03, 0.012), lash)
    f.strip(
      contour
        .slice(7)
        .map(([x, y], i) => [point(x, y, 0.006), point(x + 0.025, y - 0.067 + 0.013 * i, 0.006)]),
      0x6d2e26,
    )
  }
  // Fold each eye down onto an arced lid. Build the closed shape only once.
  const geometry = f.geometry(),
    p = geometry.getAttribute('position')
  const closed = new BufferAttribute(new Float32Array(p.count * 3), 3)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      u = (Math.abs(x) - 0.086) / 0.051
    const z = surface(x, y) - p.getZ(i)
    const lid = -0.03 + 0.009 * u * u
    closed.setXYZ(i, x, lid + (z > 0.0115 ? 0.007 * (y / 0.041) : 0), surface(x, lid) - z)
  }
  geometry.morphAttributes.position = [closed]
  const mesh = new Mesh(geometry, matte)
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

export function makeHead(parent: Group) {
  const head = joint(parent, 0, 0.618, -0.02)
  const f = new Sculpt()
  const end = cheeks(f)
  const hair = new Hair()
  hair.style(f, head)
  const mesh = f.build(head)
  const { position, color: tones } = mesh.geometry.attributes
  const blush = color(0xff8664)
  for (let i = 0; i < end; i++) {
    const x = Math.abs(position!.getX(i)),
      y = position!.getY(i)
    const flush = Math.exp(-(((x - 0.119) / 0.055) ** 2 + ((y + 0.075) / 0.035) ** 2))
    const tint = color(0xffcca2).lerp(blush, flush * 0.83)
    tones!.setXYZ(i, tint.r, tint.g, tint.b)
  }
  return { head, hair, eyes: eyes(head) }
}
