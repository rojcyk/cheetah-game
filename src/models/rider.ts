import * as T from 'three'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { hips, runBlend } from '../game/footsteps.ts'
import { clamp, mix, smooth } from '../game/math.ts'
import type { Player } from '../game/player.ts'
import type { SaddlePose } from './cheetah.ts'
import { joint } from './forms.ts'
import { makeHead } from './riderHead.ts'
import type { Look } from '../game/wardrobe.ts'
import { hat } from './hats.ts'
import { bindClothing, limb, dress } from './riderBody.ts'
import { MountPose } from './mount.ts'
import { RidingPose } from './riding.ts'

// Bake a little of the original faceting back into smooth normals. The crease
// keeps the brim, cuffs and ends of the locks crisp. Hair skinning uses the
// same vertex order and transforms these normals along with the strands.
function soften(mesh: T.Mesh, amount: number) {
  const flat = mesh.geometry.getAttribute('normal')
  const normals = toCreasedNormals(mesh.geometry, Math.PI / 3).getAttribute('normal')
  const face = new T.Vector3(),
    curve = new T.Vector3()
  for (let i = 0; i < flat.count; i++) {
    curve.fromBufferAttribute(normals, i)
    face.fromBufferAttribute(flat, i).lerp(curve, amount).normalize()
    normals.setXYZ(i, face.x, face.y, face.z)
  }
}

export class Rider {
  readonly root = new T.Group()
  private body = joint(this.root)
  private upper = joint(this.body)
  private face = makeHead(this.upper)
  private ride = new RidingPose()
  private mount = new MountPose()
  private headPosition = new T.Vector3()
  private limbs = [-1, 1].map((s) => limb(this.body, this.upper, s))
  private hat?: T.Mesh
  private worn?: Look['outfit']
  private clothing?: T.SkinnedMesh
  constructor(look: Pick<Look, 'hat' | 'outfit'> = { hat: 'rancher', outfit: 'trail' }) {
    this.body.name = 'rider hips'
    this.face.head.name = 'rider head'
    this.root.traverse((part) => {
      if (part instanceof T.Mesh)
        soften(part, part.parent === this.face.head ? 0.77 : part instanceof T.SkinnedMesh ? 0.63 : 0.52)
    })
    this.wear(look)
  }

  // Clothing lives on the existing joints. Changing a piece preserves
  // the gait, hand targets, expression and the spring state of the hair.
  wear(look: Pick<Look, 'hat' | 'outfit'>) {
    if (this.hat?.name !== look.hat) {
      this.hat?.removeFromParent()
      this.hat?.geometry.dispose()
      this.hat = hat(look.hat).build(this.face.head)
      this.hat.name = look.hat
      soften(this.hat, 0.77)
    }
    if (this.worn === look.outfit) return
    this.worn = look.outfit
    if (this.clothing) {
      for (const bone of this.clothing.skeleton.bones) bone.removeFromParent()
      this.clothing.skeleton.dispose()
      this.clothing.removeFromParent()
      this.clothing.geometry.dispose()
    }
    const parts = dress(this.upper, this.limbs, look.outfit)
    for (const part of parts) soften(part, 0.52)
    this.clothing = bindClothing(this.root, parts)
  }

  update(player: Player, saddle: SaddlePose, t: number, wind = 0.14) {
    this.root.visible = !player.inTent
    if (player.inTent) return
    const { girl, cat, seat, mountRise: rise, mountPhase: phase } = player
    const mount = player.hopping ? this.mount : undefined
    const sit = smooth(0, 1, player.sitPose) * (1 - seat)
    const pose = player.riderPose(saddle)
    const move = smooth(0.04, 1.45, girl.speed)
    const run = runBlend(girl.speed)
    const walking = (1 - seat - sit) * move
    const swing = Math.sin(girl.stride + 0.14) * walking
    const transfer = -Math.cos(girl.stride + 0.5 * run) * walking
    const push = Math.cos(2 * girl.stride - 1.6 * run) * walking
    const riding = seat * Math.max(smooth(1, 13, cat.speed), saddle.leap)
    const hug = saddle.hug * seat
    const { ride } = this
    if (seat > 0) ride.update(player, saddle)
    this.root.position.set(pose.x, pose.y, pose.z)
    this.root.rotation.y = pose.yaw
    this.body.rotation.set(saddle.pitch * rise, 0, saddle.roll * rise)
    let height = hips(girl.stride, move, run)
    const sway = transfer * mix(0.023, 0.011, run)
    if (seat < 1 && sit < 1) {
      const c = Math.cos(pose.yaw),
        s = Math.sin(pose.yaw)
      const groundY = seat === 0 ? pose.y : player.elevation(girl.x, girl.z)
      for (const { step, side, hip } of this.limbs) {
        step.sample(girl.stride, side, move, run)
        const x = hip.position.x + sway
        const ground = player.elevation(girl.x + c * x + s * step.z, girl.z - s * x + c * step.z)
        step.height += clamp(ground - groundY, -0.085, 0.085)
        height = Math.min(height, step.reach)
      }
    }
    if (mount) height -= 0.105 * smooth(0, 0.14, phase) * smooth(0.32, 0.14, phase)
    this.body.position
      .set(sway, mix(height, 0.081, sit), 0)
      .lerp(ride.pelvis, rise)
      .applyQuaternion(this.body.quaternion)
    const forward = walking * (0.066 + 0.185 * run) - push * (0.016 + 0.015 * run)
    this.upper.rotation.set(
      seat * ride.torso.x + 0.018 * Math.sin(t * 2.7) - forward - 0.12 * sit,
      seat * ride.torso.y - swing * (0.118 + 0.107 * run),
      seat * ride.torso.z - 0.042 * transfer - player.steering * walking * (0.04 + run * 0.12),
    )
    this.face.head.rotation.y =
      (-0.23 * Math.sin(t * 0.84) - 0.072) * (1 - riding) * (1 - hug) * (1 - walking) +
      0.56 * hug +
      seat * ride.look -
      0.84 * this.upper.rotation.y -
      0.26 * walking * player.steering
    this.face.head.rotation.z =
      -0.55 * this.body.rotation.z -
      0.66 * this.upper.rotation.z +
      0.022 * Math.sin(t * 1.41) * (1 - riding) * (1 - walking)
    const blink = (t + 0.26 * Math.sin(t * 1.12)) % 3.86
    this.face.eyes.morphTargetInfluences![0] = Math.max(
      smooth(2.42, 2.493, blink) * smooth(2.602, 2.506, blink),
      smooth(0.6, 0.95, hug),
    )
    this.face.head.rotation.x = seat * ride.nod + 0.86 * forward - 0.13 * sit - 0.013 * push
    mount?.update(player, saddle, this.body, this.upper, this.face.head)
    this.face.hair.update(
      t,
      pose.yaw + this.upper.rotation.y + this.face.head.rotation.y,
      player.focus.speed,
      player.steering,
      this.face.head.getWorldPosition(this.headPosition).y,
      wind,
      player.focus.stride,
      walking,
      seat * saddle.leap,
    )
    for (const arm of this.limbs) {
      const { shoulder, elbow, hip, knee, ankle, step, side } = arm
      const drive = side * swing
      shoulder.rotation.set(
        -0.096 - drive * (0.4 + run * 0.39) - walking * (0.07 + run * 0.155),
        side * drive * run * 0.13,
        side * (0.068 + 0.058 * walking + 0.098 * walking * run),
      )
      elbow.rotation.set(
        0.19 + walking * (0.22 + 1.05 * run) - drive * (0.11 + 0.13 * run),
        0,
        -side * walking * (0.06 + 0.16 * run),
      )
      if (seat < 1 && sit < 1) step.solve(height)
      hip.rotation.set(step.thigh, 0, 0, 'ZXY')
      knee.rotation.set(step.knee, 0, 0)
      ankle.rotation.set(step.ankle, -side * 0.066 * (1 - walking), 0)
      if (seat > 0) ride.fit(arm, this.upper, saddle.hug, mount)
      if (!sit) continue
      // Draw the knees up and rest the forearms across them.
      hip.rotation.x = mix(hip.rotation.x, 2.403 + side * 0.012, sit)
      knee.rotation.x = mix(knee.rotation.x, -1.69, sit)
      ankle.rotation.x = mix(ankle.rotation.x, 0.31, sit)
      hip.rotation.z -= side * 0.28 * sit
      shoulder.rotation.x = mix(shoulder.rotation.x, 0.81, sit)
      elbow.rotation.x = mix(elbow.rotation.x, 0.92, sit)
      elbow.rotation.z -= side * 0.53 * sit
    }
  }
}
