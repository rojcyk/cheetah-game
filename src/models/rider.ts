import * as T from 'three'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { mix, smooth, TAU } from '../game/math.ts'
import type { Player } from '../game/player.ts'
import type { SaddlePose } from './cheetah.ts'
import { Forms, joint, type Vec } from './forms.ts'
import { Hair } from './hair.ts'

const copper = 0xee5715,
  orange = 0xff7720,
  amber = 0xff9a32,
  skin = 0xffb77e
const boot = 0x60301e,
  bootRim = 0x9b4825,
  jacket = 0x854020,
  dark = 0x492423
const turquoise = 0x19b9ae,
  brass = 0xffc859,
  denim = 0x285173,
  red = 0xe63220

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

function hat(f: Forms) {
  // A rolled brim and a tapered crown, with a turquoise stone in the hatband.
  const brim = (a: number, inner: boolean, lower: boolean): Vec => {
    const x = Math.cos(a),
      z = Math.sin(a)
    return [
      x * (inner ? 0.204 : 0.439),
      0.202 + (inner ? 0 : 0.109 * x ** 4 - 0.026 * z * z) - (lower ? 0.027 : 0),
      z * (inner ? 0.233 : 0.392),
    ]
  }
  for (let i = 0; i < 32; i++) {
    const a = (TAU * i) / 32,
      b = (TAU * (i + 1)) / 32
    const l = brim(a, true, false),
      m = brim(b, true, false),
      n = brim(a, false, false),
      o = brim(b, false, false)
    const p = brim(a, false, true),
      r = brim(b, false, true)
    f.tri(l, m, n, 0xc57836)
    f.tri(m, o, n, 0xc57836)
    f.tri(p, r, l, bootRim)
    f.tri(r, m, l, bootRim)
    f.tri(n, o, p, 0xefaa57)
    f.tri(o, r, p, 0xefaa57)
  }
  f.loft(
    [
      [0, 0.177, 0, 0.259, 0.26],
      [0, 0.259, 0, 0.245, 0.254],
      [0, 0.38, 0.012, 0.213, 0.222],
      [0, 0.411, 0.016, 0.165, 0.191],
    ],
    0xbc6c2c,
    14,
    true,
  )
  f.loft(
    [
      [0, 0.215, 0, 0.265, 0.27],
      [0, 0.274, 0, 0.249, 0.261],
    ],
    dark,
    16,
    true,
  )
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const a = i * 0.68 + 0.44
      f.oval([s * 0.257 * Math.sin(a), 0.247, 0.263 * Math.cos(a)], [0.016, 0.016, 0.016], brass, 0)
    }
    f.oval([0, 0.246, s * 0.269], [0.056, 0.049, 0.015], brass, 1)
    f.oval([0, 0.246, s * 0.28], [0.033, 0.031, 0.011], turquoise, 1)
  }
}
function makeHead(parent: T.Group) {
  const head = joint(parent, 0, 0.589, -0.017)
  const f = new Forms()
  f.oval([0, 0, 0], [0.218, 0.222, 0.212], skin, 2)
  f.oval([0, 0.047, 0.048], [0.256, 0.239, 0.226], copper, 2)
  for (const s of [-1, 1]) {
    f.oval([s * 0.207, -0.038, 0.014], [0.043, 0.061, 0.041], skin)
    f.oval([s * 0.086, 0.007, -0.186], [0.046, 0.058, 0.029], 0x54271c)
    f.oval([s * 0.086, 0.003, -0.191], [0.042, 0.05, 0.028], 0xfff3da)
    f.oval([s * 0.084, 0.008, -0.206], [0.032, 0.043, 0.019], 0x15995d)
    f.oval([s * 0.083, 0.013, -0.218], [0.018, 0.032, 0.011], 0x113333)
    f.oval([s * 0.074, 0.029, -0.231], [0.009, 0.012, 0.006], 0xffffff)
    f.rod([s * 0.045, 0.082, -0.196], [s * 0.128, 0.079, -0.162], 0.01, 0.012, 0x963c1c)
    f.oval([s * 0.124, -0.056, -0.164], [0.044, 0.022, 0.015], 0xf18a64)
    for (let i = 0; i < 3; i++)
      f.oval(
        [s * (0.093 + i * 0.022), -0.047 + (i % 2) * 0.01, -0.194 + i * 0.012],
        [0.005, 0.005, 0.006],
        0x9e4724,
        0,
      )
    f.oval([s * 0.184, 0.04, -0.112], [0.046, 0.169, 0.058], orange, 1, [0.19, 0, s * 0.14])
    f.oval([s * 0.203, -0.116, -0.036], [0.036, 0.143, 0.05], copper, 1, [-0.3, 0, -s * 0.1])
  }
  f.oval([0, -0.038, -0.213], [0.023, 0.022, 0.017], skin)
  f.rod([-0.039, -0.093, -0.191], [0, -0.102, -0.193], 0.006, 0.008, 0x9e4228)
  f.rod([0, -0.102, -0.193], [0.044, -0.09, -0.19], 0.008, 0.005, 0x9e4228)
  f.oval([-0.072, 0.149, -0.167], [0.169, 0.065, 0.044], orange, 1, [0, -0.27, 0.39])
  hat(f)
  f.build(head)
  const hair = new Hair()
  const h = new Forms()
  h.oval([0, -0.128, 0.074], [0.24, 0.249, 0.136], copper)
  for (let i = -4; i <= 4; i++) {
    const x = i * 0.049,
      z = 0.102 - i * i * 0.006
    const tint = [0xd6420d, copper, orange, 0xf96916, 0xe5440c][(i + 5) % 5]!
    const l = 0.59 - 0.008 * i * i + 0.034 * Math.sin(i * 4)
    hair.lock(h.count, x, z, l)
    h.loft(
      [
        [x * 0.75 + 0.066, -l, z + 0.232, 0.004],
        [x * 1.07 + 0.034, -l + 0.075, z + 0.161, 0.05, 0.039],
        [x * 1.06, -0.329, z + 0.106, 0.067, 0.059],
        [x * 1.11, -0.164, z + 0.072, 0.064, 0.071],
        [x, 0.013, z + 0.026, 0.059, 0.054],
        [x * 0.86, 0.115, z - 0.034, 0.047],
      ],
      tint,
      7,
      true,
    )
    if (i % 3 === 0) h.rod([x, -0.179, z + 0.143], [x + 0.035, -l + 0.052, z + 0.2], 0.013, 0.003, amber)
  }
  hair.bind(h, joint(head, 0, 0.065, 0.106))
  return { head, hair }
}
function limb(parent: T.Group, upper: T.Group, side: number) {
  const shoulder = joint(upper, side * 0.174, 0.364, 0)
  const arm = new Forms()
  arm.rod([0, 0.009, 0], [side * 0.025, -0.199, 0.01], 0.071, 0.056, turquoise, 9)
  arm.oval([0, -0.016, 0], [0.073, 0.078, 0.079], turquoise)
  arm.rod([side * 0.025, -0.163, 0], [side * 0.025, -0.211, 0], 0.065, 0.063, 0xffdfa6, 9)
  const elbow = joint(shoulder, side * 0.025, -0.193, 0)
  elbow.name = side < 0 ? 'left elbow' : 'right elbow'
  arm.build(shoulder)
  const wrist = new Forms()
  wrist.rod([0, 0, 0], [-side * 0.015, -0.174, 0], 0.048, 0.04, skin, 8)
  wrist.rod([-side * 0.015, -0.135, 0], [-side * 0.015, -0.181, 0], 0.049, 0.045, boot)
  wrist.oval([-side * 0.018, -0.203, 0], [0.05, 0.068, 0.049], skin)
  wrist.build(elbow)
  const hip = joint(parent, side * 0.092, 0, 0)
  const leg = new Forms()
  leg.rod([0, 0, 0], [0, -0.264, 0], 0.097, 0.068, denim, 9)
  leg.oval([0, -0.253, 0], [0.074, 0.078, 0.077], denim)
  leg.build(hip)
  const knee = joint(hip, 0, -0.262, 0)
  const foot = new Forms()
  foot.rod([0, 0, 0], [0, -0.128, 0], 0.067, 0.059, denim)
  foot.rod([0, -0.073, 0], [0, -0.259, 0], 0.085, 0.06, boot, 10)
  foot.rod([0, -0.068, 0], [0, -0.108, 0], 0.088, 0.083, bootRim, 10)
  foot.oval([side * 0.081, -0.099, 0], [0.012, 0.03, 0.032], brass, 0)
  foot.oval([0, -0.258, -0.042], [0.069, 0.068, 0.127], boot)
  foot.oval([0, -0.297, -0.04], [0.073, 0.028, 0.131], dark)
  foot.build(knee)
  const hand = new T.Vector3(-side * 0.018, -0.203, 0)
  return { shoulder, elbow, hip, knee, side, hand }
}

// Solve the arms in torso space. Keep each hand on its side of the pommel
// while the torso leans independently of the saddle.
const direction = new T.Vector3(),
  grip = new T.Vector3(),
  pole = new T.Vector3(),
  wrist = new T.Vector3()
const rotation = new T.Quaternion(),
  inverse = new T.Quaternion()
function holdPommel(arm: ReturnType<typeof limb>, upper: T.Group, rise: number, seat: number, hug: number) {
  const { shoulder, elbow, side, hand } = arm
  inverse.copy(upper.quaternion).invert()
  grip
    .set(side * mix(0.042, 0.144, hug), 0.12 - rise - 0.265 * hug, -0.274 - 0.343 * hug)
    .applyQuaternion(inverse)
    .sub(shoulder.position)
  const length = Math.min(grip.length(), elbow.position.length() + hand.length() - 0.001)
  grip.normalize()
  const along = (length * length + elbow.position.lengthSq() - hand.lengthSq()) / (2 * length)
  const out = Math.sqrt(Math.max(0, elbow.position.lengthSq() - along * along))
  pole.set(side * (0.56 + hug), -1, 0.55)
  pole.addScaledVector(grip, -pole.dot(grip)).normalize().multiplyScalar(out).addScaledVector(grip, along)
  rotation.setFromUnitVectors(wrist.copy(elbow.position).normalize(), direction.copy(pole).normalize())
  shoulder.quaternion.slerp(rotation, seat)
  wrist.copy(grip).multiplyScalar(length).sub(pole).applyQuaternion(rotation.invert()).normalize()
  rotation.setFromUnitVectors(grip.copy(hand).normalize(), wrist)
  elbow.quaternion.slerp(rotation, seat)
}
export class Rider {
  readonly root = new T.Group()
  private body = joint(this.root)
  private upper = joint(this.body)
  private face = makeHead(this.upper)
  private limbs = [-1, 1].map((s) => limb(this.body, this.upper, s))
  constructor() {
    const f = new Forms()
    f.oval([0, 0.018, 0], [0.185, 0.127, 0.123], denim)
    f.loft(
      [
        [0, 0.036, 0, 0.16, 0.115],
        [0, 0.207, 0, 0.138, 0.093],
        [0, 0.36, 0, 0.19, 0.12],
        [0, 0.405, 0, 0.13, 0.09],
      ],
      turquoise,
      10,
      true,
    )
    for (const s of [-1, 1])
      f.oval([s * 0.112, 0.255, 0.005], [0.065, 0.181, 0.113], jacket, 1, [0, 0, -s * 0.06])
    f.rod([0, 0.043, 0], [0, 0.117, 0], 0.163, 0.152, boot, 12)
    f.oval([0, 0.078, -0.157], [0.058, 0.044, 0.018], brass)
    f.rod([0, 0.369, 0], [0, 0.479, 0], 0.072, 0.061, skin)
    f.oval([0, 0.418, 0], [0.164, 0.075, 0.149], red)
    f.oval([0, 0.409, -0.087], [0.092, 0.107, 0.079], red)
    f.oval([-0.152, 0.372, 0.16], [0.056, 0.037, 0.164], red, 0, [0.4, -0.78, 0])
    f.build(this.upper)
    this.root.traverse((part) => {
      if (part instanceof T.Mesh)
        soften(part, part.parent === this.face.head ? 0.77 : part instanceof T.SkinnedMesh ? 0.63 : 0.52)
    })
  }
  update(player: Player, saddle: SaddlePose, t: number, wind = 0.14) {
    this.root.visible = !player.inTent
    if (player.inTent) return
    const { girl, cat, seat } = player
    const sit = smooth(0, 1, player.sitPose) * (1 - seat)
    const pose = player.riderPose(saddle)
    const walking = (1 - seat) * smooth(0, 1.3, girl.speed)
    const running = seat * smooth(1, 13, cat.speed)
    const pitch = saddle.pitch * seat
    const load = saddle.load * seat
    const extension = saddle.extension * seat
    const sprint = saddle.sprint * seat
    // Rise out of the seat as the back flattens. Bend into the saddle as it
    // arches, countering most of its pitch through the waist and neck.
    const hug = saddle.hug * seat
    const leap = seat * smooth(0, 0.65, player.lift)
    const rise = 0.046 * (sprint + extension) - 0.009 * load + 0.065 * leap + 0.035 * player.landing
    this.root.position.set(pose.x, pose.y, pose.z)
    this.root.rotation.y = pose.yaw
    this.body.rotation.set(pitch, 0, saddle.roll * seat)
    const hipHeight = mix(0.574 + 0.033 * Math.abs(Math.sin(girl.stride)) * walking, 0.048, seat) + rise
    this.body.position.set(0, mix(hipHeight, 0.135, sit), 0).applyQuaternion(this.body.quaternion)
    const lean = -0.105 * seat - 0.24 * running - 0.145 * sprint + 0.084 * extension
    this.upper.rotation.x =
      lean -
      0.7 * pitch -
      0.03 * load +
      0.018 * Math.sin(t * 2.7) -
      1.14 * hug -
      leap * (0.19 + player.jumpSlope * 0.14) -
      0.16 * player.landing
    this.upper.rotation.z = -0.16 * hug
    this.upper.rotation.x -= 0.12 * sit
    this.face.head.rotation.y = (-0.24 * Math.sin(t * 0.84) - 0.12) * (1 - running) * (1 - hug) + 0.56 * hug
    this.face.head.rotation.x =
      0.18 * running + 0.22 * sprint - 0.27 * pitch - 0.065 * extension + 0.52 * hug + leap * 0.15
    this.face.head.rotation.x -= 0.13 * sit
    this.face.hair.update(
      t,
      pose.yaw + this.face.head.rotation.y,
      player.focus.speed,
      player.steering,
      pose.y,
      wind,
      player.focus.stride,
    )
    for (const arm of this.limbs) {
      const { shoulder, elbow, hip, knee, side } = arm
      const stride = walking * Math.sin(girl.stride) * side
      shoulder.rotation.set(-stride * 0.52, 0, side * 0.13)
      elbow.rotation.set(0.14, 0, 0)
      if (seat > 0) holdPommel(arm, this.upper, rise, seat, hug)
      hip.rotation.order = 'ZXY'
      hip.rotation.z = side * (seat * 1.15 - rise * 2.18)
      hip.rotation.x = mix(stride * 0.66, 0.6, seat) - rise * 1.06 - 0.055 * load
      knee.rotation.z = -side * (seat * 0.99 - rise * 1.54)
      knee.rotation.x =
        mix(-Math.max(0, side * Math.cos(girl.stride)) * walking * 0.73, -0.84, seat) +
        rise * 1.76 +
        0.09 * load
      // Draw the knees up and rest the forearms across them.
      hip.rotation.x = mix(hip.rotation.x, 2.14 + side * 0.06, sit)
      knee.rotation.x = mix(knee.rotation.x, -1.69, sit)
      hip.rotation.z -= side * 0.28 * sit
      shoulder.rotation.x = mix(shoulder.rotation.x, 0.81, sit)
      elbow.rotation.x = mix(elbow.rotation.x, 0.92, sit)
      elbow.rotation.z -= side * 0.53 * sit
    }
  }
}
