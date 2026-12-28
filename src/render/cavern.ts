import * as T from 'three'
import { randomSeed, distance, smooth, mix } from '../game/math.ts'
import { floorY, gateHalfWidth, torchHeight, type CavePlan } from '../game/passage.ts'
import type { Player } from '../game/player.ts'
import type { Dungeon } from '../game/dungeon.ts'
import { Fauna } from '../models/animals.ts'
import { Forms } from '../models/forms.ts'
import { CaveLife } from './caveLife.ts'
import { rescueHeart, type HeartTarget } from './rescueHeart.ts'
import { TorchFire } from './fire.ts'
import { streamOrigin } from './fade.ts'
import { gallerySize, galleries } from './galleries.ts'
import { springTime } from './spring.ts'

const skylightTints = {
  roots: 0xfff4bc,
  quartz: 0xb1dcff,
  mushrooms: 0xffdfbd,
  bones: 0xffd5a5,
  spring: 0xb8ffef,
}

// A timber hurdle across the final alcove. Its two halves swing away
// into the rock as the animal starts for the opening.
function gates(scene: T.Scene) {
  const frame = new T.Group()
  scene.add(frame)
  const posts = new Forms()
  const leaves = [-1, 1].map((side) => {
    const f = new Forms()
    for (let i = 0; i < 5; i++) {
      const x = -side * (0.22 + 0.48 * i)
      f.rod([x, 0.09, 0], [x, 1.17 + Math.sin(i * 9.31) * 0.07, 0], 0.078, 0.069, i % 2 ? 0x764026 : 0x9a5630)
      f.rod([x, 1.09, 0], [x, 1.27 + Math.sin(i * 9.31) * 0.07, 0], 0.079, 0.012, 0xdd914e)
    }
    for (const h of [0.28, 0.92]) {
      f.rod([0, h, 0.05], [-side * 2.39, h, 0.05], 0.085, 0.085, 0x4c2630)
      for (const x of [0.22, 2.14])
        f.rod([-side * x, h - 0.09, 0], [-side * x, h + 0.09, 0], 0.131, 0.128, 0xdc9837)
    }
    f.rod([-side * 0.16, 0.27, 0.09], [-side * 2.27, 0.93, 0.09], 0.053, 0.055, 0x985032)
    const mesh = f.build(frame)
    mesh.scale.set(gateHalfWidth / 2.42, 0.78, 1)
    mesh.position.set(side * gateHalfWidth, 0, 0)
    for (let j = 0; j < 5; j++) {
      const x = side * (gateHalfWidth + j * 0.65)
      posts.rod([x, -0.22, 0], [x, 1.6, 0], 0.16, 0.117, 0x623929)
      for (const h of [0.42, 1.14]) {
        posts.rod([x, h - 0.055, 0], [x, h + 0.055, 0], 0.161, 0.16, 0xd3984b)
        if (j) posts.rod([x, h, 0], [x - side * 0.65, h, 0], 0.061, 0.061, 0x946043)
      }
    }
    return mesh
  })
  posts.build(frame)
  return { frame, leaves }
}

// A backlit silhouette beyond the threshold, in one draw. Keep the
// savanna's tiles and animals out of the underground render pass.
function lookout(scene: T.Scene) {
  const view = new Forms()
  const rand = randomSeed(2903)
  const sand = 0xeaa15d
  view.tri([-24, 0.72, 7.8], [24, 0.72, 7.8], [-24, 1.1, 35], sand)
  view.tri([-24, 1.1, 35], [24, 0.72, 7.8], [24, 1.1, 35], sand)
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 7
    view.oval([x, -1.23, 29 + rand() * 3], [8, 3 + rand() * 3.2, 5], 0xd18d70, 1)
  }
  for (const [x, z, h] of [
    [-4.3, 17, 4.7],
    [3.6, 22, 3.8],
    [7.2, 20, 5.1],
  ] as const) {
    const bark = 0x6a4041
    view.rod([x, 0.6, z], [x - 0.18, h * 0.68, z], 0.19, 0.11, bark)
    for (let i = 0; i < 5; i++) {
      const u = (i - 2) * 1.13
      const top = h - 0.15 * Math.abs(u) + rand() * 0.39
      view.rod([x - 0.18, h * 0.65, z], [x + u, top, z], 0.1, 0.04, bark)
      view.oval([x + u, top, z + rand()], [1.82, 0.46, 1.5], i % 2 ? 0x93512d : 0x9b622f, 1)
    }
  }
  for (let i = 0; i < 180; i++) {
    const x = rand() * 20 - 10,
      z = rand() * 6 + 8
    view.tri([x, 0.72, z], [x + 0.12, 0.72, z], [x + 0.22, 0.86 + rand() * 0.48, z], 0xc87938)
  }
  const material = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, fog: false })
  view.build(scene, material, false)
  return material
}

function halo() {
  const pixels = new Uint8Array(64 * 64 * 4)
  for (let i = 0; i < 4096; i++) {
    const r = Math.hypot((i % 64) - 31.5, Math.floor(i / 64) - 31.5) / 32
    pixels.set([255, 255, 255, Math.round(255 * Math.max(0, 1 - r) ** 3)], i * 4)
  }
  const texture = new T.DataTexture(pixels, 64, 64)
  texture.magFilter = T.LinearFilter
  texture.needsUpdate = true
  return texture
}

const dustTile = 16

export class Cavern {
  readonly scene = new T.Scene()
  readonly fauna = new Fauna(this.scene, true)
  private heart = rescueHeart(this.scene)
  private horizon = lookout(this.scene)
  private halo = halo()
  private fire = new TorchFire(this.scene, true)
  private galleries?: ReturnType<typeof galleries>
  private plan?: CavePlan
  private skylight = new T.PointLight(0xffeed2, 0, 17, 2)
  private sky = new T.Mesh(
    new T.PlaneGeometry(150, 90),
    new T.MeshBasicMaterial({ fog: false, side: T.DoubleSide }),
  )
  private chamberLight = new T.PointLight(0xffcb98, 0, 18, 2)
  private entrance = new T.PointLight(0xffd798, 98, 12)
  private shade = new T.MeshBasicMaterial({
    color: 0x12091d,
    transparent: true,
    map: this.halo,
    depthWrite: false,
    opacity: 0.91,
  })
  private life = new CaveLife(this.scene, this.shade)
  private shadows = [0, 1, 2].map(() => {
    const mesh = new T.Mesh(new T.PlaneGeometry(1, 1), this.shade)
    mesh.rotation.x = -Math.PI / 2 - Math.atan(0.095)
    this.scene.add(mesh)
    return mesh
  })
  private doors = gates(this.scene)
  private dust: T.Points
  constructor() {
    const scene = this.scene
    scene.add(this.skylight)
    scene.fog = new T.FogExp2(0x322438, 0.041)
    // Long sightlines end in the cave fog. Only the opening at +Z
    // should expose the bright sky behind the distant savanna.
    scene.background = scene.fog.color
    this.sky.position.z = 40
    scene.add(this.sky, this.chamberLight)
    const rim = new T.DirectionalLight(0x98caff, 0.94)
    rim.position.set(1, 4, -3)
    this.entrance.position.set(0, 3.5, 3.8)
    const roof = new T.PointLight(0x70cfff, 92, 12)
    roof.position.set(0, floorY(-3) + 5.2, -3.8)
    const rescueLight = new T.PointLight(0xffcd86, 12, 6)
    rescueLight.position.set(0.2, floorY(-1) + 2.6, -1)
    this.doors.frame.add(roof, rescueLight)
    scene.add(new T.HemisphereLight(0xafafff, 0x945462, 0.44), rim, this.entrance)
    const rand = randomSeed(7341),
      motes = []
    // Tile one cloud so crossing a cell only moves motes beyond the fog.
    for (let i = 0; i < 105; i++) {
      const x = rand() * dustTile,
        z = rand() * dustTile,
        y = rand() * 5
      for (let u = -2; u < 2; u++)
        for (let v = -2; v < 2; v++) {
          const depth = z + v * dustTile
          motes.push(x + u * dustTile, floorY(depth) + y, depth)
        }
    }
    this.dust = new T.Points(
      new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(motes, 3)),
      new T.PointsMaterial({
        color: 0xffd997,
        map: this.halo,
        size: 0.084,
        transparent: true,
        opacity: 0.52,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    )
    scene.add(this.dust)
  }
  update(
    room: Dungeon,
    player: Player,
    t: number,
    day: number,
    camera: T.PerspectiveCamera,
    target?: HeartTarget,
  ) {
    const focus = player.focus
    const plan = room.plan
    if (!this.galleries || this.plan?.seed !== plan.seed) {
      this.plan = plan
      this.galleries?.clear()
      this.fire.clear()
      this.doors.frame.position.set(plan.gate.x, floorY(plan.gate.z), plan.gate.z)
      this.life.populate(plan)
      this.galleries = galleries(this.scene, plan)
      for (const { x, z } of plan.torchSites)
        this.fire.add(x, floorY(z) + torchHeight, z, z <= plan.gate.z ? 26 : 46)
    }
    this.galleries.update(Math.floor(focus.x / gallerySize), Math.floor(focus.z / gallerySize), 1)
    springTime.value = t
    this.life.update(focus, t)
    this.fire.update(focus.x, focus.z, t)
    // Only one fork can be close enough to illuminate. The light falls
    // onto the rock and plants from overhead, like a break in the roof.
    this.skylight.intensity = 0
    let nearest = 34
    for (const { kind, outcrop, facing } of plan.junctions) {
      const d = distance(outcrop, focus)
      if (d >= nearest) continue
      nearest = d
      this.skylight.position.set(
        outcrop.x + Math.sin(facing) * 4,
        floorY(outcrop.z) + 6.5,
        outcrop.z + Math.cos(facing) * 4,
      )
      this.skylight.color.setHex(skylightTints[kind])
      this.skylight.intensity = (kind === 'roots' ? 124 + day * 90 : 152) * smooth(24, 11, d)
    }
    this.chamberLight.intensity = 0
    for (const pillar of plan.pillars) {
      const d = distance(focus, pillar)
      if (d > 32) continue
      this.chamberLight.position.set(
        mix(pillar.x, plan.uphill(pillar.z).x, 0.44),
        floorY(pillar.z) + 5.5,
        pillar.z + 2.7,
      )
      this.chamberLight.color.setHex(plan.seed % 2 ? 0xffbe86 : 0xa2c8f2)
      this.chamberLight.intensity = 99 * smooth(32, 18, d)
    }
    this.entrance.intensity = 8 + day * 90
    this.horizon.color.setRGB(0.13 + day, 0.25 + day, 0.76 + day * 0.24)
    this.sky.visible = focus.z > -42
    this.sky.material.color.setRGB(0.088 + day * 1.4, 0.157 + day * 0.77, 0.38 + day * 0.08)
    const actors = [player.cat, player.mounted ? undefined : player.girl, room.animals[0]]
    this.shadows.forEach((mesh, i) => {
      const actor = actors[i]
      mesh.visible = !!actor
      if (!actor) return
      mesh.position.set(actor.x, floorY(actor.z) + 0.012, actor.z)
      mesh.rotation.z = actor.yaw
      const scale = i === 0 ? 1 / (1 + player.lift * 0.35) : i === 1 ? 0.48 : actor.clearance
      mesh.scale.set(2.85 * scale, 4.7 * scale, 1)
    })
    streamOrigin.value.set(focus.x, focus.z)
    this.fauna.update(room.animals, focus, t)
    this.heart(room, this.fauna, camera, target)
    const x = Math.round(focus.x / dustTile) * dustTile,
      z = Math.round(focus.z / dustTile) * dustTile
    this.dust.position.set(x + 0.26 * Math.sin(t * 0.36), floorY(z) + 0.18 * Math.sin(t * 0.59), z)
    this.doors.leaves[0]!.rotation.y = room.gate * 1.52
    this.doors.leaves[1]!.rotation.y = -room.gate * 1.52
  }
}
