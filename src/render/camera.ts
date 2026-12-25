import * as T from 'three'
import { clamp, damp, mix, smooth, turn } from '../game/math.ts'
import type { Player } from '../game/player.ts'
import { ground, cell, region, trunkRadius } from '../game/terrain.ts'

export class ChaseCamera {
  camera = new T.PerspectiveCamera(49, 1, 0.065, 620)
  yaw = 0
  pitch = 0.092
  zoom = 6.05
  private radius = this.zoom
  private anchor = new T.Vector3(0, 1.78, 0)
  private fov = 49
  private lift = 0
  private followPitch = 0
  private following = false
  private dragging = false
  private orbitDelay = 0

  startOrbit() {
    this.dragging = true
  }
  endOrbit() {
    this.dragging = false
  }

  orbit(dx: number, dy: number) {
    this.following = false
    this.orbitDelay = 1.1
    this.yaw -= dx * 0.005
    this.pitch = clamp(this.pitch + dy * 0.004, -0.22, 1.24)
  }
  resize(w: number, h: number) {
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }
  update(player: Player, dt: number, boost = 0) {
    const { cat, girl, seat, focus } = player
    const moving = focus.speed > 0.08 || Math.abs(player.steering) > 0.01
    if (!this.dragging) {
      // Free look at rest lasts until the next movement. During travel it
      // gives the player a moment to look sideways before easing back.
      this.orbitDelay = moving ? Math.max(0, this.orbitDelay - dt) : 0
      if (moving && this.orbitDelay === 0) this.following = true
      if (this.following) this.yaw = turn(this.yaw, focus.yaw, 7.5, dt)
    }
    const x = mix(girl.x, cat.x, seat),
      z = mix(girl.z, cat.z, seat)
    // When orbiting at close range, frame the mount as well as the rider.
    const mountedHeight = mix(1.32, 1.78, smooth(4.2, 6, this.zoom))
    const y = ground(x, z) + mix(1.09, mountedHeight, seat) + player.lift * 0.61
    this.anchor.x = damp(this.anchor.x, x, 19, dt)
    this.anchor.y = damp(this.anchor.y, y, 10, dt)
    this.anchor.z = damp(this.anchor.z, z, 19, dt)
    // Lift the view above the companion on foot. Keep the rider's head and
    // the next stretch of ground in frame at speed, without tracking stride bob.
    const elevation = this.following ? mix(0.21, 0.064, seat) : 0
    this.followPitch = damp(this.followPitch, elevation, 5.5, dt)
    const pitch = clamp(this.pitch + this.followPitch, -0.22, 1.24)
    const dir = new T.Vector3(
      Math.sin(this.yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(this.yaw) * Math.cos(pitch),
    )
    this.zoom = clamp(this.zoom, 2.38, 11)
    let target = this.zoom * mix(this.following ? 0.94 : 0.81, 1, seat)
    // Keep the camera in front of nearby trunks and boulders when orbiting.
    const a = this.anchor
    for (let i = cell(x - 16); i <= cell(x + 16); i++)
      for (let j = cell(z - 16); j <= cell(z + 16); j++) {
        const { trees } = region(i, j)
        for (const tree of trees) {
          if (Math.abs(tree.x - x) > 13 || Math.abs(tree.z - z) > 13) continue
          const clearance = Math.max(0.64, trunkRadius(tree) + 0.23)
          const d = (tree.x - a.x) * dir.x + (tree.z - a.z) * dir.z
          if (
            d > 0 &&
            d < target + clearance &&
            Math.hypot(a.x + dir.x * d - tree.x, a.z + dir.z * d - tree.z) < clearance
          )
            target = Math.max(1.2, d - clearance)
        }
      }
    // Raise the view over ledges behind the rider. The same surface also
    // supports the paws, so standing on a slab never collapses the zoom.
    let up = dir.y
    for (let d = 1.2; d < target; d += 0.38) {
      const top = ground(a.x + dir.x * d, a.z + dir.z * d) + 0.26
      up = Math.max(up, (top - a.y) / d)
    }
    this.lift = damp(this.lift, clamp(up - dir.y, 0, 1.1), 14, dt)
    dir.y += this.lift
    dir.normalize()
    this.radius = damp(this.radius, target, 14, dt)
    const cam = this.camera
    cam.position.copy(a).addScaledVector(dir, this.radius)
    cam.position.y = Math.max(cam.position.y, ground(cam.position.x, cam.position.z) + 0.37)
    cam.lookAt(a)
    this.fov = damp(this.fov, 49 + focus.speed * 0.38 + boost * 4, 6, dt)
    cam.fov = this.fov + Math.max(0, 1 - cam.aspect) * 23
    cam.updateProjectionMatrix()
  }
}
