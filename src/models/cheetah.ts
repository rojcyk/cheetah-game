import type { Look } from '../game/wardrobe.ts'
import * as T from 'three'
import { clamp, mix, smooth, TAU } from '../game/math.ts'
import { waterDepth } from '../game/terrain.ts'
import { Gestures } from './gestures.ts'
import { sleepBreath, type Player, type Pose } from '../game/player.ts'
import { coat, joint, type Vec } from './forms.ts'
import { Sculpt, ink, ivory, rig, sides, weights } from './sculpt.ts'
import { predatorFace } from './faces.ts'
import { pawTarget, sampleGait, spineZ } from './gallop.ts'
import { bindSpine } from './spine.ts'

export interface SaddlePose extends Pose {
  hug: number
  pitch: number
  roll: number
  trot: number
  leap: number
  sprint: number
  extension: number
  load: number
}

const coats = {
  amber: { fur: 0xffae38, copper: 0xde7123, cream: 0xffe6bc, light: 0xffcb74, paw: 0xffd18a },
  frost: { fur: 0xc3d1e4, copper: 0x8894b7, cream: 0xfffbf4, light: 0xd8e9ff, paw: 0xe7eeff },
  dusk: { fur: 0x484063, copper: 0x292335, cream: 0x948ba5, light: 0x625e80, paw: 0x827795 },
}
type Coat = (typeof coats)[Look['skin']]
const saddle = 0x9a4226,
  brass = 0xffbc53,
  leather = 0x3e2124,
  teal = 0x098987

function face(parent: T.Object3D, { fur, cream, light }: Coat) {
  const head = joint(parent, 0, 0.316, -0.954 - spineZ.neck)
  head.name = 'head'
  const f = new Sculpt()
  const { start, end, lining, eyes } = predatorFace(f, 'cheetah', fur, false, cream, light)
  const lids = new T.Bone()
  lids.position.y = 0.047
  const skull = new T.Bone(),
    jaw = new T.Bone(),
    tongue = new T.Bone()
  jaw.name = 'jaw'
  jaw.position.set(0, -0.075, -0.071)
  skull.add(jaw)
  jaw.add(tongue)
  const tongueStart = f.count
  f.profile(
    [
      [0, -0.126, -0.32, 0.038, 0.015, 0xff9090],
      [0, -0.112, -0.28, 0.062, 0.023, 0xee7478],
      [0, -0.102, -0.22, 0.057, 0.024, 0xa53b54],
    ],
    8,
  )
  const geometry = weights(f.geometry(), (i, y) => {
    if (eyes.some(([from, to]) => i >= from && i < to)) return [3]
    if (i >= tongueStart) return [2]
    if (i >= start && i < end) return [1]
    if (i >= end && i < lining) return [0, 1, smooth(-0.08, -0.155, y)]
    return [0]
  })
  rig(head, geometry, coat, [skull, jaw, tongue, lids])
  return { head, jaw, tongue, lids }
}

function tack(parent: T.Group) {
  const f = new Sculpt()
  // The cantle and pommel rise around a shallow seat. The grip moves with
  // the saddle while the rider can lift out of the seat.
  f.profile(
    [
      [0, 0.286, -0.326, 0.151, 0.044, leather],
      [0, 0.322, -0.259, 0.224, 0.098, saddle],
      [0, 0.275, -0.177, 0.235, 0.085, leather],
      [0, 0.262, 0.011, 0.233, 0.097, 0x743420],
      [0, 0.283, 0.16, 0.254, 0.103, saddle],
      [0, 0.338, 0.24, 0.282, 0.122, saddle],
      [0, 0.335, 0.273, 0.26, 0.112, leather],
    ],
    12,
  )
  f.sweep([
    [0, 0.341, -0.244, 0.057, leather],
    [0, 0.468, -0.274, 0.036, leather],
    [0, 0.507, -0.274, 0.045, brass],
    [0, 0.527, -0.274, 0.032, brass],
  ])
  f.sweep([
    [-0.082, 0.503, -0.274, 0.024, brass],
    [0.082, 0.503, -0.274, 0.024, brass],
  ])
  for (const s of sides) {
    // Layered saddle cloth with a turned hem and a single sun motif.
    const corners: Vec[] = [
      [s * 0.124, 0.315, -0.278],
      [s * 0.269, 0.207, -0.351],
      [s * 0.303, -0.066, -0.318],
      [s * 0.3, -0.148, 0.134],
      [s * 0.291, -0.055, 0.34],
      [s * 0.218, 0.254, 0.31],
      [s * 0.127, 0.323, 0.224],
    ]
    const center: Vec = [s * 0.36, 0.1, 0.036]
    const rim = (inset: number): Vec[] =>
      corners.map(([x, y, z]) => [
        mix(x, center[0], inset),
        mix(y, center[1], inset),
        mix(z, center[2], inset),
      ])
    const trim = rim(0.052),
      fabric = rim(0.114)
    for (let i = 0; i < corners.length; i++) {
      const j = (i + 1) % corners.length
      f.strip(
        [
          [corners[i]!, trim[i]!],
          [corners[j]!, trim[j]!],
        ],
        leather,
      )
      f.strip(
        [
          [trim[i]!, fabric[i]!],
          [trim[j]!, fabric[j]!],
        ],
        brass,
      )
    }
    f.fan(center, fabric, 0x19bda9, 0x054f61)
    f.fan(
      [s * 0.331, -0.057, 0.128],
      [
        [s * 0.34, 0.006, 0.128],
        [s * 0.332, -0.044, 0.076],
        [s * 0.316, -0.103, 0.128],
        [s * 0.329, -0.044, 0.18],
      ],
      ivory,
      brass,
    )
    // Tapered saddle bags and their overlapping flaps.
    f.profile(
      [
        [s * 0.303, -0.011, 0.227, 0.058, 0.081, leather],
        [s * 0.325, 0.022, 0.225, 0.084, 0.114, 0x69302a],
        [s * 0.323, 0.157, 0.217, 0.078, 0.115, saddle],
        [s * 0.303, 0.194, 0.217, 0.056, 0.091, leather],
      ],
      8,
      true,
    )
    f.fan(
      [s * 0.419, 0.12, 0.213],
      [
        [s * 0.394, 0.173, 0.11],
        [s * 0.397, 0.173, 0.315],
        [s * 0.406, 0.092, 0.321],
        [s * 0.417, 0.047, 0.212],
        [s * 0.407, 0.092, 0.109],
      ],
      saddle,
      0x6d2921,
    )
    f.sweep(
      [
        [s * 0.399, 0.071, 0.213, 0.031, leather],
        [s * 0.426, 0.071, 0.213, 0.027, brass],
      ],
      6,
    )
    // A broad girth under the ribcage.
    const strap = (x: number, y: number, z: number): [Vec, Vec] => [
      [s * x, y, z - 0.039],
      [s * x, y, z + 0.039],
    ]
    f.strip(
      [
        strap(0.18, 0.332, -0.208),
        strap(0.308, 0.206, -0.231),
        strap(0.343, 0.064, -0.208),
        strap(0.297, -0.093, -0.169),
        strap(0.206, -0.214, -0.169),
        strap(0.11, -0.276, -0.137),
        strap(0, -0.289, -0.126),
      ],
      leather,
      0x63302a,
    )
    f.sweep(
      [
        [s * 0.339, 0.058, -0.208, 0.05, brass],
        [s * 0.354, 0.058, -0.208, 0.037, brass],
      ],
      6,
    )
    f.sweep(
      [
        [s * 0.354, 0.058, -0.208, 0.026, teal],
        [s * 0.366, 0.058, -0.208, 0.018, teal],
      ],
      6,
    )
  }
  f.sweep(
    [
      [-0.314, 0.257, 0.368, 0.075, saddle],
      [-0.275, 0.257, 0.368, 0.105, 0xc85327],
      [0.275, 0.257, 0.368, 0.105, 0xc85327],
      [0.314, 0.257, 0.368, 0.075, saddle],
    ],
    10,
  )
  for (const s of sides) {
    f.sweep(
      [
        [s * 0.183, 0.257, 0.368, 0.109, leather],
        [s * 0.23, 0.257, 0.368, 0.109, leather],
      ],
      10,
    )
    f.sweep(
      [
        [s * 0.207, 0.295, 0.468, 0.02, brass],
        [s * 0.207, 0.295, 0.482, 0.017, brass],
      ],
      5,
    )
  }
  f.build(parent)
}

function makeLeg(parent: T.Group, side: number, front: boolean, { fur, copper, cream, light, paw }: Coat) {
  const upper = new T.Bone(),
    knee = new T.Bone(),
    ankle = new T.Bone()
  upper.add(knee)
  knee.add(ankle)
  ankle.name = (side < 0 ? 'left' : 'right') + (front ? ' forepaw' : ' hind paw')
  knee.position.set(0, -0.402, front ? 0.04 : -0.116)
  ankle.position.set(0, -0.383, front ? -0.008 : 0.169)
  const f = new Sculpt()
  const z = front ? 0.032 : 0.053
  f.pattern = 8.5
  // A single flexing outline from wrist to scapula or haunch.
  f.profile(
    [
      [0, -0.92, z - 0.033, 0.054, 0.054, cream],
      [0, -0.871, z - 0.018, 0.046, 0.048, light],
      [0, -0.789, z, 0.048, 0.061, fur],
      [0, -0.688, z + (front ? 0 : -0.022), 0.05, 0.052, fur],
      [0, -0.535, front ? 0.023 : -0.091, 0.074, 0.081, fur],
      [0, -0.41, knee.position.z, 0.082, front ? 0.089 : 0.102, fur],
      [0, -0.341, front ? 0.032 : -0.091, 0.083, front ? 0.101 : 0.135, fur],
      [0, -0.193, front ? -0.003 : -0.031, 0.118, front ? 0.143 : 0.182, fur],
      [-side * 0.013, -0.012, 0, 0.136, front ? 0.146 : 0.211, fur],
      [-side * 0.033, 0.132, front ? 0.022 : 0.032, 0.118, front ? 0.153 : 0.159, fur],
      [-side * 0.069, 0.208, front ? 0.049 : 0.051, 0.078, 0.091, copper],
    ],
    10,
    true,
    (i, x) => (x * side < -0.68 && i < 8 ? cream : undefined),
  )
  f.pattern = 0
  f.profile(
    [
      [0, -0.965, z - 0.061, 0.063, 0.093, 0x835336],
      [0, -0.941, z - 0.057, 0.078, 0.104, paw],
      [0, -0.897, z - 0.049, 0.069, 0.076, cream],
      [0, -0.873, z - 0.029, 0.046, 0.051, cream],
    ],
    9,
    true,
  )
  for (let i = -1; i <= 1; i++) {
    const end = z - 0.174 + Math.abs(i) * 0.014
    f.profile(
      [
        [i * 0.043, -0.946, end, 0.022, 0.015, 0xcb8d54],
        [i * 0.043, -0.935, end + 0.017, 0.032, 0.029, cream],
        [i * 0.041, -0.922, z - 0.104, 0.034, 0.036, cream],
      ],
      6,
    )
  }
  const geo = weights(f.geometry(), (_, y) =>
    y > -0.63 ? [0, 1, smooth(-0.32, -0.49, y)] : [1, 2, smooth(-0.695, -0.875, y)],
  )
  rig(parent, geo, coat, [upper, knee, ankle])
  const angle = (v: T.Vector3) => Math.atan2(-v.z, -v.y)
  return {
    upper,
    knee,
    ankle,
    front,
    side,
    thigh: knee.position.length(),
    shin: ankle.position.length(),
    thighRest: angle(knee.position),
    shinRest: angle(ankle.position),
  }
}

// Solve the two linkages in the leg's local YZ plane. Front elbows bend
// backwards and hind knees bend forwards, with the paw level in stance.
function plantPaw(leg: ReturnType<typeof makeLeg>, reach: number, drop: number, pawPitch: number) {
  const { upper, knee, ankle, front, thigh, shin, thighRest, shinRest } = leg
  const d = clamp(Math.hypot(reach, drop), 0.15, thigh + shin - 0.001)
  const base = Math.atan2(-reach, drop)
  const bend = front ? -1 : 1
  const angle = (a: number, b: number) => Math.acos(clamp((d * d + a * a - b * b) / (2 * d * a), -1, 1))
  const thighX = base + bend * angle(thigh, shin) - thighRest
  const shinX = base - bend * angle(shin, thigh) - shinRest
  upper.rotation.x = thighX
  knee.rotation.x = shinX - thighX
  ankle.rotation.x = pawPitch - shinX
}

export class Cheetah {
  readonly root = new T.Group()
  readonly skin: Look['skin']
  private body = joint(this.root)
  private spine: ReturnType<typeof bindSpine>
  private face: ReturnType<typeof face>
  private gestures = new Gestures()
  private saddle = new T.Group()
  private seat = joint(this.saddle, 0, 0.366, 0)
  private seatPosition = new T.Vector3()
  private legs: ReturnType<typeof makeLeg>[]
  private tail: T.Bone[] = []

  constructor(skin: Look['skin'] = 'amber') {
    this.skin = skin
    const colors = coats[skin]
    const { fur, copper, cream } = colors
    this.legs = [-1, 1].flatMap((s) => [
      makeLeg(this.body, s, true, colors),
      makeLeg(this.body, s, false, colors),
    ])
    const f = new Sculpt()
    f.pattern = 8.3
    // The neck flows directly into the deep keel and the tucked abdomen.
    f.profile(
      [
        [0, 0.291, -0.928, 0.133, 0.154, fur],
        [0, 0.245, -0.812, 0.161, 0.181, fur],
        [0, 0.187, -0.734, 0.183, 0.209, fur],
        [0, 0.125, -0.642, 0.195, 0.242, fur],
        [0, 0.042, -0.56, 0.209, 0.291, fur],
        [0, -0.003, -0.418, 0.235, 0.339, fur],
        [0, -0.004, -0.276, 0.256, 0.324, fur],
        [0, 0.027, -0.03, 0.236, 0.26, fur],
        [0, 0.077, 0.193, 0.198, 0.187, fur],
        [0, 0.067, 0.335, 0.221, 0.218, fur],
        [0, 0.041, 0.467, 0.25, 0.244, fur],
        [0, 0.046, 0.603, 0.193, 0.202, fur],
        [0, 0.063, 0.691, 0.1, 0.102, copper],
      ],
      14,
      false,
      (i, _, v) => (v < (i < 6 ? -0.62 : -0.72) ? cream : undefined),
    )
    f.pattern = 0
    // Split the collar into sloping bands to hug the throat during extension.
    f.profile(
      [
        [0, 0.25, -0.802, 0.174, 0.198, brass],
        [0, 0.237, -0.786, 0.181, 0.207, brass],
        [0, 0.231, -0.782, 0.185, 0.211, leather],
        [0, 0.191, -0.721, 0.201, 0.232, leather],
        [0, 0.183, -0.704, 0.203, 0.235, brass],
      ],
      14,
    )
    f.sweep(
      [
        [0, 0.052, -0.777, 0.02, leather],
        [0, -0.044, -0.771, 0.027, brass],
      ],
      6,
    )
    f.fan(
      [0, -0.062, -0.819],
      [
        [-0.073, -0.026, -0.781],
        [0, 0.046, -0.799],
        [0.073, -0.026, -0.781],
        [0, -0.116, -0.76],
      ],
      brass,
      0xd78b35,
    )
    f.fan(
      [0, -0.061, -0.833],
      [
        [-0.046, -0.03, -0.807],
        [0, 0.013, -0.812],
        [0.046, -0.03, -0.807],
        [0, -0.095, -0.79],
      ],
      0x25ffdf,
      teal,
    )
    this.spine = bindSpine(this.body, f.geometry())
    this.face = face(this.spine.neck, colors)
    this.spine.back.add(this.saddle)
    tack(this.saddle)
    // Continuous skin over the tail joints, with widening bands and a pale brush.
    const tail = new Sculpt()
    for (let i = 0; i < 14; i++) {
      const part = new T.Bone()
      if (i) {
        part.position.z = 0.096
        this.tail[i - 1]!.add(part)
      }
      this.tail.push(part)
    }
    const rows: Parameters<Sculpt['profile']>[0] = []
    const bands = [fur, fur, fur, fur, fur, fur, ink, fur, ink, fur, ink, cream, ink, cream]
    for (let i = 0; i < 14; i++) {
      const radius = 0.075 - 0.0039 * Math.min(7, i) + 0.0018 * Math.max(0, i - 8)
      rows.push([0, 0, i * 0.096, radius, radius, bands[i]!])
    }
    rows.push([0, 0, 1.35, 0.043, 0.043, cream], [0, 0, 1.389, 0.015, 0.015, cream])
    tail.pattern = 7
    tail.profile(rows, 9, false, (i) => (i > 6 ? bands[i - 1] : undefined))
    const g = weights(tail.geometry(), (_, __, z) => [Math.min(13, Math.round(z / 0.096))])
    rig(this.spine.pelvis, g, coat, this.tail).position.set(0, 0.067, 0.624 - spineZ.pelvis)
  }

  // Coat colours are baked into the meshes. Swap only when the player
  // changes coat, keeping the current scene and idle animation.
  withSkin(skin: Look['skin']): Cheetah {
    if (skin === this.skin) return this
    const next = new Cheetah(skin)
    next.gestures = this.gestures
    this.root.parent?.add(next.root)
    this.root.removeFromParent()
    this.root.traverse((part) => {
      if (part instanceof T.SkinnedMesh) part.skeleton.dispose()
      if (part instanceof T.Mesh) part.geometry.dispose()
    })
    return next
  }

  update(player: Player, t: number): SaddlePose {
    const { cat, lift, mountPhase } = player
    const rest = smooth(0, 0.82, player.sleepPose)
    const doze = smooth(0.42, 1, player.sleepPose)
    const breath = Math.sin((player.sleepTime * TAU) / sleepBreath)
    const action = smooth(0, 1.6, cat.speed)
    const depth = player.dungeon ? 0 : Math.max(0, waterDepth(cat.x, cat.z) - lift)
    this.gestures.update(player, t, depth)
    const { stretch, yawn, groom, lick, hug } = this.gestures
    const gait = sampleGait(cat.stride, cat.speed, lift, player.jumpSlope)
    const { sprint, extension, load, leap, bounce, spine } = gait
    const bank = player.mounted ? -player.steering * smooth(0, 12, cat.speed) * 0.19 : 0
    const support = player.catFooting()
    const tilt = support.pitch * (1 - smooth(0, 0.65, lift))
    this.root.position.set(cat.x, player.flightY ?? support.y, cat.z)
    this.root.rotation.set(tilt, cat.yaw, 0, 'YXZ')
    this.body.position.y = 0.932 + 0.009 * Math.sin(t * 2.7) * (1 - action) + bounce - 0.108 * player.landing
    this.body.position.y = mix(this.body.position.y, 0.392 + 0.012 * breath, rest)
    // The same phase runs backwards on dismount. Lower the saddle before
    // the rider transfers her weight and let the planted legs take the load.
    const crouch = smooth(0, 0.28, mountPhase) * smooth(1, 0.64, mountPhase) * (1 - rest)
    this.body.position.y -= 0.14 * crouch
    spine.pelvis.y -= 0.016 * crouch
    spine.shoulders.y += 0.012 * crouch
    spine.neck.y += 0.045 * crouch
    // Settle the chest first, then lower the chin between the forepaws.
    spine.neck.y -= 0.383 * doze
    spine.neck.z += 0.074 * doze
    spine.shoulders.y -= 0.037 * rest
    spine.pelvis.y -= 0.044 * rest
    spine.back.y += 0.011 * rest * breath
    // Play bow with the hind legs planted, or gather a paw under the chin.
    spine.shoulders.y -= 0.39 * stretch + 0.052 * player.landing
    spine.shoulders.z += 0.075 * stretch
    spine.neck.y +=
      -0.56 * stretch + 0.08 * yawn - 0.23 * groom + 0.105 * hug + 0.23 * smooth(0.35, 0.9, depth)
    spine.neck.z += 0.09 * groom + 0.045 * hug
    spine.back.y -= 0.18 * stretch
    spine.back.pitch -= 0.35 * stretch + 0.064 * player.landing
    spine.pelvis.pitch -= 0.16 * stretch
    this.spine.pose(gait)
    this.saddle.rotation.z = bank
    const { head, jaw, tongue } = this.face
    head.rotation.y = 0.29 * Math.sin(0.87 * t) * (1 - action) * (1 - groom) - 0.61 * groom + 0.36 * hug
    head.rotation.y = mix(head.rotation.y, -0.38 * player.mountSide, 0.55 * crouch)
    head.rotation.z = 0.16 * hug - 0.13 * groom
    head.rotation.x =
      Math.sin(t * 1.86) * 0.054 * (1 - action) -
      0.12 * action -
      spine.neck.pitch +
      sprint * 0.095 +
      0.41 * yawn -
      0.79 * groom -
      0.15 * lick -
      0.24 * stretch +
      0.18 * hug +
      0.14 * leap * gait.slope
    jaw.rotation.x = -0.95 * yawn - 0.23 * lick
    head.rotation.x = mix(head.rotation.x, -0.245, doze)
    head.rotation.z += 0.17 * doze
    head.rotation.y = mix(head.rotation.y, -0.17, doze)
    this.face.lids.scale.y = 1 - 0.97 * smooth(0.42, 0.85, player.sleepPose)
    tongue.position.z = -0.11 * lick
    const c = Math.cos(cat.yaw),
      s = Math.sin(cat.yaw)
    for (const leg of this.legs) {
      const { upper, front, side } = leg
      const socket = front ? spine.shoulders : spine.pelvis
      const paw = pawTarget(gait, front, side)
      const raised = front && side > 0 ? groom : 0
      const x = paw.x + side * (0.055 * raised + 0.07 * stretch)
      const reach = mix(
        paw.reach - (front ? 0.65 : -0.085) * stretch - 0.51 * raised,
        front ? -0.48 + side * 0.044 : -0.11,
        rest,
      )
      const height = paw.height + 0.57 * raised
      const pitch = paw.pitch + 0.35 * raised
      const z = socket.z + reach
      const slope =
        (1 - leap) *
        clamp(
          player.elevation(cat.x + c * x + s * z, cat.z - s * x + c * z) - support.y + Math.sin(tilt) * z,
          -0.21,
          0.21,
        )
      upper.position.set(x, socket.y + 0.016 - bounce * 0.49 + slope * 0.42, socket.z)
      const drop = this.body.position.y + upper.position.y - 0.184 - slope - height - rest * 0.052
      plantPaw(leg, reach, drop, pitch)
      // Fold the hind shins back against the thighs and lay the front
      // wrists along the blanket. The standing IK assumes upright paws.
      const fold = smooth(0.3, 1, rest)
      upper.rotation.x = mix(upper.rotation.x, front ? 1.06 : 0.92, fold)
      upper.rotation.z = side * fold * (front ? 0.1 : 0.22)
      leg.knee.rotation.x = mix(leg.knee.rotation.x, front ? 0.39 : -1.94, fold)
      leg.ankle.rotation.x = mix(leg.ankle.rotation.x, front ? -0.46 : 1.75, fold)
    }
    for (let i = 0; i < this.tail.length; i++) {
      const part = this.tail[i]!
      const wave = sprint * Math.sin(cat.stride - 0.42 * i)
      part.rotation.x =
        i === 0
          ? mix(0.96, 0.16, Math.max(action, leap)) -
            spine.pelvis.pitch * 0.81 +
            0.082 * load -
            0.16 * crouch -
            0.72 * stretch -
            0.38 * hug +
            0.25 * leap * gait.slope
          : mix(-0.095, -0.019, Math.max(action, leap)) + Math.sin(t * 2.45 - i * 0.29) * 0.049 + wave * 0.044
      part.rotation.y =
        (i === 0 ? -0.14 : 0.102 * Math.sin(t * 1.85 - i * 0.24) - 0.052) * (1 - sprint * 0.65) - bank * 0.35
      // Lower the base to the rug before curving the tip around the flank.
      const curl = i < 5 ? 0 : i < 11 ? -0.485 : -0.12 + 0.016 * Math.sin(t * 1.8)
      part.rotation.x = mix(
        part.rotation.x,
        i === 0 ? 0.92 : i === 3 || i === 4 ? -0.33 : i === 5 ? -0.26 : 0,
        rest,
      )
      part.rotation.y = mix(part.rotation.y, curl, rest)
    }
    const { x, y, z } = this.seat.getWorldPosition(this.seatPosition)
    return {
      x,
      y,
      z,
      yaw: cat.yaw,
      pitch: spine.back.pitch + tilt,
      roll: bank,
      trot: gait.trot,
      leap,
      sprint,
      extension,
      load,
      hug,
    }
  }
}
