import * as T from 'three'
import { TAU } from '../game/math.ts'

export type Vec = [number, number, number]
export type Tint = number | T.Color
export type Ring = [x: number, y: number, z: number, radius: number, depth?: number]
export const color = (tint: Tint) => (typeof tint === 'number' ? new T.Color(tint) : tint)
export const shade = (tint: Tint, v: number) => color(tint).clone().multiplyScalar(v)
export const matte = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })

export function joint(parent: T.Object3D, x = 0, y = 0, z = 0) {
  const part = new T.Group()
  part.position.set(x, y, z)
  parent.add(part)
  return part
}

const templates = [0, 1, 2].map((n) => new T.IcosahedronGeometry(1, n).getAttribute('position'))
const up = new T.Vector3(0, 1, 0)
const v = new T.Vector3()
const q = new T.Quaternion()
const euler = new T.Euler()

// Build each rigid part as a single triangle buffer, including its accessory details.
export class Forms {
  private positions: number[] = []
  private colors: number[] = []
  private patterns: number[] = []
  pattern = 0

  vertex(p: Vec, tint: Tint) {
    const c = color(tint)
    this.positions.push(...p)
    this.colors.push(c.r, c.g, c.b)
    this.patterns.push(this.pattern)
  }

  tri(a: Vec, b: Vec, c: Vec, tint: Tint, tintB = tint, tintC = tint) {
    this.vertex(a, tint)
    this.vertex(b, tintB)
    this.vertex(c, tintC)
  }

  oval(point: Vec, size: Vec, tint: Tint, detail: 0 | 1 | 2 = 1, rotation?: Vec) {
    const source = templates[detail]!
    const c = color(tint)
    if (rotation) q.setFromEuler(euler.set(...rotation))
    for (let i = 0; i < source.count; i++) {
      v.fromBufferAttribute(source, i)
      v.set(v.x * size[0], v.y * size[1], v.z * size[2])
      if (rotation) v.applyQuaternion(q)
      this.positions.push(v.x + point[0], v.y + point[1], v.z + point[2])
      this.colors.push(c.r, c.g, c.b)
      this.patterns.push(this.pattern)
    }
  }

  rod(start: Vec, end: Vec, r1: number, r2: number, tint: Tint, sides = 6) {
    const axis = new T.Vector3(...end).sub(new T.Vector3(...start)).normalize()
    q.setFromUnitVectors(up, axis)
    const ring = (p: Vec, radius: number, a: number): Vec => {
      v.set(radius * Math.cos(a), 0, radius * Math.sin(a)).applyQuaternion(q)
      return [v.x + p[0], v.y + p[1], v.z + p[2]]
    }
    const c = color(tint)
    for (let i = 0; i < sides; i++) {
      const t = (TAU * i) / sides,
        t2 = (TAU * (i + 1)) / sides
      const a = ring(start, r1, t),
        b = ring(start, r1, t2),
        d = ring(end, r2, t),
        f = ring(end, r2, t2)
      this.tri(a, d, b, c)
      this.tri(b, d, f, c)
      this.tri(start, a, b, c)
      this.tri(end, f, d, c)
    }
  }

  // Cross sections in increasing order along Y (vertical) or Z (spines and muzzles).
  loft(rings: Ring[], tint: Tint, sides = 10, vertical = false, underside?: Tint) {
    const at = (p: Ring, i: number): Vec => {
      const a = (TAU * i) / sides
      const r = (p[4] ?? p[3]) * Math.sin(a)
      return [p[0] + p[3] * Math.cos(a), p[1] + (vertical ? 0 : r), p[2] - (vertical ? r : 0)]
    }
    const c = color(tint)
    for (let i = 0; i < sides; i++) {
      const face = underside && Math.sin((TAU * (i + 0.5)) / sides) < -0.68 ? color(underside) : c
      const first = rings[0]!,
        last = rings.at(-1)!
      this.tri([first[0], first[1], first[2]], at(first, i + 1), at(first, i), face)
      this.tri([last[0], last[1], last[2]], at(last, i), at(last, i + 1), face)
      for (let j = 1; j < rings.length; j++) {
        const a = rings[j - 1]!,
          b = rings[j]!
        this.tri(at(a, i), at(a, i + 1), at(b, i), face)
        this.tri(at(b, i), at(a, i + 1), at(b, i + 1), face)
      }
    }
  }

  get count() {
    return this.positions.length / 3
  }
  geometry() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    if (this.patterns.some((p) => p !== 0))
      g.setAttribute('pattern', new T.Float32BufferAttribute(this.patterns, 1))
    g.computeVertexNormals()
    return g
  }

  build(parent: T.Object3D, material: T.Material = matte, casts = true) {
    const mesh = new T.Mesh(this.geometry(), material)
    mesh.castShadow = casts
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
}

// Animal coats use local-space coordinates so the pattern stays fixed to moving parts.
export const coat = matte.clone()
coat.onBeforeCompile = (shader) => {
  const varying = 'varying vec3 coatPos; varying float marking;\n'
  shader.vertexShader =
    varying +
    'attribute float pattern;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\ncoatPos = position; marking = pattern;',
    )
  shader.fragmentShader =
    varying +
    `
    vec3 hashCoat(vec3 p) {
      p = fract(p * vec3(0.1031, 0.1030, 0.0973));
      p += dot(p, p.yxz + 33.33);
      return fract((p.xxy + p.yxx)*p.zyx);
    }
    // Markings live in the bind pose. Gradually merge the ink at subpixel
    // sizes to keep distant herds from sparkling when the camera moves.
    float fur(vec3 p, float style) {
      if (style < -1.5) {
        float s = p.z + .16*p.y + .063*sin(5.*p.y + 3.*p.z);
        s = mix(s,.72*p.z + .61*p.y,smoothstep(.15,.83,p.z));
        if (style < -3.5) s = .91*p.y - .38*p.z + .08*p.x;
        else if (style < -2.5) {
          float leg = 1.13*p.y + .12*p.x + (p.z > 0. ? .595 : -.425);
          s = mix(leg,s,smoothstep(-.44,-.055,p.y));
        }
        float a = 38.*s + .64*sin(s*17. + 2.8*p.y);
        float w = max(.072, fwidth(a)*.41);
        return mix(smoothstep(-w,w,sin(a)-.11), .47, smoothstep(.9,3.,w));
      }
      bool giraffe = style < 0.;
      p *= giraffe ? 3.05 : style;
      p += .084*sin(1.63*p.zxy + p.yzx);
      vec3 cell = floor(p);
      vec3 point = fract(p);
      float near1 = 2., near2 = 2., spot = 2.;
      for(int i=0; i<8; i++) {
        vec3 corner = vec3(i & 1,(i>>1)&1,(i>>2)&1);
        vec3 noise = hashCoat(cell+corner);
        vec3 d = corner + .62*(noise-.5) - point;
        float r = dot(d,d);
        near2 = min(near2,max(near1,r)); near1=min(near1,r);
        spot = min(spot, r - (.08 + .118*noise.z));
      }
      float dist = giraffe ? near2-near1-.143 : -spot;
      float w = max(.014,.56*fwidth(dist));
      return mix(smoothstep(-w,w,dist),giraffe ? .68 : .23,smoothstep(.21,.62,w));
    }
  ` +
    shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
    #include <color_fragment>
    if(marking != 0.) {
      vec3 ink = marking == -1. ? vec3(.405,.11,.031) : vec3(.018,.009,.016);
      diffuseColor.rgb = mix(diffuseColor.rgb, ink, fur(coatPos,marking));
    }`,
    )
}
