import { CatmullRomCurve3, Euler, Quaternion, Vector3, type Group } from 'three'
import { smooth } from '../game/math.ts'
import type { Player } from '../game/player.ts'
import type { SaddlePose } from './cheetah.ts'

// Ankle path in the saddle frame, sampled every tenth of the transition
// from push-off (20%) to sitting (100%). +X is the mounting side, +Z the
// tail. The boot passes behind the rider and above the rolled blanket.
const sweep = new CatmullRomCurve3(
  [
    new Vector3(1.04, -1.21, 0.01),
    new Vector3(0.94, -0.935, 0.139),
    new Vector3(0.764, -0.548, 0.26),
    new Vector3(0.59, -0.206, 0.389),
    new Vector3(0.369, 0.174, 0.47),
    new Vector3(-0.03, 0.37, 0.566),
    new Vector3(-0.403, 0.153, 0.332),
    new Vector3(-0.449, -0.199, 0.045),
    new Vector3(-0.389, -0.347, -0.095),
  ],
  false,
  'catmullrom',
)

export class MountPose {
  private phase = 0
  private flank = 1
  private readonly origin = new Vector3()
  private readonly rotation = new Quaternion()
  private readonly inverse = new Quaternion()
  private readonly angles = new Euler()
  private readonly point = new Vector3()

  // Store the saddle-to-pelvis transform once for all four moving limbs.
  update(player: Player, saddle: SaddlePose, body: Group, upper: Group, head: Group) {
    this.phase = player.mountPhase
    const t = this.phase
    this.flank = player.mountSide
    const s = this.flank
    const rise = player.mountRise
    const settle = smooth(0.71, 1, t)
    const grasp = smooth(0.03, 0.41, t) * (1 - smooth(0.56, 0.94, t))
    const over = smooth(0.23, 0.66, t) * (1 - settle)
    body.position.y += rise * (1 - settle) * 0.17
    upper.rotation.x -= 0.45 * grasp + 0.53 * over
    upper.rotation.z += s * 0.1 * grasp
    upper.rotation.y += s * (0.15 * grasp - 0.14 * over)
    head.rotation.x += 0.44 * over + 0.06 * grasp
    head.rotation.y += s * (0.08 * grasp - 0.09 * over)
    head.rotation.z -= s * 0.075 * grasp

    body.worldToLocal(this.origin.set(saddle.x, saddle.y, saddle.z))
    this.rotation
      .setFromEuler(this.angles.set(saddle.pitch, saddle.yaw, saddle.roll, 'YXZ'))
      .premultiply(body.getWorldQuaternion(this.inverse).invert())
  }

  hand(target: Vector3, side: number) {
    const brace = side !== this.flank
    const release = smooth(0.44, 0.69, this.phase)
    // One hand takes the pommel. The other pushes off the near
    // saddle edge before joining it on the grip.
    if (brace) target.lerp(this.point.set(this.flank * 0.212, 0.046, 0.09), 1 - release)
    target.applyQuaternion(this.rotation).add(this.origin)
    return smooth(brace ? 0.04 : 0.09, brace ? 0.38 : 0.46, this.phase)
  }

  boot(target: Vector3, pole: Vector3, angles: Euler, side: number) {
    const t = this.phase,
      s = this.flank
    if (side === s) {
      // This leg takes the weight while the other one clears the saddle.
      const support = smooth(0.14, 0.46, t) * (1 - smooth(0.74, 1, t))
      target.x += s * 0.076 * smooth(0.16, 0.3, t) * (1 - smooth(0.34, 0.45, t))
      target.y += 0.061 * support
      angles.x -= 0.33 * support
      angles.y -= s * 0.72 * smooth(0.15, 0.32, t) * (1 - smooth(0.3, 0.57, t))
    } else {
      const swing = smooth(0.24, 0.65, t) * (1 - smooth(0.71, 0.99, t))
      sweep.getPoint(Math.max(0, (t - 0.2) / 0.8), this.point)
      this.point.x *= s
      target.lerp(this.point, 1 - smooth(0.91, 1, t))
      // Move the knee out around the cantle. As the shin passes behind
      // the hips the knee points down, then opens towards the far flank.
      pole.x = s * 0.83 * (1 - 2 * smooth(0.56, 0.81, t))
      pole.y = -0.91 * smooth(0.5, 0.66, t) * (1 - smooth(0.74, 0.87, t))
      angles.x -= 1.38 * swing
      angles.y -= s * 0.4 * (1 - smooth(0.24, 0.62, t))
      angles.z += s * 0.37 * swing
    }
    target.applyQuaternion(this.rotation).add(this.origin)
    return side === s ? smooth(0.11, 0.46, t) : smooth(0.155, 0.33, t)
  }
}
