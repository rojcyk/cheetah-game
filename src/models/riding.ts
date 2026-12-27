import { Euler, Quaternion, Vector3, type Group } from 'three'
import { mix, smooth } from '../game/math.ts'
import type { Player } from '../game/player.ts'
import type { SaddlePose } from './cheetah.ts'
import { gallopBlend } from './gallop.ts'
import type { MountPose } from './mount.ts'
import type { limb } from './riderBody.ts'

type Side = ReturnType<typeof limb>

// Work in the saddle's coordinates. The reach targets stay on the tack while
// the pelvis and shoulders can move independently around them.
export class RidingPose {
  readonly pelvis = new Vector3()
  readonly torso = new Euler()
  nod = 0
  look = 0
  private readonly boot = new Vector3()
  private heel = 0

  update(player: Player, saddle: SaddlePose) {
    const { pitch, sprint, trot, extension, load, hug } = saddle
    const { cat, steering, jumpSlope, landingProgress } = player
    const pace = smooth(1, 13, cat.speed)
    const turn = steering * smooth(0, 7, cat.speed)
    // Rise on the diagonal pair at a trot. In a gallop the spine uncoils
    // under the rider and the weight transfers from front to hind paws.
    const diagonal = trot * Math.sin(cat.stride)
    const post = trot * Math.cos(2 * cat.stride - 0.38)
    const give = 0.052 * extension - 0.012 * load
    const drive = 0.032 * load - 0.018 * extension

    // Fold over the shoulders on the way up, then sit back and brace with
    // the heels before the forepaws land. Let the chest settle after the legs.
    const gallop = gallopBlend(cat.speed)
    const airborne = player.lift > 0
    const air = airborne
      ? jumpSlope > 0
        ? smooth(0, 0.96, player.lift)
        : 1
      : 1 - smooth(0, 0.86, landingProgress)
    const fold = airborne ? air * smooth(-0.74, 0.43, jumpSlope) : 0
    const crest = airborne ? air * (1 - jumpSlope ** 2) : 0
    const brace = air - fold
    const impact = player.landing
    const settle = smooth(0.06, 0.53, landingProgress) * smooth(1, 0.53, landingProgress)
    const rise =
      mix(0.061 * gallop, 0.048, air) +
      give * (1 - 0.38 * air) +
      0.017 * (trot + post) +
      0.031 * fold +
      0.036 * crest
    this.pelvis.set(
      0.012 * diagonal + 0.01 * load + 0.012 * turn,
      0.048 + rise * (1 - 0.54 * settle) + 0.026 * impact,
      drive - 0.011 * post - 0.028 * fold + 0.019 * brace - 0.023 * settle,
    )

    // Keep the eyes travelling on a gentler arc than the saddle. The chest
    // follows the change in load a little later than the hips.
    const gallopLean = -0.105 - 0.24 * pace - 0.28 * gallop
    const airLean = -0.35 - 0.16 * pace
    const lean =
      mix(gallopLean, airLean, air) -
      0.31 * fold -
      0.098 * crest +
      0.065 * brace -
      0.193 * settle +
      0.045 * post +
      0.064 * extension +
      0.115 * load
    // On steep descents keep enough forward reach for both arms.
    const limit = -0.061 - 3.15 * (this.pelvis.y - 0.048) - Math.max(0, this.pelvis.z)
    this.torso.set(
      mix(Math.min(limit, lean - 0.8 * pitch), -1.245 - 0.7 * pitch, hug),
      0.047 * diagonal + 0.042 * extension - 0.072 * turn,
      -0.16 * hug - 0.035 * diagonal - 0.032 * extension - 0.043 * turn,
    )
    this.look = -0.24 * turn
    this.nod =
      -0.096 +
      0.032 * extension +
      0.025 * load +
      0.078 * fold -
      0.092 * brace -
      0.072 * settle -
      pitch -
      this.torso.x -
      0.62 * hug

    // Slide the heels slightly back on takeoff and forward on approach.
    // Keep the soles outside the cloth even at full extension.
    this.boot.set(
      0.389,
      -0.347 + 0.29 * rise,
      -0.095 + 0.026 * sprint + 0.023 * extension + 0.012 * load + 0.06 * fold - 0.046 * brace,
    )
    this.heel = 0.108 - 0.48 * pitch + 0.06 * load - 0.15 * fold + 0.112 * brace + 0.062 * impact
  }

  fit({ shoulder, elbow, hand, side, hip, knee, ankle }: Side, upper: Group, hug: number, mount?: MountPose) {
    inverse.copy(upper.quaternion).invert()
    target.set(side * mix(0.042, 0.144, hug), 0.168 - 0.265 * hug, -0.274 - 0.343 * hug)
    const grip = mount ? mount.hand(target, side) : 1
    if (!mount) target.sub(this.pelvis)
    target.applyQuaternion(inverse).sub(shoulder.position)
    pole.set(side * (0.56 + hug), -1, 0.55)
    reach(shoulder, elbow, hand, grip)

    target.copy(this.boot)
    target.x *= side
    pole.set(side * 0.83, 0, -1)
    foot.set(this.heel, -side * 0.105, side * 0.056)
    const weight = mount ? mount.boot(target, pole, foot, side) : 1
    if (!mount) target.sub(this.pelvis)
    target.sub(hip.position)
    const leg = reach(hip, knee, ankle.position, weight)
    // Cancel the twist from both leg joints before adding heel and toe angles.
    rotation.setFromEuler(foot).premultiply(leg.invert())
    ankle.quaternion.slerp(rotation, weight)
  }
}

const pole = new Vector3(),
  target = new Vector3(),
  direction = new Vector3(),
  axis = new Vector3()
const rotation = new Quaternion(),
  inverse = new Quaternion(),
  chain = new Quaternion()
const foot = new Euler()

// Two rigid links, with the pole choosing the plane the elbow or knee bends
// in. Return the full chain orientation independently of the mount blend.
function reach(base: Group, joint: Group, tip: Vector3, blend: number) {
  const offset = joint.position
  const length = Math.min(target.length(), offset.length() + tip.length() - 0.001)
  target.normalize()
  const along = (length ** 2 + offset.lengthSq() - tip.lengthSq()) / (2 * length)
  const out = Math.sqrt(Math.max(0, offset.lengthSq() - along ** 2))
  pole
    .addScaledVector(target, -pole.dot(target))
    .normalize()
    .multiplyScalar(out)
    .addScaledVector(target, along)
  chain.setFromUnitVectors(axis.copy(offset).normalize(), direction.copy(pole).normalize())
  base.quaternion.slerp(chain, blend)
  direction
    .copy(target)
    .multiplyScalar(length)
    .sub(pole)
    .applyQuaternion(inverse.copy(chain).invert())
    .normalize()
  rotation.setFromUnitVectors(axis.copy(tip).normalize(), direction)
  joint.quaternion.slerp(rotation, blend)
  return chain.multiply(rotation)
}
