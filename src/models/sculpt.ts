import * as T from 'three'
import { TAU } from '../game/math.ts'
import { Forms, shade, type Tint, type Vec } from './forms.ts'

export const ink = 0x251a24,
  ivory = 0xffe6bc
export const sides = [-1, 1] as const
// A cross-section is a centre, two radii and the local colour of the coat.
type Slice = [number, number, number, number, number, Tint]
type Knot = [number, number, number, number, Tint]
type Band = (row: number, x: number, y: number) => Tint | undefined

// Keep broad colour planes and shared, softly bevelled edges within each surface.
// Small cut planes (brows, fur, the edge of a hoof) retain their face normals.
export class Sculpt extends Forms {
  private origin: Vec = [0, 0, 0]
  private scale = 1
  private smooth: [number, number][] = []

  at(origin: Vec, scale = 1) {
    this.origin = origin
    this.scale = scale
  }

  override vertex([x, y, z]: Vec, tint: Tint) {
    const [a, b, c] = this.origin,
      s = this.scale
    super.vertex([a + x * s, b + y * s, c + z * s], tint)
  }

  override geometry() {
    const g = super.geometry()
    const p = g.getAttribute('position'),
      n = g.getAttribute('normal')
    const normal = new T.Vector3()
    for (const [start, end] of this.smooth) {
      const byPosition = new Map<string, T.Vector3>()
      const normals: T.Vector3[] = []
      for (let i = start; i < end; i++) {
        const key = p.getX(i) + ',' + p.getY(i) + ',' + p.getZ(i)
        let sum = byPosition.get(key)
        if (!sum) byPosition.set(key, (sum = new T.Vector3()))
        normals.push(sum.add(normal.fromBufferAttribute(n, i)))
      }
      for (let i = start; i < end; i++) {
        normal
          .fromBufferAttribute(n, i)
          .lerp(normals[i - start]!.normalize(), 0.68)
          .normalize()
        n.setXYZ(i, normal.x, normal.y, normal.z)
      }
    }
    return g
  }

  // Horizontal sections progress toward the rump (+Z), vertical ones from sole to hip (+Y).
  profile(rows: Slice[], count = 10, vertical = false, band?: Band) {
    const rings = rows.map(([x, y, z, w, h, tint]) =>
      Array.from({ length: count }, (_, i) => {
        const a = (i * TAU) / count,
          u = Math.cos(a),
          v = Math.sin(a)
        const point: Vec = [x + w * u, y + (vertical ? 0 : h * v), z - (vertical ? h * v : 0)]
        return { point, tint: shade(tint, vertical ? 1 + 0.065 * v : 0.91 + 0.22 * v) }
      }),
    )
    this.skin(rows, rings, band)
  }

  // Parallel transport keeps a swept tusk, horn or tail continuous through turns.
  sweep(rows: Knot[], count = 7) {
    const point = (i: number) => new T.Vector3(rows[i]![0], rows[i]![1], rows[i]![2])
    const axis = point(1).sub(point(0)).normalize()
    const right = new T.Vector3(Math.abs(axis.x) < 0.9 ? 1 : 0, 0, Math.abs(axis.x) < 0.9 ? 0 : 1)
    const rings = rows.map(([x, y, z, r, tint], i) => {
      axis
        .copy(point(Math.min(i + 1, rows.length - 1)))
        .sub(point(Math.max(0, i - 1)))
        .normalize()
      right.addScaledVector(axis, -axis.dot(right)).normalize()
      const up = new T.Vector3().crossVectors(axis, right)
      return Array.from({ length: count }, (_, j) => {
        const a = (j * TAU) / count
        const offset = right.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a))
        const point: Vec = [x + r * offset.x, y + r * offset.y, z + r * offset.z]
        return { point, tint: shade(tint, 0.93 + 0.18 * offset.y) }
      })
    })
    this.skin(rows, rings)
  }

  private skin(rows: (Slice | Knot)[], rings: { point: Vec; tint: T.Color }[][], band?: Band) {
    const begin = this.count,
      count = rings[0]!.length,
      pattern = this.pattern
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count,
        angle = ((i + 0.5) * TAU) / count
      for (let j = 1; j < rings.length; j++) {
        const a = rings[j - 1]![i]!,
          b = rings[j - 1]![next]!,
          c = rings[j]![i]!,
          d = rings[j]![next]!
        const override = band?.(j, Math.cos(angle), Math.sin(angle))
        this.pattern = override == null ? pattern : 0
        this.tri(a.point, b.point, c.point, override ?? a.tint, override ?? b.tint, override ?? c.tint)
        this.tri(c.point, b.point, d.point, override ?? c.tint, override ?? b.tint, override ?? d.tint)
      }
    }
    this.smooth.push([begin, this.count])
    this.pattern = pattern
    for (const k of [0, rows.length - 1]) {
      const [x, y, z] = rows[k]!,
        ring = rings[k]!
      for (let i = 0; i < count; i++) {
        const a = ring[i]!,
          b = ring[(i + 1) % count]!
        this.tri([x, y, z], k ? a.point : b.point, k ? b.point : a.point, a.tint)
      }
    }
  }

  // A sculpted facet, optionally with a different colour along the rim.
  fan(center: Vec, rim: Vec[], tint: Tint, edge: Tint = tint) {
    rim.forEach((v, i) => this.tri(center, v, rim[(i + 1) % rim.length]!, tint, edge, edge))
  }

  strip(rows: [Vec, Vec][], tint: Tint, edge: Tint = tint) {
    for (let i = 1; i < rows.length; i++) {
      const [a, b] = rows[i - 1]!,
        [c, d] = rows[i]!
      this.tri(a, b, c, tint, edge, tint)
      this.tri(c, b, d, tint, edge, edge)
    }
  }
}

export function eye(
  f: Sculpt,
  side: number,
  [x, y, z]: Vec,
  r: number,
  angle: number,
  iris: Tint,
  slant = 0.1,
) {
  const sin = Math.sin(angle),
    cos = Math.cos(angle)
  const p = (u: number, v: number, d: number): Vec => [
    side * (x + r * (u * cos + d * sin)),
    y + r * (v + slant * u),
    z + r * (u * sin - d * cos),
  ]
  // The lid flares towards the temple. The lower iris catches the sky.
  const contour: Vec[] = [
    p(-1.15, 0, -0.23),
    p(-0.74, 0.69, 0),
    p(0.06, 0.9, 0.04),
    p(1.38, 0.61, -0.21),
    p(0.87, -0.2, 0),
    p(0.35, -0.62, 0.04),
    p(-0.49, -0.65, 0),
  ]
  f.fan(p(0, 0, 0.36), contour, 0x0d0a15, ink)
  const ring = (u: number, v: number, d: number, w: number, h: number, tint: Tint, light = 0) => {
    const rim: Vec[] = []
    for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8
      rim.push(p(u + Math.cos(a) * w, v + Math.sin(a) * h, d))
    }
    rim.forEach((a, i) => {
      const tone = (j: number) => shade(tint, 1 - light * Math.sin((j * TAU) / 8))
      f.tri(p(u, v, d + 0.063), a, rim[(i + 1) % 8]!, tint, tone(i), tone(i + 1))
    })
  }
  ring(-0.06, 0, 0.24, 0.702, 0.638, iris, 0.96)
  ring(-0.14, 0.085, 0.33, 0.36, 0.445, 0x100f19)
  ring(0.17, 0.32, 0.41, 0.158, 0.159, shade(0xfffce9, 3.8))
}

// A cupped pinna with a folded rim. The outline differs between rounded cat ears
// and the long, tapered leaves of the grazers.
export function ear(
  f: Sculpt,
  side: number,
  [x, y, z]: Vec,
  [dx, dy, dz]: Vec,
  w: number,
  outer: Tint,
  inner: Tint,
  round = false,
  back?: Tint,
) {
  const length = Math.hypot(dx, dy)
  const p = (t: number, u: number, d: number): Vec => [
    side * (x + dx * t + (dy / length) * u * w),
    y + dy * t - (dx / length) * u * w,
    z + dz * t + w * (d + 0.37 * u),
  ]
  const outline = round
    ? [
        [0, -0.8],
        [0.65, -0.95],
        [0.94, -0.53],
        [1, 0.12],
        [0.9, 0.65],
        [0.58, 1],
        [0.22, 0.96],
        [0, 0.65],
      ]
    : [
        [0, -0.45],
        [0.33, -0.92],
        [0.68, -0.69],
        [1, 0.02],
        [0.71, 0.75],
        [0.38, 1],
        [0, 0.52],
      ]
  const rim = outline.map(([t, u]) => p(t!, u!, -0.37))
  const inside = outline.map(([t, u]) => p(0.135 + 0.666 * t!, 0.576 * u!, -0.294))
  const outside = outline.map(([t, u]) => p(t! * 0.88, u! * 0.8, 0.31))
  for (let i = 0; i < rim.length; i++) {
    const j = (i + 1) % rim.length
    const light = shade(outer, i < 2 ? 1.32 : 0.87)
    f.strip(
      [
        [rim[i]!, inside[i]!],
        [rim[j]!, inside[j]!],
      ],
      outer,
      light,
    )
    f.strip(
      [
        [rim[i]!, outside[i]!],
        [rim[j]!, outside[j]!],
      ],
      outer,
    )
  }
  f.fan(p(0.36, 0, -0.02), inside, shade(inner, 0.28), inner)
  f.fan(p(0.48, 0, 0.54), outside, back ?? outer, outer)
}

// Store the two influencing joints per vertex in the standard four-slot layout.
// A finished geometry can be shared by an entire herd.
export function weights(
  g: T.BufferGeometry,
  bind: (i: number, y: number, z: number) => [a: number, b?: number, blend?: number],
) {
  const p = g.getAttribute('position')
  const indices = new Uint16Array(p.count * 4),
    values = new Float32Array(p.count * 4)
  for (let i = 0; i < p.count; i++) {
    const [a, b = 0, t = 0] = bind(i, p.getY(i), p.getZ(i))
    indices[4 * i] = a
    indices[4 * i + 1] = b
    values[4 * i] = 1 - t
    values[4 * i + 1] = t
  }
  g.setAttribute('skinIndex', new T.BufferAttribute(indices, 4))
  g.setAttribute('skinWeight', new T.BufferAttribute(values, 4))
  return g
}

export function rig(parent: T.Object3D, g: T.BufferGeometry, material: T.Material, bones: T.Bone[]) {
  const mesh = new T.SkinnedMesh(g, material)
  for (const bone of bones) if (!bone.parent) mesh.add(bone)
  mesh.bind(new T.Skeleton(bones))
  // Account for the full range of motion, even on the first frame after reuse.
  if (!g.boundingSphere) g.computeBoundingSphere()
  mesh.boundingSphere = g.boundingSphere!.clone()
  mesh.boundingSphere.radius *= 2
  mesh.castShadow = mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}
