import * as T from 'three'
import { clamp, mix } from '../game/math.ts'
import type { Player } from '../game/player.ts'
import { waterDepth } from '../game/terrain.ts'
import { groundDetailLayer } from './fade.ts'

// Separate from the chase rig so zooming or looking backwards never
// changes steering, the follow distance or the locked mobile camera.
export class FieldCamera {
  readonly camera = new T.PerspectiveCamera(54, 1, 0.065, 620)
  active = false
  yaw = 0
  private pitch = 0
  private free = false
  private underground = false
  private inTent = false

  constructor() {
    this.camera.layers.enable(groundDetailLayer)
    this.camera.rotation.order = 'YXZ'
  }

  centre() {
    this.free = false
  }

  magnify(factor: number) {
    this.camera.zoom = clamp(factor * this.camera.zoom, 1, 8)
  }

  pan(dx: number, dy: number, height: number) {
    const sensitivity = (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / (height * this.camera.zoom)
    this.free = true
    this.yaw -= dx * sensitivity
    this.pitch = clamp(this.pitch - dy * sensitivity, -1.52, 1.52)
  }

  update(player: Player, aspect: number) {
    if (this.underground !== !!player.dungeon || this.inTent !== player.inTent) {
      this.underground = !!player.dungeon
      this.inTent = player.inTent
      this.centre()
    }
    const { girl, cat, seat, sitPose } = player
    const x = mix(girl.x, cat.x, seat)
    const z = mix(girl.z, cat.z, seat)
    const eye = mix(1.23 - 0.56 * sitPose, 1.98, seat)
    const surface = player.dungeon ? 0 : waterDepth(x, z)
    const camera = this.camera
    camera.position.set(x, (player.flightY ?? player.elevation(x, z)) + Math.max(surface + 0.24, eye), z)
    if (!this.free) {
      this.yaw = player.focus.yaw
      this.pitch = -0.062 - 0.08 * sitPose
    }
    camera.rotation.set(this.pitch, this.yaw, 0)
    camera.aspect = aspect
    // Keep a useful horizontal field of view on a phone held upright.
    camera.fov = clamp((360 / Math.PI) * Math.atan(0.51 / Math.min(1, aspect)), 54, 94)
    camera.updateProjectionMatrix()
    return camera
  }
}
