import * as T from 'three'
import { offset, type CampSite } from '../game/camp.ts'
import { randomSeed, smooth, TAU, type Point } from '../game/math.ts'
import { ground } from '../game/terrain.ts'
import { Forms, matte, shade, type Tint, type Vec } from '../models/forms.ts'
import { faded, range } from './fade.ts'
import type { TorchFire } from './fire.ts'

const canvas = 0xe58940,
  seam = 0x9e442a,
  ivory = 0xffdfa0,
  wood = 0x603326,
  turquoise = 0x128787
const sides = [-1, 1] as const
const cloth = faded(matte, range.landscape)
const glowing = new T.MeshBasicMaterial({ vertexColors: true })
function panel(f: Forms, a: Vec, b: Vec, c: Vec, d: Vec, tint: Tint) {
  f.tri(a, b, c, tint)
  f.tri(a, c, d, tint)
}

// The reverse of the door flap is close to the eye when sitting inside.
// Run a bound edge down each fold, with a beaded cord at the tie.
function trim(f: Forms, side: number) {
  const hem: Vec[] = [
    [0, 1.91, 1.13],
    [0.34, 1.03, 1.21],
    [0.61, 0.5, 1.25],
    [0.65, -0.04, 1.31],
  ]
  for (let i = 1; i < hem.length; i++) {
    const [x, y, z] = hem[i - 1]!,
      [u, v, w] = hem[i]!
    const stitch = (t: number, depth: number): Vec => [
      side * (x + (u - x) * t + 0.01),
      y + (v - y) * t,
      z + (w - z) * t - depth,
    ]
    f.rod(stitch(0, 0.023), stitch(1, 0.023), 0.024, 0.024, seam, 6)
    for (let j = 0; j < 9; j++)
      f.rod(stitch(j / 9, 0.047), stitch((j + 0.57) / 9, 0.047), 0.004, 0.004, ivory, 4)
  }
  f.rod([side * 0.59, 0.52, 1.235], [side * 0.91, 0.565, 1.12], 0.042, 0.051, turquoise, 8)
  f.oval([side * 0.65, 0.53, 1.18], [0.063, 0.06, 0.042], 0xffb844, 1)
  f.oval([side * 0.65, 0.53, 1.144], [0.038, 0.036, 0.019], turquoise, 1)
  f.rod([side * 0.65, 0.51, 1.16], [side * 0.64, 0.34, 1.16], 0.009, 0.009, ivory, 5)
  for (let i = 0; i < 3; i++)
    f.oval([side * 0.64, 0.41 - i * 0.035, 1.16], [0.024, 0.022, 0.024], i === 1 ? turquoise : 0xffb844, 0)
  f.rod([side * 0.64, 0.33, 1.16], [side * 0.64, 0.22, 1.16], 0.015, 0.04, 0xb83f26, 7)
}

function sleepingMat(f: Forms) {
  const p = (x: number, z: number, rise = 0): Vec => [
    x,
    0.105 + rise + 0.016 * Math.cos(x * 9) + 0.009 * Math.sin(z * 11),
    z,
  ]
  const bands = [-0.88, 0.68, 0.71, 0.76, 0.79, 0.97, 1, 1.07, 1.1]
  const colors = [0x89402b, ivory, turquoise, 0xff9d46, 0x89332c, 0xff9d46, 0x106368, ivory]
  for (let i = -6; i < 6; i++) {
    const x = i * 0.16,
      end = x + 0.16,
      mid = x + 0.08
    for (let j = 0; j < colors.length; j++) {
      const a = bands[j]!,
        b = bands[j + 1]!
      panel(f, p(x, a), p(end, a), p(end, b), p(x, b), colors[j]!)
    }
    panel(f, p(x, 0.88, 0.007), p(mid, 0.8, 0.007), p(end, 0.88, 0.007), p(mid, 0.96, 0.007), ivory)
    f.rod(p(mid, 1.1), [mid, 0.021, 1.19], 0.021, 0.014, i % 2 ? turquoise : ivory, 5)
  }
  for (const z of [-0.88, 1.1]) f.rod([-0.96, 0.058, z], [0.96, 0.058, z], 0.061, 0.061, 0x883625, 8)
}

function shelter(f: Forms, light: Forms) {
  // A pegged ridge tent. The canvas sags between the end poles, and the
  // open front folds back to two ties above the door sill.
  const length = 1.13
  for (const s of sides) {
    const sheet = (u: number, z: number): Vec => {
      const slack = 1 - (z / length) ** 2
      return [
        s * (1.31 * u - 0.065 * Math.sin(u * Math.PI)),
        (1 - u) * (1.96 - 0.115 * slack) - 0.11 * Math.sin(u * Math.PI),
        z,
      ]
    }
    const bands = [0, 0.052, 0.48, 0.86, 0.89, 0.954, 1]
    const tones = [seam, canvas, 0xe89b50, ivory, turquoise, seam]
    for (let i = 0; i < 6; i++) {
      const z = length * (i / 3 - 1),
        end = z + length / 3
      for (let j = 0; j < tones.length; j++) {
        const a = bands[j]!,
          b = bands[j + 1]!
        panel(f, sheet(a, z), sheet(a, end), sheet(b, end), sheet(b, z), shade(tones[j]!, 1 - 0.08 * (i % 2)))
      }
      if (i % 2 === 0) f.rod(sheet(1, z), [s * 1.73, -0.04, z - 0.12], 0.018, 0.016, ivory, 4)
    }
    for (const z of [-length, length]) {
      f.rod([s * 1.29, -0.13, z], [-s * 0.12, 2.14, z], 0.05, 0.034, wood)
      f.rod([s * 1.6, -0.13, z], [s * 1.65, 0.18, z], 0.044, 0.034, wood)
      f.rod([s * 0.09, 1.9, z], [s * 1.63, 0.085, z], 0.017, 0.012, ivory, 4)
    }
    // Warm, dark lining behind the flap.
    const tip: Vec = [0, 1.91, length],
      base: Vec = [s * 1.3, -0.08, length],
      tie: Vec = [s * 0.78, 0.58, length + 0.13]
    f.tri(tip, base, tie, 0xbd5930, 0x793022, canvas)
    f.tri(tip, tie, [s * 0.34, 1.03, length + 0.08], 0xffcd75, 0xcb5a30, 0xf5a056)
    f.tri([s * 0.34, 1.03, length + 0.08], tie, [s * 0.61, 0.5, length + 0.12], 0xf5a056, 0xae4324, 0xe0803c)
    f.tri([s * 0.61, 0.5, length + 0.12], tie, [s * 0.65, -0.04, length + 0.18], 0xd47b42)
    f.tri(base, tie, [s * 0.65, -0.04, length + 0.18], 0xaa4931, canvas, 0xffcb71)
    f.rod([s * 0.56, 0.52, length + 0.14], [s * 0.96, 0.58, length + 0.08], 0.043, 0.038, turquoise, 6)
    f.oval([s * 0.68, 0.55, length + 0.18], [0.055, 0.055, 0.036], ivory, 0)
    f.rod([s * 0.68, 0.52, length + 0.18], [s * 0.62, 0.29, length + 0.2], 0.013, 0.018, ivory, 4)
    f.tri([0, 1.9, length + 0.05], [s * 0.54, 1.14, length + 0.06], [0, 1.32, length + 0.15], seam)
    trim(f, s)
  }
  f.tri([-1.32, -0.1, -length], [1.32, -0.1, -length], [0, 1.94, -length], 0x773321)
  f.rod([0, 1.98, -1.34], [0, 1.98, 1.43], 0.052, 0.052, wood)
  for (const z of [-length, length]) f.rod([0, 1.86, z], [0, 2.02, z], 0.084, 0.08, ivory)
  // Brass sun and the rolled sleeping bag visible through the opening.
  f.oval([0, 1.55, 1.27], [0.115, 0.115, 0.029], 0xffc15a, 1)
  f.oval([0, 1.55, 1.3], [0.071, 0.071, 0.032], turquoise, 1)
  sleepingMat(f)
  f.rod([-0.57, 0.22, -0.28], [0.49, 0.22, -0.28], 0.172, 0.172, turquoise, 10)
  for (const x of [-0.36, 0.27]) f.rod([x, 0.22, -0.28], [x + 0.055, 0.22, -0.28], 0.184, 0.184, ivory, 10)
  // A little oil lamp hanging from the projecting end of the ridge.
  f.rod([0, 1.96, 1.398], [0, 1.12, 1.398], 0.01, 0.01, wood, 4)
  f.rod([0, 1.1, 1.398], [0, 1.2, 1.398], 0.12, 0.035, 0x553832, 8)
  f.rod([0, 0.91, 1.398], [0, 0.95, 1.398], 0.105, 0.105, 0x553832, 8)
  light.rod([0, 0.95, 1.398], [0, 1.1, 1.398], 0.083, 0.076, shade(0xffbf55, 3.8), 8)
  for (const y of [0.945, 1.1]) f.rod([0, y, 1.398], [0, y + 0.014, 1.398], 0.109, 0.106, 0xf2ab4b, 8)
  f.oval([0, 0.91, 1.398], [0.064, 0.035, 0.064], 0xad602c, 1)
  for (const s of sides) f.rod([s * 0.087, 0.93, 1.398], [s * 0.087, 1.11, 1.398], 0.012, 0.012, wood, 4)
}

function blanket(f: Forms) {
  // Woven stripes with a diamond border and short alternating tassels.
  const width = 0.83
  const p = (x: number, z: number): Vec => [
    x,
    0.053 + 0.015 * Math.cos(x * 7 + z * 2) + 0.012 * Math.sin(10 * z),
    z * 1.1,
  ]
  const edges = [0, 0.36, 0.68, 1, 1.035, 1.145, 1.18, 1.27, 1.32]
  const colors = [turquoise, 0x107879, turquoise, ivory, 0xb03d2e, ivory, 0x0b555e, 0xd86032]
  for (const s of sides) {
    for (let j = 0; j < 16; j++) {
      const x = width * (j / 8 - 1),
        end = x + width / 8
      for (let i = 0; i < colors.length; i++) {
        const a = edges[i]! * s,
          b = edges[i + 1]! * s
        panel(f, p(x, a), p(end, a), p(end, b), p(x, b), colors[i]!)
      }
      f.rod(
        p(x, 1.31 * s),
        p(x + 0.018, (1.39 + 0.03 * (j % 2)) * s),
        0.017,
        0.012,
        j % 2 ? ivory : 0xff9f40,
        4,
      )
      if (j % 2 === 0) {
        const diamond = (u: number, z: number): Vec => [x + width / 8 + u, 0.092, z * s * 1.1]
        panel(f, diamond(-0.076, 1.09), diamond(0, 1.04), diamond(0.076, 1.09), diamond(0, 1.14), 0xffbd53)
      }
    }
    for (let i = 0; i < 16; i++) {
      const z = i * 0.1625 - 1.3
      f.rod(p(s * width, z), p(s * width, z + 0.1625), 0.024, 0.024, ivory, 5)
    }
  }
}

function hearth(f: Forms, light: Forms) {
  const rand = randomSeed(498)
  f.oval([0, 0.004, 0], [0.67, 0.054, 0.66], 0x432725, 1)
  for (let i = 0; i < 13; i++) {
    const a = (TAU * i) / 13
    f.oval(
      [Math.cos(a) * 0.59, 0.074, Math.sin(a) * 0.59],
      [0.135 + rand() * 0.035, 0.105 + rand() * 0.086, 0.16 + rand() * 0.057],
      shade(0x796461, 0.62 + rand() * 0.7),
      0,
      [rand() * 0.5, -a, rand() * 0.5],
    )
  }
  for (let i = 0; i < 7; i++) {
    const a = (TAU * i) / 7,
      c = Math.cos(a),
      s = Math.sin(a)
    const end: Vec = [c * 0.47, 0.115, s * 0.47]
    f.rod(end, [c * 0.11, 0.25 + rand() * 0.16, s * 0.12], 0.084, 0.06, 0x56291b, 7)
    f.rod(end, [c * 0.49, 0.105, s * 0.49], 0.059, 0.063, 0xd58b4f, 7)
    light.oval([c * 0.28, 0.15, s * 0.28], [0.09, 0.043, 0.074], shade(0xff3f0b, 2.8), 0)
  }
}

// Bake local ground variation once at setup. Pegs, rug and fire ring
// follow the slope while the ridge and lantern remain level.
export class Campsite {
  private root = new T.Group()
  private current?: CampSite
  private burners: ReturnType<TorchFire['add']>[] = []
  private readonly fire: TorchFire
  constructor(scene: T.Scene, fire: TorchFire) {
    this.root.name = 'Camp'
    scene.add(this.root)
    this.fire = fire
  }
  update(site: CampSite | undefined, x: number, z: number) {
    this.root.visible = !!site && Math.hypot(site.x - x, site.z - z) < range.landscape[1] + 6
    if (site === this.current) return
    this.current = site
    for (const burner of this.burners) this.fire.remove(burner)
    this.burners.length = 0
    for (const child of this.root.children) if (child instanceof T.Mesh) child.geometry.dispose()
    this.root.clear()
    if (!site) return
    this.build(site.tent, site.tent.yaw, shelter)
    this.build(site.bed, site.bed.yaw, blanket)
    this.build(site, site.yaw, hearth)
    const y = ground(site.x, site.z)
    for (const dx of [-0.155, 0.155]) {
      const p = offset(site, site.yaw, dx, 0)
      this.burners.push(this.fire.add(p.x, y + 0.26, p.z, 5.4))
    }
  }
  private build(origin: Point, yaw: number, draw: (f: Forms, light: Forms) => void) {
    const f = new Forms(),
      light = new Forms()
    draw(f, light)
    const base = ground(origin.x, origin.z)
    for (const form of [f, light]) {
      if (!form.count) continue
      const mesh = form.build(this.root, form === light ? glowing : cloth, form !== light)
      mesh.position.set(origin.x, base, origin.z)
      mesh.rotation.y = yaw
      const pos = mesh.geometry.getAttribute('position')
      for (let i = 0; i < pos.count; i++) {
        const p = offset(origin, yaw, pos.getX(i), pos.getZ(i))
        const y = pos.getY(i)
        pos.setY(i, y + (ground(p.x, p.z) - base) * smooth(1.35, 0.2, y))
      }
      mesh.geometry.computeVertexNormals()
    }
  }
}
