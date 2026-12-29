import { Group, type SkinnedMesh } from 'three'
import { hips } from '../game/footsteps.ts'
import { clamp, smooth, TAU } from '../game/math.ts'
import type { Merchant } from '../game/merchant.ts'
import { ground } from '../game/terrain.ts'
import { joint } from './forms.ts'
import { bindClothing, dress, limb } from './riderBody.ts'
import { cheeks, eyes } from './riderHead.ts'
import { Sculpt, sides } from './sculpt.ts'

const hair = 0x281829,
  gold = 0xffbd37,
  indigo = 0x452657,
  jade = 0x11a599

export function merchantHead(parent: Group) {
  const head = joint(parent, 0, 0.618, -0.02)
  const f = new Sculpt()
  cheeks(f, 0xab5b3b, hair)
  f.oval([0, 0.076, 0.073], [0.245, 0.23, 0.238], hair, 2)
  f.oval([0, 0.315, 0.118], [0.177, 0.149, 0.173], hair, 2)
  for (let i = 0; i < 13; i++) {
    const a = (TAU * i) / 13
    f.oval(
      [0.158 * Math.sin(a), 0.31 + 0.041 * Math.cos(a * 4), 0.117 + 0.14 * Math.cos(a)],
      [0.085, 0.106, 0.091],
      i % 2 ? hair : 0x382036,
    )
  }
  // The head wrap is rolled in two layers with a turquoise brooch.
  f.profile(
    [
      [0, 0.084, 0.013, 0.235, 0.234, 0xb83423],
      [0, 0.126, 0.015, 0.258, 0.25, 0xff8423],
      [0, 0.184, 0.023, 0.255, 0.255, gold],
      [0, 0.21, 0.03, 0.245, 0.242, 0xef6226],
      [0, 0.24, 0.046, 0.234, 0.231, 0xff9a27],
      [0, 0.269, 0.073, 0.198, 0.204, gold],
    ],
    24,
    true,
  )
  for (const s of sides) {
    f.oval([s * 0.102, 0.159, -0.199], [0.145, 0.052, 0.044], 0xffad31, 1, [0, -s * 0.55, s * 0.37])
    f.oval([s * 0.189, 0.045, -0.052], [0.036, 0.084, 0.06], hair)
    f.oval([s * 0.219, -0.08, -0.027], [0.023, 0.024, 0.021], gold)
    f.oval([s * 0.223, -0.136, -0.026], [0.029, 0.05, 0.024], jade, 1)
    f.oval([s * 0.223, -0.181, -0.026], [0.016, 0.016, 0.018], gold)
  }
  f.oval([0, 0.135, -0.243], [0.056, 0.067, 0.028], gold)
  f.oval([0, 0.134, -0.259], [0.039, 0.051, 0.022], jade)
  f.oval([0.01, 0.15, -0.28], [0.009, 0.013, 0.006], 0xe9fff4, 0)
  return { head, mesh: f.build(head), eyes: eyes(head) }
}

function backpack(parent: Group) {
  const f = new Sculpt()
  f.profile(
    [
      [0, 0.016, 0.21, 0.167, 0.077, 0x54231d],
      [0, 0.054, 0.21, 0.221, 0.115, 0x893423],
      [0, 0.36, 0.21, 0.223, 0.118, 0xaa5027],
      [0, 0.426, 0.21, 0.19, 0.102, 0x5c2d27],
    ],
    8,
    true,
  )
  f.oval([0, 0.293, 0.311], [0.213, 0.113, 0.048], 0xcc642a)
  f.oval([0, 0.219, 0.352], [0.044, 0.04, 0.019], gold)
  // Bolts of cloth lashed across the pack, with contrasting rolled ends.
  for (let i = 0; i < 2; i++) {
    const y = 0.45 + i * 0.115,
      z = 0.213 + i * 0.029
    f.rod([-0.287, y, z], [0.287, y, z], 0.081, 0.081, i ? jade : indigo, 12)
    for (const s of sides) {
      f.rod([s * 0.151, y, z], [s * 0.188, y, z], 0.086, 0.086, 0x763426, 12)
      f.rod([s * 0.286, y, z], [s * 0.291, y, z], 0.056, 0.056, gold, 12)
      f.rod([s * 0.291, y, z], [s * 0.297, y, z], 0.036, 0.036, indigo, 12)
    }
  }
  return f.build(parent)
}

// Keep the wrap, the pack and a moving silhouette even when Nia is only
// a few pixels high. This version follows the same joints as the full rig.
function distantTraveller(upper: Group, limbs: ReturnType<typeof limb>[]) {
  const f = new Sculpt()
  f.oval([0, 0.63, 0], [0.24, 0.24, 0.23], 0x995435, 0)
  f.oval([0, 0.72, 0.105], [0.25, 0.23, 0.21], hair, 0)
  f.oval([0, 0.94, 0.1], [0.21, 0.16, 0.2], hair, 0)
  f.rod([0, 0.717, 0], [0, 0.837, 0.02], 0.253, 0.236, 0xff9a27, 8)
  f.rod([0, -0.07, 0], [0, 0.39, 0], 0.16, 0.172, 0x0a8c94, 8)
  f.rod([0, 0.067, 0], [0, 0.11, 0], 0.17, 0.17, gold, 8)
  f.oval([0, 0.248, 0.197], [0.25, 0.31, 0.17], 0x893423, 0)
  for (const y of [0.45, 0.56])
    f.rod([-0.29, y, 0.214], [0.29, y, 0.214], 0.078, 0.078, y === 0.45 ? indigo : jade)
  const pieces = [f.build(upper)]
  for (const { hip, knee, shoulder } of limbs) {
    const arm = new Sculpt(),
      leg = new Sculpt(),
      boot = new Sculpt()
    arm.rod([0, 0, 0], [0, -0.23, 0], 0.075, 0.051, 0x0a8c94)
    arm.rod([0, -0.23, 0], [0, -0.41, -0.075], 0.05, 0.044, 0x995435)
    leg.rod([0, 0, 0], [0, -0.29, 0], 0.081, 0.058, indigo)
    boot.rod([0, 0, 0], [0, -0.29, -0.018], 0.063, 0.058, 0x402b50)
    pieces.push(arm.build(shoulder), leg.build(hip), boot.build(knee))
  }
  return pieces
}

export class Traveller {
  readonly root = new Group()
  private body = joint(this.root)
  private upper = joint(this.body)
  private face: Pick<ReturnType<typeof merchantHead>, 'head' | 'eyes'>
  private limbs = sides.map((s) => limb(this.body, this.upper, s))
  private near: SkinnedMesh
  private far: SkinnedMesh
  private greeting = 0

  constructor() {
    const { mesh, ...face } = merchantHead(this.upper)
    this.face = face
    this.near = bindClothing(this.root, [
      ...dress(this.upper, this.limbs, 'merchant'),
      backpack(this.upper),
      mesh,
    ])
    this.far = bindClothing(this.root, distantTraveller(this.upper, this.limbs))
    this.far.castShadow = false
  }

  dispose() {
    this.root.removeFromParent()
    this.face.eyes.geometry.dispose()
    for (const mesh of [this.near, this.far]) {
      mesh.geometry.dispose()
      mesh.skeleton.dispose()
    }
  }

  update(merchant: Merchant, t: number, viewDistance = 0) {
    const detailed = viewDistance < 23
    this.near.visible = this.face.eyes.visible = detailed
    this.far.visible = !detailed
    const { x, z, yaw, stride, waiting } = merchant
    const base = ground(x, z)
    this.root.position.set(x, base, z)
    this.root.rotation.y = yaw
    if (!waiting) this.greeting = t
    const wave = waiting ? smooth(0, 0.35, t - this.greeting) * smooth(2, 1.35, t - this.greeting) : 0
    const moving = waiting ? 0 : 1
    let height = hips(stride, moving, 0)
    for (const { side, step, hip } of this.limbs) {
      step.sample(stride, side, moving, 0)
      const dx = hip.position.x
      if (detailed)
        step.height += clamp(
          ground(
            x + dx * Math.cos(yaw) + step.z * Math.sin(yaw),
            z - dx * Math.sin(yaw) + step.z * Math.cos(yaw),
          ) - base,
          -0.08,
          0.08,
        )
      height = Math.min(height, step.reach)
    }
    const swing = Math.sin(stride + 0.14) * moving
    this.body.position.y = height
    this.upper.rotation.set(
      -0.04 * moving + 0.016 * Math.sin(t * 2.7),
      -0.12 * swing,
      0.032 * Math.cos(stride) * moving,
    )
    this.face.head.rotation.set(0.052 * wave, 0.075 * swing, 0.075 * wave + 0.024 * Math.sin(t * 1.76))
    const blink = t % 4.3
    this.face.eyes.morphTargetInfluences![0] = smooth(3.2, 3.28, blink) * smooth(3.4, 3.3, blink)
    for (const { side, step, hip, knee, ankle, shoulder, elbow } of this.limbs) {
      step.solve(height)
      hip.rotation.x = step.thigh
      knee.rotation.x = step.knee
      ankle.rotation.x = step.ankle
      const lift = side === 1 ? wave : 0
      shoulder.rotation.set(-0.08 - 0.36 * side * swing + 0.46 * lift, 0, side * (0.21 + 1.83 * lift))
      elbow.rotation.set(0.39 - 0.12 * side * swing, 0, lift * (0.96 + 0.38 * Math.sin(t * 11)))
    }
  }
}
