import * as T from 'three'
import { footfall } from '../game/footsteps.ts'
import { smooth, TAU } from '../game/math.ts'
import type { Actor, Player } from '../game/player.ts'
import { localLake, waterDepth } from '../game/terrain.ts'

// Each footfall leaves one expanding crest and a fan of falling droplets.
// All crests stay at the lake level where the step was taken.
export class Splashes {
  private waves = Array.from({ length: 24 }, () => ({
    x: 0,
    y: 0,
    z: 0,
    start: -10,
    force: 0,
    yaw: 0,
    side: 0,
  }))
  private cursor = 0
  private paws = 0
  private boots = 0
  private airborne = false
  private matrix = new T.Matrix4()
  private color = new T.Color()
  private rings = new T.InstancedMesh(
    new T.RingGeometry(0.935, 1, 32).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
    this.waves.length,
  )
  private spray = new T.InstancedMesh(
    new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({ transparent: true, opacity: 0.88, depthWrite: false }),
    8 * this.waves.length,
  )
  constructor(scene: T.Scene) {
    for (const mesh of [this.rings, this.spray]) {
      mesh.frustumCulled = mesh.visible = false
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      scene.add(mesh)
    }
  }
  private step(actor: Actor, t: number, stride: number, landing: boolean, paws: boolean) {
    const lake = localLake(actor.x, actor.z)
    if (!lake || waterDepth(actor.x, actor.z) < 0.008) return
    const force = landing ? 1 : 0.19 + 0.72 * smooth(0, 14, actor.speed)
    const c = Math.cos(actor.yaw),
      s = Math.sin(actor.yaw)
    for (let i = 0; i < (landing ? 4 : paws ? 2 : 1); i++) {
      const side = (stride + i) & 1 ? 1 : -1
      // At a trot, diagonal feet touch down together. In a gallop the
      // leading pair alternates with the hind paws. Offset the two hits.
      const rear = landing ? i >= 2 : actor.speed > 7 ? (stride & 1) === 1 : i === 1
      const forward = paws ? (rear ? -0.5 : 0.46) : 0.29
      const across = side * (paws ? 0.21 : 0.08)
      const wave = this.waves[this.cursor]!
      this.cursor = (this.cursor + 1) % this.waves.length
      wave.x = actor.x + across * c - s * forward
      wave.z = actor.z - across * s - c * forward
      wave.y = lake.level + 0.021
      wave.start = t + 0.026 * i
      wave.yaw = actor.yaw
      wave.side = side
      wave.force = force * (paws && rear ? 0.8 : 1)
    }
  }
  update(player: Player, t: number, day: number) {
    const { cat, girl, lift } = player
    const paws = Math.floor(cat.stride / Math.PI),
      boots = footfall(girl.stride)
    if (!lift && (this.airborne || (cat.speed > 0.15 && paws !== this.paws)))
      this.step(cat, t, paws, this.airborne, true)
    if (!player.mounted && !player.hopping && girl.speed > 0.15 && boots !== this.boots)
      this.step(girl, t, boots, false, false)
    this.airborne = lift > 0
    this.paws = paws
    this.boots = boots
    const { rings, spray, matrix, color } = this
    rings.count = spray.count = 0
    const light = 0.21 + day * 0.79
    for (const w of this.waves) {
      const age = t - w.start
      if (age < 0 || age >= 1) continue
      const r = 0.12 + (1 - (1 - age) ** 2) * (0.72 + w.force * 0.72)
      const glow = light * (1 - age) ** 2
      rings.setMatrixAt(rings.count, matrix.makeScale(r, 1, r).setPosition(w.x, w.y, w.z))
      rings.setColorAt(rings.count++, color.setRGB(0.55 * glow, glow, 1.3 * glow))
      for (let j = 0; j < 8; j++) {
        const angle = w.yaw + w.side * (0.39 + j * 0.29)
        const height = age * (1.55 + w.force * 2.7 + 0.71 * Math.sin(j * TAU * 0.39) - 6.5 * age)
        if (height <= 0) continue
        const reach = age * (1 + w.force * 1.5) * (0.76 + 0.25 * Math.cos(j * 2.3))
        const size = (0.019 + w.force * 0.028) * (1 - 0.8 * age)
        matrix.makeScale(size, size * (1.25 + Math.abs(0.55 - age) * 2.1), size)
        matrix.setPosition(w.x + Math.sin(angle) * reach, w.y + height, w.z + Math.cos(angle) * reach)
        spray.setMatrixAt(spray.count, matrix)
        spray.setColorAt(spray.count++, color.setRGB(light * (0.5 + j * 0.065), light, light * 1.36))
      }
    }
    for (const mesh of [rings, spray]) {
      mesh.visible = mesh.count > 0
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true
    }
  }
}
