import * as T from 'three'
import type { Weather } from '../game/weather.ts'
import type { Player } from '../game/player.ts'
import { TorchFire } from './fire.ts'
import { Campsite } from './campsite.ts'
import { Meadow, MeadowLife } from './meadow.ts'
import { addCaveMouth } from './caveMouth.ts'
import { makeTrees } from './trees.ts'
import { Canopy, CanopyDrips } from './canopyDrips.ts'
import { outcropMesh, graniteMaterial } from './outcrops.ts'
import { clamp, damp, randomSeed, smooth, TAU } from '../game/math.ts'
import {
  cell,
  moisture,
  ground,
  soil,
  lakeDistance,
  rockCover,
  region,
  REGION,
  seedAt,
  trailDistance,
  trailWidth,
  type Region,
  type Tree,
} from '../game/terrain.ts'
import { faded, groundDetailLayer, radialFog, range, shadowFade, streamOrigin } from './fade.ts'
import { Grid } from '../game/grid.ts'
import { Forms, matte, type Vec } from '../models/forms.ts'

const dampSoil = matte.clone()
dampSoil.onBeforeCompile = radialFog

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

const resolution = 96
// Reuse the same vertex buffers at both distances. Along the outer rim
// keep every sample, even where a coarse tile meets a full-detail one.
function distantTerrainIndices() {
  const row = resolution + 1
  const indices: number[] = []
  for (let z = 0; z < resolution; z += 2) {
    for (let x = 0; x < resolution; x += 2) {
      const a = z * row + x,
        b = a + 2 * row,
        c = b + 2,
        d = a + 2
      if (x && z && x + 2 < resolution && z + 2 < resolution) {
        indices.push(a, b, d, b, c, d)
        continue
      }
      const center = a + row + 1
      const edge = (from: number, to: number, border: boolean) => {
        if (border) {
          const middle = (from + to) / 2
          indices.push(center, from, middle, center, middle, to)
        } else indices.push(center, from, to)
      }
      edge(a, b, x === 0)
      edge(b, c, z + 2 === resolution)
      edge(c, d, x + 2 === resolution)
      edge(d, a, z === 0)
    }
  }
  return new T.Uint16BufferAttribute(indices, 1)
}

const distantIndices = distantTerrainIndices()
const nearIndices = new T.PlaneGeometry(REGION, REGION, resolution, resolution).index!

function terrainPlane() {
  const plane = new T.PlaneGeometry(REGION, REGION, resolution, resolution)
  plane.rotateX(-Math.PI / 2)
  const count = plane.getAttribute('position').count
  plane.setAttribute('color', new T.BufferAttribute(new Float32Array(count * 3), 3))
  return plane
}

// Prepare a strip at a time as the rider crosses a region boundary. The
// mesh stays hidden until its heights, colours and normals are all ready.
function* fillTerrain(area: Region, g: T.PlaneGeometry) {
  const sand = new T.Color(0xe5ac70),
    path = new T.Color(0xd99c61)
  const yellow = new T.Color(0xb18742),
    earth = new T.Color(0x72652c),
    stone = new T.Color(0x92644b)
  const grassland = new T.Color(0x77953a),
    clay = new T.Color(0xcf8c52)
  const pos = g.getAttribute('position')
  const colors = g.getAttribute('color')
  const c = new T.Color()
  for (let i = 0; i < pos.count; i++) {
    if (i > 0 && i % ((resolution + 1) * 16) === 0) yield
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
    pos.setY(i, soil(x, z) - 0.014)
  }
  pos.needsUpdate = colors.needsUpdate = true
  g.boundingSphere = null
  // Use the heights already in the grid. Shared boundaries take samples
  // from both sides so the lighting meets exactly on adjoining tiles.
  const normals = g.getAttribute('normal'),
    step = REGION / resolution,
    row = resolution + 1
  const normal = new T.Vector3()
  for (let i = 0; i < pos.count; i++) {
    if (Math.abs(pos.getX(i)) < REGION / 2 && Math.abs(pos.getZ(i)) < REGION / 2) {
      normal.set(pos.getY(i - 1) - pos.getY(i + 1), step * 2, pos.getY(i - row) - pos.getY(i + row))
    } else {
      const x = pos.getX(i) + area.x,
        z = pos.getZ(i) + area.z
      normal.set(soil(x - step, z) - soil(x + step, z), step * 2, soil(x, z - step) - soil(x, z + step))
    }
    normal.normalize()
    normals.setXYZ(i, normal.x, normal.y, normal.z)
  }
  normals.needsUpdate = true
}

function landscape(scene: T.Scene, fire: TorchFire, planes: T.PlaneGeometry[]) {
  const shapes = makeTrees()
  const matrix = new T.Matrix4()
  const tip = new T.Vector3()
  const distant = faded(graniteMaterial(), range.landscape)
  const shadows = shadowFade(range.landscape)
  const canopy = sway(faded(matte, range.landscape))
  const canopyShadow = sway(shadowFade(range.landscape))
  return new Grid(
    2,
    (ix, iz) => {
      const area = region(ix, iz)
      const group = new T.Group()
      group.position.set(area.x, 0, area.z)
      const terrain = new T.Mesh(planes.pop() ?? terrainPlane(), dampSoil)
      terrain.receiveShadow = true
      terrain.visible = false
      const fill = fillTerrain(area, terrain.geometry)
      group.add(terrain)
      const canopyTips = new Canopy()
      const trees: { mesh: T.InstancedMesh; model: (typeof shapes)[number]; instances: Tree[] }[] = []
      for (const model of shapes) {
        const { shape, variant, kind, tips } = model
        const instances = area.trees.filter((tree) => tree.kind === kind && tree.variant === variant)
        if (!instances.length) continue
        const mesh = new T.InstancedMesh(shape, canopy, instances.length)
        mesh.customDepthMaterial = canopyShadow
        instances.forEach((p, index) => {
          matrix.makeRotationY(p.seed).scale(new T.Vector3().setScalar(p.size))
          matrix.setPosition(p.x - area.x, ground(p.x, p.z), p.z - area.z)
          mesh.setMatrixAt(index, matrix)
          for (const leaf of tips) {
            tip.fromArray(leaf).applyMatrix4(matrix)
            canopyTips.add(tip.x + area.x, tip.y, tip.z + area.z)
          }
        })
        mesh.castShadow = mesh.receiveShadow = true
        mesh.computeBoundingBox()
        trees.push({ mesh, model, instances })
        group.add(mesh)
      }
      const torches = area.cave ? addCaveMouth(group, area.cave, distant, shadows, fire) : []
      if (area.kopje) {
        const rand = randomSeed(seedAt(ix, iz, 85))
        const boulders = outcropMesh(area.kopje, area.x, area.z, rand)
        boulders.build(group, distant).customDepthMaterial = shadows
      }
      scene.add(group)
      return { group, terrain, fill, trees, torches, caveId: area.cave?.id, canopy: canopyTips }
    },
    ({ group, torches }) => {
      for (const torch of torches) fire.remove(torch)
      group.removeFromParent()
      for (const child of group.children) {
        // Refill terrain buffers, retire per-cell instances and release
        // unique rock geometry. Trunks and canopies share templates.
        if (child instanceof T.InstancedMesh) child.dispose()
        else if (child instanceof T.Mesh && child.geometry instanceof T.PlaneGeometry)
          planes.push(child.geometry)
        else if (child instanceof T.Mesh) child.geometry.dispose()
      }
    },
  )
}

const fieldSize = 18
function distanceToTile(x: number, z: number, center: T.Vector3, size: number) {
  const dx = Math.max(0, Math.abs(x - center.x) - size / 2)
  const dz = Math.max(0, Math.abs(z - center.z) - size / 2)
  return Math.sqrt(dx * dx + dz * dz)
}
// Cull entire batches only after their last vertex has faded. The margin
// includes foliage bending in gusts and plants overhanging a field edge.
function withinRange(
  x: number,
  z: number,
  left: number,
  right: number,
  near: number,
  far: number,
  radius: number,
) {
  const dx = Math.max(left - x, 0, x - right)
  const dz = Math.max(near - z, 0, z - far)
  return dx * dx + dz * dz < radius * radius
}

const farBlades = 6,
  midBlades = 10,
  seedHeads = 3
const midRange = 14,
  farRange = 24
function tuftGeometry(seed: number, count: number) {
  const rand = randomSeed(seed)
  const f = new Forms()
  for (let i = 0; i < count; i++) {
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
    if (i < seedHeads) {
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
const pawPath = { value: new T.Vector4() }
const pressure = { value: 0 }
const straw = matte.clone()
straw.onBeforeCompile = (shader) => {
  shader.uniforms.wind = wind
  shader.uniforms.pawPath = pawPath
  shader.uniforms.pressure = pressure
  shader.vertexShader =
    'uniform vec2 wind; uniform vec4 pawPath; uniform float pressure;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
    #include <begin_vertex>
    vec3 loc = modelMatrix[3].xyz + instanceMatrix[3].xyz;
    // The non-indexed tufts share a prefix of blades and seed heads.
    // Shrink the remaining triangles away before dropping them from the batch.
    if(gl_VertexID >= ${(farBlades + seedHeads) * 3}) {
      float endRange = gl_VertexID >= ${(midBlades + seedHeads) * 3} ? ${midRange}. : ${farRange}.;
      float weight = 1.-smoothstep(endRange-6.,endRange,distance(loc.xz,streamOrigin));
      transformed *= weight;
    }
    float wave=sin(wind.x*1.5-loc.x*.84+loc.z*.33)+.43*sin(wind.x*2.7+loc.z);
    float bend=wind.y*(.65+.35*wave)+wave*.10;
    mat2 orientation=mat2(normalize(instanceMatrix[0].xz),normalize(instanceMatrix[2].xz));
    transformed.xz+=vec2(bend,-.28*bend)*orientation*max(0.,transformed.y);
    transformed.y*=1.-min(.41,bend*bend*.25);
    // Part the tips on either side of the swept trail. The roots stay put.
    vec2 delta=loc.xz-pawPath.xy;
    if(pressure>.001 && dot(delta,delta)<64.){
      vec2 trail=pawPath.zw-pawPath.xy;
      float age=clamp(dot(delta,trail)/max(.001,dot(trail,trail)),0.,1.);
      vec2 away=delta-age*trail;
      float crush=pressure*(1.-smoothstep(.19,1.04,length(away)))*(1.-.78*age);
      vec2 push=away*inversesqrt(dot(away,away)+.035)-trail*.085;
      transformed.xz+=push*orientation*crush*max(0.,position.y)*1.12;
      transformed.y*=1.-.73*crush;
    }

  `,
    )
  shader.fragmentShader = shader.fragmentShader.replace('normal *= faceDirection;', '')
}

// A uniform clears only the camp footprint, so packing up restores the
// original plants without regenerating or reseeding nearby fields.
const clearing = { value: new T.Vector3() }
function groundCover<M extends T.Material>(material: M) {
  const before = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.customProgramCacheKey = () => key + '-camp'
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    shader.uniforms.clearing = clearing
    shader.vertexShader =
      'uniform vec3 clearing;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
      if(clearing.z>0.) {
        vec2 base=modelMatrix[3].xz+instanceMatrix[3].xz;
        transformed*=smoothstep(3.12,3.54,distance(base,clearing.xy));
      }
      #include <project_vertex>
    `,
      )
  }
  return material
}
const blades = groundCover(faded(straw, range.groundCover))
const details = groundCover(faded(matte, range.groundCover))
const detailShadow = groundCover(shadowFade(range.groundCover))

function aloeGeometry() {
  const rand = randomSeed(916)
  const f = new Forms()
  for (let i = 0; i < 18; i++) {
    const a = i * 2.4,
      r = 0.18 + rand() * 0.44
    const h = 0.22 + 0.23 * rand() + 0.32 * (1 - r)
    const c = Math.cos(a),
      s = Math.sin(a)
    const tip: Vec = [c * r, h, s * r]
    const root: Vec = [0, -0.041, 0]
    const mid: Vec = [c * r * 0.33, h * 0.63, s * r * 0.33]
    for (const side of [-1, 1]) {
      const edge: Vec = [mid[0] + s * 0.084 * side, mid[1] - 0.06, mid[2] - c * 0.084 * side]
      const tint = side === 1 ? 0x869e39 : 0x557331
      f.tri(root, edge, mid, 0x535125, tint, tint)
      f.tri(mid, edge, tip, tint, tint, 0xc0be52)
    }
  }
  return f.geometry()
}

function flowerGeometry() {
  const f = new Forms()
  f.rod([0, 0, 0], [0, 0.38, 0], 0.009, 0.008, 0x668540, 3)
  f.oval([0, 0.38, 0], [0.058, 0.038, 0.057], 0xffffff, 0)
  return f.geometry()
}

// Each field owns a small, fixed block of transforms and colours. The
// underlying vertex data is shared across the whole streaming window.
const tuft = tuftGeometry(143, 16)
const midTuft = tuftGeometry(143, midBlades)
const farTuft = tuftGeometry(143, farBlades)
const aloe = aloeGeometry()
const flower = flowerGeometry()
const pebble = new Forms()
pebble.oval([0, 0, 0], [1, 1, 1], 0xffffff, 0)
const stone = pebble.geometry()
const strawTint = new T.Color(0xfff4dd),
  leafTint = new T.Color(0x96bf60)
const stoneTint = new T.Color(0xad7951)
const gold = new T.Color(0xffc329),
  coral = new T.Color(0xff6634)

class Patch extends T.InstancedMesh {
  constructor(shape: T.BufferGeometry, capacity: number) {
    super(shape, shape === tuft ? blades : details, capacity)
    this.layers.set(groundDetailLayer)
    this.receiveShadow = true
    // Keep the larger leaf shadows. The contact shading pass already
    // handles the tiny pebbles, flower heads and individual grass blades.
    this.castShadow = shape === aloe
    this.customDepthMaterial = detailShadow
    this.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.count = 0
  }

  plant(matrix: T.Matrix4, tint?: T.Color) {
    if (this.count === this.instanceMatrix.count) return
    if (tint) this.setColorAt(this.count, tint)
    this.setMatrixAt(this.count++, matrix)
  }

  refresh() {
    this.visible = this.count > 0
    this.instanceMatrix.needsUpdate = true
    if (this.instanceColor) this.instanceColor.needsUpdate = true
    this.boundingSphere = null
  }
}

class Field {
  readonly meadow = new Meadow()
  readonly root = new T.Group()
  private grass = new Patch(tuft, 1270)
  private grassCount = 0
  private flowers = new Patch(flower, 320)
  private plants = new Patch(aloe, 40)
  private stones = new Patch(stone, 256)
  private patches = [this.grass, this.flowers, this.plants, this.stones]

  constructor(scene: T.Scene) {
    this.root.add(...this.patches)
    scene.add(this.root)
  }
  updateVisibility(x: number, z: number, density: number) {
    const distance = distanceToTile(x, z, this.root.position, fieldSize)
    this.root.visible = distance < range.groundCover.y + 2
    this.grass.geometry = distance >= farRange ? farTuft : distance >= midRange ? midTuft : tuft
    // Tufts are seeded in random order. Drawing a prefix thins the field
    // without disturbing flowers, wildlife or the layout on a return visit.
    const count = Math.round(this.grassCount * density)
    if (count > this.grass.count) this.grass.boundingSphere = null
    this.grass.count = count
    this.grass.visible = count > 0
  }
  fill(ix: number, iz: number) {
    this.meadow.reset(ix, iz, fieldSize)
    const rand = randomSeed(seedAt(ix, iz, 71))
    const ox = ix * fieldSize,
      oz = iz * fieldSize
    this.root.position.set(ox, 0, oz)
    for (const patch of this.patches) patch.count = 0
    const m = new T.Matrix4(),
      scale = new T.Vector3(),
      tint = new T.Color()
    for (let i = 0; i < 1270; i++) {
      const x = (ix + rand() - 0.5) * fieldSize,
        z = (iz + rand() - 0.5) * fieldSize
      const d = lakeDistance(x, z)
      if (d < 0.99) continue
      const trail = trailDistance(x, z) - trailWidth(x, z)
      const y = ground(x, z)
      const cave = region(cell(x), cell(z)).cave
      const apron = cave ? smooth(2.4, 4.7, Math.hypot(x - cave.mouth.x, z - cave.mouth.z)) : 1
      const density = 0.58 + 0.25 * Math.sin(x * 1.52 + z * 0.6) + 0.18 * Math.cos(z * 1.4 - x * 0.84)
      const wet = moisture(x, z)
      const green = smooth(1.38, 1.07, d) + 0.85 * wet + 0.36 * smooth(0.71, 0.95, density)
      const h =
        (0.54 + rand() * 0.9) *
        Math.max(0, 0.38 + density + 0.86 * Math.min(wet, 0)) *
        smooth(-0.49, 0.62, trail) *
        smooth(1, 1.14, d) *
        (1 - rockCover(x, z)) *
        apron
      if (h > 0.075) {
        const size = 0.51 + 0.93 * rand()
        m.makeRotationY(rand() * TAU)
          .scale(scale.set(size, h, size))
          .setPosition(x - ox, y - 0.018, z - oz)
        tint.copy(strawTint).lerp(leafTint, clamp(green, 0, 1))
        this.grass.plant(m, tint.multiplyScalar(0.85 + rand() * 0.47))
      }
      if (rand() < 0.009 && h > 0.35) {
        const size = 0.72 + rand() * 0.98
        m.makeRotationY(rand() * TAU)
          .scale(scale.setScalar(size))
          .setPosition(x - ox, y, z - oz)
        this.plants.plant(m)
      }
      if (rand() < 0.016 && h > 0.26) {
        this.meadow.flower(x + 0.36, y + 0.41, z + 0.36)
        const colour = rand() < 0.63 ? gold : coral
        for (let j = 0; j < 8; j++) {
          const bx = x - ox + rand() * 0.74,
            bz = z - oz + rand() * 0.71
          m.makeScale(1, (0.23 + rand() * 0.29) / 0.38, 1).setPosition(bx, y - 0.04, bz)
          this.flowers.plant(m, colour)
        }
      }
      if (rand() < (trail < 0 ? 0.29 : 0.043) && !rockCover(x, z)) {
        const size = trail < 0 ? 0.022 + rand() ** 3 * 0.087 : 0.07 + rand() ** 3 * 0.35
        scale.set(size, size * (0.21 + rand() * 0.48), size * 0.69)
        tint.copy(stoneTint).multiplyScalar(0.51 + rand() * 0.87)
        m.makeRotationY(rand() * TAU)
          .scale(scale)
          .setPosition(x - ox, y + 0.004, z - oz)
        this.stones.plant(m, tint)
      }
    }
    this.grassCount = this.grass.count
    for (const patch of this.patches) patch.refresh()
  }
}

export class Land {
  grassDensity = 1
  private readonly camp: Campsite
  private readonly drips: CanopyDrips
  private readonly meadow: MeadowLife
  private lastTime = 0
  private readonly sparePlanes: T.PlaneGeometry[] = []
  private terrain: ReturnType<typeof landscape>
  private fire: TorchFire
  private fields: Grid<Field>
  private readonly cleared: ReadonlySet<string>
  constructor(scene: T.Scene, cleared: ReadonlySet<string> = new Set()) {
    this.drips = new CanopyDrips(scene)
    this.meadow = new MeadowLife(scene)
    this.cleared = cleared
    this.fire = new TorchFire(scene, false)
    this.camp = new Campsite(scene, this.fire)
    this.terrain = landscape(scene, this.fire, this.sparePlanes)
    const spare: Field[] = []
    this.fields = new Grid(
      3,
      (ix, iz) => {
        const field = spare.pop() ?? new Field(scene)
        field.fill(ix, iz)
        return field
      },
      (field) => {
        field.root.visible = false
        spare.push(field)
      },
    )
  }
  update(x: number, z: number, t: number, weather: Weather, player?: Player, day = 1, zoom = 1) {
    const dt = Math.min(0.1, t - this.lastTime)
    this.lastTime = t
    if (player) {
      const { cat, lift } = player
      const path = pawPath.value
      if (Math.hypot(cat.x - path.x, cat.z - path.y) > 4 || lift > 0.38) path.set(cat.x, cat.z, cat.x, cat.z)
      path.set(cat.x, cat.z, damp(path.z, cat.x, 3.8, dt), damp(path.w, cat.z, 3.8, dt))
      const strength = smooth(0.1, 4, cat.speed) * smooth(0.43, 0, lift)
      pressure.value = damp(pressure.value, strength, strength > pressure.value ? 20 : 7, dt)
    } else pressure.value = 0
    streamOrigin.value.set(x, z)
    wind.value.set(t * 0.7 + weather.flow * 1.63, weather.wind)
    dampSoil.color.setRGB(1 - weather.wet * 0.36, 1 - weather.wet * 0.24, 1 - weather.wet * 0.11)
    const ix = cell(x),
      iz = cell(z)
    const rebuild = !this.terrain.get(ix, iz)
    const { horizon } = range
    const radius = Math.ceil(horizon / REGION)
    this.terrain.update(ix, iz, 1, radius)
    // Keep buffers for incoming tiles, but free the surplus when the player
    // shortens the view. The index buffers are shared by all live tiles.
    const incoming = (2 * radius + 1) ** 2 - this.terrain.size
    while (this.sparePlanes.length > incoming) this.sparePlanes.pop()!.setIndex(null).dispose()
    this.drips.update(this.terrain.values(), x, z, t, day, weather)
    this.fields.update(cell(x, fieldSize), cell(z, fieldSize), 1)
    const takeoff = player && this.meadow.update(this.fields.values(), player, t, day, weather)
    let preparedStrip = false
    for (const { group: tile, terrain, fill, trees, torches, caveId } of this.terrain.values()) {
      const distance = distanceToTile(x, z, tile.position, REGION)
      // Finish visible tiles immediately after a teleport or distance change.
      // Prepare the next ring in strips as the player travels.
      if (!terrain.visible) {
        const urgent = rebuild || distance < horizon
        if (urgent || !preparedStrip) {
          do {
            terrain.visible = !!fill.next().done
          } while (urgent && !terrain.visible)
          preparedStrip = true
        }
      }
      terrain.geometry.setIndex(distance < 30 ? nearIndices : distantIndices)
      if (caveId && torches.length && this.cleared.has(caveId)) {
        for (const torch of torches) this.fire.remove(torch)
        torches.length = 0
      }
      for (const { mesh, model, instances } of trees) {
        const { min, max } = mesh.boundingBox!
        mesh.visible = withinRange(
          x - tile.position.x,
          z - tile.position.z,
          min.x,
          max.x,
          min.z,
          max.z,
          range.landscape.y + 5,
        )
        if (!mesh.visible) continue
        // Keep a whole batch detailed while any tree is close, including
        // through a zoom lens. A four-metre band prevents repeated switches.
        const margin = mesh.geometry === model.shape ? 4 : 0
        const minimum = model.kind === 'fanPalm' ? 48 : 26
        let next = model.distant
        for (const tree of instances) {
          const reach = Math.max(minimum, tree.size * 31) * zoom + margin
          if ((tree.x - x) ** 2 + (tree.z - z) ** 2 < reach * reach) {
            next = model.shape
            break
          }
        }
        // Switch before rendering so shadows and water see the same crown.
        if (mesh.geometry !== next) {
          mesh.geometry = next
          mesh.boundingSphere = null
        }
      }
    }
    const site = player?.camp
    this.camp.update(site, x, z)
    if (site) clearing.value.set(site.x - Math.sin(site.yaw) * 0.92, site.z - Math.cos(site.yaw) * 0.92, 1)
    else clearing.value.z = 0
    this.fire.update(x, z, t, weather.wind)
    for (const field of this.fields.values()) field.updateVisibility(x, z, this.grassDensity)
    return takeoff
  }
}
