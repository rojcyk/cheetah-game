import * as T from 'three'
import { clamp, damp, mix, smooth, turn, type Point } from '../game/math.ts'
import type { Player } from '../game/player.ts'
import { floorY } from '../game/passage.ts'
import { obstacles, obstacleRadius } from '../game/terrain.ts'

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
  arrive(player: Player) {
    const { x, z, yaw } = player.focus
    this.anchor.set(x, player.elevation(x, z) + (player.mounted ? 1.78 : 1.09), z)
    this.yaw = yaw
    this.pitch = 0.092
    this.followPitch = this.lift = this.orbitDelay = 0
    this.radius = player.dungeon ? 4.7 : this.zoom
    this.following = false
  }

  resize(w: number, h: number) {
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }
  update(player: Player, dt: number, boost = 0, nearbyAnimal?: Point) {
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
    const y = player.elevation(x, z) + mix(1.09, mountedHeight, seat) + player.lift * 0.61
    // Look past the rider's shoulder so the animal stays visible at the gate.
    const gateZ = player.dungeon?.plan.gate.z ?? 0
    const reveal = player.dungeon
      ? smooth(gateZ + 12, gateZ + 5, z) * smooth(gateZ - 3, gateZ + 2, z) * Math.max(0, Math.cos(this.yaw))
      : 0
    let shoulder = reveal * Math.min(0.94, this.camera.aspect * 1.35)
    let across = 0
    // On a narrow phone, share the frame with a nearby animal. Only
    // shift the framing sideways, leaving steering and free look alone.
    if (nearbyAnimal && this.camera.aspect < 0.9 && !this.dragging) {
      const dx = nearbyAnimal.x - x,
        dz = nearbyAnimal.z - z
      const sin = Math.sin(this.yaw),
        cos = Math.cos(this.yaw)
      const amount =
        smooth(0.9, 0.44, this.camera.aspect) *
        smooth(9, 5, Math.hypot(dx, dz)) *
        smooth(-3, 0, -sin * dx - cos * dz)
      const shift = clamp((cos * dx - sin * dz) * 0.45, -1.18, 1.18) * amount
      shoulder += cos * shift
      across = -sin * shift
    }
    this.anchor.x = damp(this.anchor.x, x + shoulder, 19, dt)
    this.anchor.y = damp(this.anchor.y, y, 10, dt)
    this.anchor.z = damp(this.anchor.z, z + across, 19, dt)
    // Lift the view above the companion on foot. Keep the rider's head and
    // the next stretch of ground in frame at speed, without tracking stride bob.
    const elevation = this.following ? mix(0.21, 0.064, seat) : 0
    // Give the rider a view over the hat as a fork comes into sight.
    const fork =
      player.dungeon && this.following ? smooth(24, 9, player.dungeon.plan.junctionDistance(focus)) : 0
    this.followPitch = damp(this.followPitch, elevation + reveal * 0.17 + fork * 0.135, 5.5, dt)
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
    if (player.dungeon) {
      target = Math.min(target, 5.65)
      for (let d = 0.65; d < target; d += 0.1) {
        const z = a.z + dir.z * d
        if (!player.dungeon.plan.inside(a.x + dir.x * d, z, 0.75) || a.y + dir.y * d > floorY(z) + 4.4) {
          target = d - 0.1
          break
        }
      }
    } else
      for (const object of obstacles({ x, z }, 13)) {
        const clearance = Math.max(0.64, obstacleRadius(object) + 0.23)
        const d = (object.x - a.x) * dir.x + (object.z - a.z) * dir.z
        if (
          d > 0 &&
          d < target + clearance &&
          Math.hypot(a.x + dir.x * d - object.x, a.z + dir.z * d - object.z) < clearance
        )
          target = Math.max(1.2, d - clearance)
      }
    // Raise the view over ledges behind the rider. The same surface also
    // supports the paws, so standing on a slab never collapses the zoom.
    let up = dir.y
    for (let d = 1.2; d < target; d += 0.38) {
      const top = player.elevation(a.x + dir.x * d, a.z + dir.z * d) + 0.26
      up = Math.max(up, (top - a.y) / d)
    }
    this.lift = damp(this.lift, clamp(up - dir.y, 0, 1.1), 14, dt)
    dir.y += this.lift
    dir.normalize()
    this.radius = damp(this.radius, target, 14, dt)
    if (player.dungeon) this.radius = Math.min(this.radius, target)
    const cam = this.camera
    cam.position.copy(a).addScaledVector(dir, this.radius)
    cam.position.y = Math.max(cam.position.y, player.elevation(cam.position.x, cam.position.z) + 0.37)
    // When a wall cuts the boom short, rise above the hat instead
    // of putting the camera inside the rider.
    if (player.dungeon && this.radius < 2.1)
      cam.position.y = Math.max(cam.position.y, a.y + 2.6 * smooth(2.1, 0.55, this.radius))
    cam.lookAt(a)
    this.fov = damp(this.fov, 49 + focus.speed * 0.38 + boost * 4, 6, dt)
    cam.fov = this.fov + Math.max(0, 1 - cam.aspect) * (23 + fork * 18)
    cam.updateProjectionMatrix()
  }
}
