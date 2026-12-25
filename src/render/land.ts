import * as T from 'three'
import type { Weather } from '../game/weather.ts'
import { makeTrees } from './trees.ts'
import { clamp, randomSeed, smooth, TAU } from '../game/math.ts'
import {
  cell,
  moisture,
  ground,
  lakeDistance,
  rockCover,
  region,
  REGION,
  seedAt,
  trailDistance,
  trailWidth,
  type Region,
} from '../game/terrain.ts'
import { faded, range, shadowFade, streamOrigin } from './fade.ts'
import { Grid } from '../game/grid.ts'
import { Forms, matte, shade, type Vec } from '../models/forms.ts'

const dampSoil = matte.clone()

// Shared displacement for each tree and the shadow it casts.
function sway<M extends T.Material>(material: M) {
  const before = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.customProgramCacheKey = () => key + '-sway'
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    shader.uniforms.wind = wind
    shader.vertexShader =
      'uniform vec2 wind;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vec2 root=(modelMatrix[3].xz+instanceMatrix[3].xz);
      float treeWave=.55+.19*sin(wind.x*1.9-dot(root,vec2(.31,-.18)))+.16*sin(wind.x*3.1+position.z);
      float lean=wind.y*treeWave*pow(max(0.,position.y),2.)*.016;
      mat2 orientation=mat2(normalize(instanceMatrix[0].xz),normalize(instanceMatrix[2].xz));
      transformed.xz+=vec2(lean,-.28*lean)*orientation;
    `,
      )
  }
  return material
}

function surface(area: Region) {
  const sand = new T.Color(0xe5ac70),
    path = new T.Color(0xd99c61)
  const yellow = new T.Color(0xb18742),
    earth = new T.Color(0x72652c),
    stone = new T.Color(0x92644b)
  const grassland = new T.Color(0x77953a),
    clay = new T.Color(0xcf8c52)
  const resolution = 96
  const g = new T.PlaneGeometry(REGION, REGION, resolution, resolution)
  g.rotateX(-Math.PI / 2)
  const pos = g.getAttribute('position')
  const colors = new T.BufferAttribute(new Float32Array(pos.count * 3), 3)
  const c = new T.Color()
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + area.x,
      z = pos.getZ(i) + area.z
    // Coordinates seed both sides of each shared edge identically.
    const jitter = seedAt(x * 4, z * 4, 24) / 4294967296
    const d = lakeDistance(x, z)
    const trail = trailDistance(x, z) - trailWidth(x, z)
    const patch =
      0.47 + 0.22 * Math.cos(0.53 * x + 0.26 * z) + 0.27 * Math.sin(0.71 * z - 0.36 * x) + 0.12 * jitter
    const wet = moisture(x, z)
    c.copy(earth)
      .lerp(yellow, patch)
      .lerp(grassland, 0.68 * Math.max(0, wet))
      .lerp(clay, 0.87 * Math.max(0, -wet))
      .lerp(path, smooth(0.49, -0.31, trail + jitter * 0.36 - 0.18))
    c.lerp(sand, smooth(1.19, 1.035, d))
      .lerp(stone, rockCover(x, z))
      .multiplyScalar(0.86 + 0.24 * jitter)
    colors.setXYZ(i, c.r, c.g, c.b)
    pos.setY(i, ground(x, z) - 0.014)
  }
  g.setAttribute('color', colors)
  g.computeVertexNormals()
  // One-sided triangle normals would leave a line at the tile boundaries.
  const normals = g.getAttribute('normal'),
    step = REGION / resolution
  const normal = new T.Vector3()
  for (let i = 0; i < pos.count; i++) {
    if (Math.abs(pos.getX(i)) < REGION / 2 && Math.abs(pos.getZ(i)) < REGION / 2) continue
    const x = pos.getX(i) + area.x,
      z = pos.getZ(i) + area.z
    normal
      .set(ground(x - step, z) - ground(x + step, z), step * 2, ground(x, z - step) - ground(x, z + step))
      .normalize()
    normals.setXYZ(i, normal.x, normal.y, normal.z)
  }
  const tile = new T.Mesh(g, dampSoil)
  tile.receiveShadow = true
  return tile
}

function landscape(scene: T.Scene) {
  const shapes = makeTrees()
  const matrix = new T.Matrix4()
  const distant = faded(matte, range.landscape)
  const shadows = shadowFade(range.landscape)
  const canopy = sway(faded(matte, range.landscape))
  const canopyShadow = sway(shadowFade(range.landscape))
  return new Grid(
    2,
    (ix, iz) => {
      const area = region(ix, iz)
      const group = new T.Group()
      group.position.set(area.x, 0, area.z)
      group.add(surface(area))
      shapes.forEach(({ shape, variant, kind }) => {
        const instances = area.trees.filter((tree) => tree.kind === kind && tree.variant === variant)
        if (!instances.length) return
        const mesh = new T.InstancedMesh(shape, canopy, instances.length)
        mesh.customDepthMaterial = canopyShadow
        instances.forEach((p, index) => {
          matrix.makeRotationY(p.seed).scale(new T.Vector3().setScalar(p.size))
          matrix.setPosition(p.x - area.x, ground(p.x, p.z), p.z - area.z)
          mesh.setMatrixAt(index, matrix)
        })
        mesh.castShadow = mesh.receiveShadow = true
        group.add(mesh)
      })
      if (area.rocks.length) {
        const rand = randomSeed(seedAt(ix, iz, 85))
        const boulders = new Forms()
        for (const p of area.rocks) {
          boulders.oval(
            [p.x - area.x, ground(p.x, p.z) - 0.09, p.z - area.z],
            [p.radius, p.height, p.radius * 0.92],
            shade(0x97644b, rand() * 0.59 + 0.64),
            1,
            [rand() * 0.3, rand() * TAU, rand() * 0.3],
          )
        }
        boulders.build(group, distant).customDepthMaterial = shadows
      }
      scene.add(group)
      return group
    },
    (group) => {
      group.removeFromParent()
      for (const child of group.children) {
        // Only dispose per-cell data. Trunks and canopies share templates.
        if (child instanceof T.InstancedMesh) child.dispose()
        else if (child instanceof T.Mesh) child.geometry.dispose()
      }
    },
  )
}

const fieldSize = 18
function tuftGeometry(seed: number) {
  const rand = randomSeed(seed)
  const f = new Forms()
  for (let i = 0; i < 16; i++) {
    const a = rand() * TAU
    const s = Math.sin(a),
      c = Math.cos(a),
      spread = rand() * 0.254
    const x = spread * c,
      z = spread * s,
      dx = (0.056 + rand() * 0.138) * c,
      dz = (0.056 + rand() * 0.138) * s
    const w = 0.012 + rand() * 0.026,
      h = (0.265 + rand() * 0.446) * (1 - spread)
    const tint = new T.Color(0xdb9d46).lerp(new T.Color(0xffde96), rand())
    const root = new T.Color(0x846535)
    f.tri(
      [x - w * s, -0.056, z + w * c],
      [x + w * s, -0.056, z - w * c],
      [x + dx, h, z + dz],
      root,
      root,
      tint,
    )
    if (i < 3) {
      f.tri(
        [x + dx * 0.7, h * 0.7, z + dz * 0.7],
        [x + dx * 1.14 - w * s * 0.59, h * 1.21, z + dz * 1.14 + w * c * 0.59],
        [x + dx * 1.35, h * 1.43, z + dz * 1.35],
        tint,
        0xffdb79,
        0xffec9c,
      )
    }
  }
  const geometry = f.geometry()
  const normals = geometry.getAttribute('normal')
  // Rounded clump normals keep the grass blades bright when viewed against the sun.
  for (let i = 0; i < normals.count; i++)
    normals.setXYZ(i, normals.getX(i) * 0.45, 0.89, normals.getZ(i) * 0.45)
  return geometry
}
const wind = { value: new T.Vector2() }
const straw = matte.clone()
straw.onBeforeCompile = (shader) => {
  shader.uniforms.wind = wind
  shader.vertexShader =
    'uniform vec2 wind;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
    #include <begin_vertex>
    vec3 loc = modelMatrix[3].xyz + instanceMatrix[3].xyz;
    float wave=sin(wind.x*1.5-loc.x*.84+loc.z*.33)+.43*sin(wind.x*2.7+loc.z);
    float bend=wind.y*(.65+.35*wave)+wave*.10;
    mat2 orientation=mat2(normalize(instanceMatrix[0].xz),normalize(instanceMatrix[2].xz));
    transformed.xz+=vec2(bend,-.28*bend)*orientation*max(0.,position.y);
    transformed.y*=1.-min(.41,bend*bend*.25);

  `,
    )
  shader.fragmentShader = shader.fragmentShader.replace('normal *= faceDirection;', '')
}

const blades = faded(straw, range.groundCover)
const pebbles = faded(matte, range.groundCover)
const detailShadow = shadowFade(range.groundCover)

function aloe(f: Forms, x: number, y: number, z: number, scale: number, rand: () => number) {
  for (let i = 0; i < 18; i++) {
    const a = i * 2.4,
      r = (0.18 + rand() * 0.44) * scale,
      w = 0.084 * scale
    const h = (0.22 + 0.23 * rand()) * scale + 0.32 * (scale - r)
    const c = Math.cos(a),
      s = Math.sin(a)
    const tip: Vec = [x + c * r, y + h, z + s * r]
    const root: Vec = [x, y - 0.041, z]
    const mid: Vec = [x + c * r * 0.33, y + h * 0.63, z + s * r * 0.33]
    for (const side of [-1, 1]) {
      const edge: Vec = [mid[0] + s * w * side, mid[1] - 0.06 * scale, mid[2] - c * w * side]
      const tint = side === 1 ? 0x869e39 : 0x557331
      f.tri(root, edge, mid, 0x535125, tint, tint)
      f.tri(mid, edge, tip, tint, tint, 0xc0be52)
    }
  }
}

// Reuse a fixed grid of grass buffers as the player crosses the plains.
class Field {
  mesh: T.InstancedMesh
  detail: T.Mesh
  constructor(scene: T.Scene, shape: T.BufferGeometry) {
    this.mesh = new T.InstancedMesh(shape, blades, 1270)
    this.mesh.receiveShadow = true
    this.detail = new T.Mesh(new T.BufferGeometry(), pebbles)
    this.detail.customDepthMaterial = detailShadow
    this.detail.receiveShadow = this.detail.castShadow = true
    scene.add(this.mesh, this.detail)
  }
  fill(ix: number, iz: number) {
    const rand = randomSeed(seedAt(ix, iz, 71))
    const ox = ix * fieldSize,
      oz = iz * fieldSize
    this.mesh.position.set(ox, 0, oz)
    this.detail.position.copy(this.mesh.position)
    const f = new Forms(),
      m = new T.Matrix4(),
      scale = new T.Vector3()
    let count = 0
    for (let i = 0; i < 1270; i++) {
      const x = (ix + rand() - 0.5) * fieldSize,
        z = (iz + rand() - 0.5) * fieldSize
      const d = lakeDistance(x, z)
      if (d < 0.99) continue
      const trail = trailDistance(x, z) - trailWidth(x, z)
      const y = ground(x, z)
      const density = 0.58 + 0.25 * Math.sin(x * 1.52 + z * 0.6) + 0.18 * Math.cos(z * 1.4 - x * 0.84)
      const wet = moisture(x, z)
      const green = smooth(1.38, 1.07, d) + 0.85 * wet + 0.36 * smooth(0.71, 0.95, density)
      const h =
        (0.54 + rand() * 0.9) *
        Math.max(0, 0.38 + density + 0.86 * Math.min(wet, 0)) *
        smooth(-0.49, 0.62, trail) *
        smooth(1, 1.14, d) *
        (1 - rockCover(x, z))
      if (h > 0.075) {
        const size = 0.51 + 0.93 * rand()
        m.makeRotationY(rand() * TAU)
          .scale(scale.set(size, h, size))
          .setPosition(x - ox, y - 0.018, z - oz)
        const tint = new T.Color(0xfff4dd).lerp(new T.Color(0x96bf60), clamp(green, 0, 1))
        this.mesh.setColorAt(count, tint.multiplyScalar(0.85 + rand() * 0.47))
        this.mesh.setMatrixAt(count++, m)
      }
      if (rand() < 0.009 && h > 0.35) aloe(f, x - ox, y, z - oz, 0.72 + rand() * 0.98, rand)
      if (rand() < 0.016 && h > 0.26) {
        const tint = rand() < 0.63 ? 0xffc329 : 0xff6634
        for (let j = 0; j < 8; j++) {
          const bx = x - ox + rand() * 0.74,
            bz = z - oz + rand() * 0.71,
            by = y + 0.19 + rand() * 0.29
          f.rod([bx, y - 0.04, bz], [bx, by, bz], 0.009, 0.008, 0x67642a, 3)
          f.oval([bx, by, bz], [0.058, 0.038, 0.057], tint, 0)
        }
      }
      if (rand() < (trail < 0 ? 0.29 : 0.043)) {
        const size = trail < 0 ? 0.022 + rand() ** 3 * 0.087 : 0.07 + rand() ** 3 * 0.35
        f.oval(
          [x - ox, y + 0.004, z - oz],
          [size, size * (0.21 + rand() * 0.48), size * 0.69],
          shade(0xad7951, 0.51 + rand() * 0.87),
          0,
          [0, rand() * TAU, 0],
        )
      }
    }
    this.mesh.count = count
    this.mesh.instanceMatrix.needsUpdate = true
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
    this.mesh.computeBoundingSphere()
    this.detail.geometry.dispose()
    this.detail.geometry = f.geometry()
  }
}

export class Land {
  private terrain: Grid<T.Group>
  private fields: Grid<Field>
  constructor(scene: T.Scene) {
    this.terrain = landscape(scene)
    const geometry = tuftGeometry(143)
    const spare: Field[] = []
    this.fields = new Grid(
      3,
      (ix, iz) => {
        const field = spare.pop() ?? new Field(scene, geometry)
        field.fill(ix, iz)
        field.mesh.visible = field.detail.visible = true
        return field
      },
      (field) => {
        field.mesh.visible = field.detail.visible = false
        spare.push(field)
      },
    )
  }
  update(x: number, z: number, t: number, weather: Weather) {
    streamOrigin.value.set(x, z)
    wind.value.set(t * 0.7 + weather.flow * 1.63, weather.wind)
    dampSoil.color.setRGB(1 - weather.wet * 0.36, 1 - weather.wet * 0.24, 1 - weather.wet * 0.11)
    this.terrain.update(cell(x), cell(z), 1)
    this.fields.update(cell(x, fieldSize), cell(z, fieldSize), 1)
  }
}
