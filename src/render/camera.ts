import * as T from 'three'
import { clamp, damp, distance, mix, smooth, turn, type Point } from '../game/math.ts'
import type { Player } from '../game/player.ts'
import { floorY } from '../game/passage.ts'
import { obstacles, obstacleRadius, waterDepth } from '../game/terrain.ts'
import { groundDetailLayer } from './fade.ts'

export class ChaseCamera {
  camera = new T.PerspectiveCamera(49, 1, 0.065, 620)
  yaw = 0
  pitch = 0.092
  private zoom = 6.05
  private radius = this.zoom
  private anchor = new T.Vector3(0, 1.78, 0)
  private fov = 49
  private lift = 0
  private followPitch = 0
  private following = false
  private dragging = false
  private lastCamp?: Player['camp']
  private framingCamp = false
  private wasSitting = false
  private campBlend = 0
  private tentLook?: { outsideYaw: number; yaw: number; pitch: number }
  private orbitDelay = 0
  private meetingYaw?: number
  private manualMeeting = false
  readonly locked: boolean

  constructor(mode: 'locked' | 'orbit' = 'orbit') {
    this.locked = mode === 'locked'
    this.camera.layers.enable(groundDetailLayer)
  }

  startOrbit() {
    if (this.locked) return
    if (!this.tentLook) this.framingCamp = false
    this.dragging = true
  }
  endOrbit() {
    this.dragging = false
  }

  orbit(dx: number, dy: number) {
    if (this.locked) return
    if (this.tentLook) {
      const look = this.tentLook
      look.yaw = clamp(look.yaw - dx * 0.004, -0.5, 0.5)
      look.pitch = clamp(look.pitch - dy * 0.003, -0.36, 0.4)
      return
    }
    this.following = false
    this.orbitDelay = 1.1
    this.yaw -= dx * 0.005
    this.pitch = clamp(this.pitch + dy * 0.004, -0.22, 1.24)
  }
  scroll(deltaY: number) {
    if (!this.locked && !this.tentLook) {
      this.framingCamp = false
      this.zoom = clamp(this.zoom + deltaY * 0.006, 2.38, 11)
    }
  }
  arrive(player: Player) {
    this.tentLook = undefined
    this.meetingYaw = undefined
    this.manualMeeting = false
    const { x, z, yaw } = player.focus
    this.anchor.set(x, player.elevation(x, z) + (player.mounted ? 1.78 : 1.09), z)
    this.yaw = yaw
    this.pitch = 0.092
    this.followPitch = this.lift = this.orbitDelay = 0
    this.radius = player.dungeon ? 4.7 : this.zoom
    this.following = false
    this.campBlend = 0
    this.framingCamp = false
  }

  resize(w: number, h: number) {
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  private insideTent(player: Player) {
    // Keep the outside camera parked at the fire. Orbiting here only
    // turns the head, so the eye can never pass through the canvas.
    const look = (this.tentLook ??= { outsideYaw: this.yaw, yaw: 0, pitch: 0 })
    const { x, z, yaw } = player.girl
    const cam = this.camera
    this.yaw = yaw + look.yaw
    cam.position.set(x, player.elevation(x, z) + 0.63, z)
    cam.rotation.set(-0.095 + look.pitch, this.yaw, 0, 'YXZ')
    // Keep both sides of the doorway in view on portrait screens.
    cam.fov = clamp((2 * Math.atan(0.82 / cam.aspect) * 180) / Math.PI, 63, 117)
    cam.updateProjectionMatrix()
  }

  update(player: Player, dt: number, boost = 0, follower?: Point, merchant?: Point) {
    if (player.inTent) return this.insideTent(player)
    if (this.tentLook) {
      this.yaw = this.tentLook.outsideYaw
      this.tentLook = undefined
    }
    const { cat, girl, seat, focus } = player
    const moving = focus.speed > 0.08 || Math.abs(player.steering) > 0.01
    const camp = player.dungeon ? undefined : player.camp
    if (camp !== this.lastCamp || (player.sitting && !this.wasSitting)) {
      this.lastCamp = camp
      this.framingCamp = !!camp
    }
    this.wasSitting = player.sitting
    if (moving || player.mounted || this.dragging) this.framingCamp = false
    this.campBlend = damp(this.campBlend, this.framingCamp ? 1 : 0, 4.2, dt)
    const frame = camp ? this.campBlend : 0
    // A head-on meeting hides the merchant directly behind the rider.
    // Once stopped, ease to the nearer side until both faces are visible.
    // A manual orbit or a step away releases this framing.
    if (!merchant || moving) this.manualMeeting = false
    else if (this.dragging) this.manualMeeting = true
    if (!merchant || moving || this.manualMeeting || this.framingCamp) this.meetingYaw = undefined
    else if (this.meetingYaw === undefined) {
      const bearing = Math.atan2(focus.x - merchant.x, focus.z - merchant.z)
      const delta = Math.atan2(Math.sin(this.yaw - bearing), Math.cos(this.yaw - bearing))
      const gap = distance(merchant, focus)
      // On touch screens aim for 1.25 m of lateral clearance for the rider's
      // hat. Limit the turn at very close range and skip it for side views.
      const separation = this.locked ? Math.asin(Math.min(0.7, 1.25 / gap)) : clamp(1.65 / gap, 0.37, 0.77)
      const correction = Math.max(0, separation - Math.abs(delta))
      this.meetingYaw = this.yaw + (delta < 0 ? -correction : correction)
    }
    if (!this.dragging) {
      // Free look at rest lasts until the next movement. During travel it
      // gives the player a moment to look sideways before easing back.
      this.orbitDelay = moving ? Math.max(0, this.orbitDelay - dt) : 0
      if (moving && this.orbitDelay === 0) this.following = true
      if (this.framingCamp && camp) this.yaw = turn(this.yaw, camp.yaw + 0.1, 4, dt)
      else if (this.meetingYaw !== undefined) {
        // The target is already on the nearest arc. Finish once the remaining
        // shift is subpixel so the map and prompt can stop following the turn.
        this.yaw =
          Math.abs(this.meetingYaw - this.yaw) < 0.001
            ? this.meetingYaw
            : damp(this.yaw, this.meetingYaw, 4.2, dt)
      } else if (this.following) this.yaw = turn(this.yaw, focus.yaw, 7.5, dt)
    }
    const hasFollower = camp && follower && distance(camp, follower) < 7
    const centerX = hasFollower ? mix(camp.x, follower.x, 0.22) : (camp?.x ?? girl.x)
    const centerZ = hasFollower ? mix(camp.z, follower.z, 0.22) : (camp?.z ?? girl.z)
    const x = mix(mix(girl.x, cat.x, seat), centerX, frame),
      z = mix(mix(girl.z, cat.z, seat), centerZ, frame)
    // When orbiting at close range, frame the mount as well as the rider.
    const mountedHeight = mix(1.32, 1.78, smooth(4.2, 6, this.zoom))
    // Soften the upward hop without pulling the view down toward a receding cliff.
    const offset = player.jumpOffset
    const y =
      (player.flightY ?? player.elevation(x, z)) -
      0.39 * Math.max(0, offset) +
      mix(mix(1.09 - player.sitPose * 0.39, mountedHeight, seat), 0.64, frame)
    // Look past the rider's shoulder so the animal stays visible at the gate.
    const gateZ = player.dungeon?.plan.gate.z ?? 0
    const reveal = player.dungeon
      ? smooth(gateZ + 12, gateZ + 5, z) * smooth(gateZ - 3, gateZ + 2, z) * Math.max(0, Math.cos(this.yaw))
      : 0
    // On touch devices keep the rider on the centre line, including during
    // turns. Smooth the height and heading without letting the aim drift.
    const shoulder = reveal * Math.min(0.94, this.camera.aspect * 1.35)
    this.anchor.x = this.locked ? x : damp(this.anchor.x, x + shoulder, 19, dt)
    this.anchor.y = damp(this.anchor.y, y, 10 + 19 * smooth(0, 4, -offset), dt)
    this.anchor.z = this.locked ? z : damp(this.anchor.z, z, 19, dt)
    // Lift the view above the companion on foot. Keep the rider's head and
    // the next stretch of ground in frame at speed, without tracking stride bob.
    const elevation = this.following ? mix(0.21, 0.064, seat) : 0
    // Give the rider a view over the hat as a fork comes into sight.
    const fork =
      player.dungeon && this.following ? smooth(24, 9, player.dungeon.plan.junctionDistance(focus)) : 0
    // Let the player see the landing area on the way down from a high ledge.
    const drop = this.following ? smooth(1.7, 7, player.lift) * smooth(0.35, -0.65, player.jumpSlope) : 0
    this.followPitch = damp(this.followPitch, elevation + reveal * 0.17 + fork * 0.135 + drop * 0.39, 5.5, dt)
    const pitch = mix(clamp(this.pitch + this.followPitch, -0.22, 1.24), 0.29, frame)
    const dir = new T.Vector3(
      Math.sin(this.yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(this.yaw) * Math.cos(pitch),
    )
    let target = this.zoom * mix(this.following ? 0.94 : 0.81, 1, seat)
    // On portrait screens widen the lens rather than backing through
    // distant tree canopies to fit the blanket and follower in frame.
    const portrait = Math.max(0, 1 - this.camera.aspect)
    const campLens = portrait * (hasFollower ? 59 : 36)
    const halfFov = ((49 + portrait * 23 + campLens) * Math.PI) / 360
    const width = hasFollower ? 4.12 : 3.05
    target = mix(
      target,
      clamp(width / (Math.tan(halfFov) * this.camera.aspect), hasFollower ? 6.65 : 5.25, 8.75),
      frame,
    )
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
    const depth = player.dungeon ? 0 : waterDepth(cam.position.x, cam.position.z)
    cam.position.y = Math.max(cam.position.y, player.elevation(cam.position.x, cam.position.z) + depth + 0.37)
    // When a wall cuts the boom short, rise above the hat instead
    // of putting the camera inside the rider.
    if (player.dungeon && this.radius < 2.1)
      cam.position.y = Math.max(cam.position.y, a.y + 2.6 * smooth(2.1, 0.55, this.radius))
    cam.lookAt(a)
    this.fov = damp(this.fov, 49 + focus.speed * 0.38 + boost * 4, 6, dt)
    cam.fov = this.fov + portrait * (23 + fork * 18) + campLens * frame
    cam.updateProjectionMatrix()
  }
}
