import * as T from 'three'
import { Forms, joint, type Vec } from './forms.ts'

// Face -Z, with the wrists hinging separately from the shoulders.
export function bat() {
  const root = new T.Group()
  const f = new Forms()
  const fur = 0x523143
  f.loft(
    [
      [0, 0, -0.16, 0.055],
      [0, 0, -0.08, 0.094, 0.077],
      [0, 0, 0.06, 0.064],
      [0, 0, 0.18, 0.015],
    ],
    fur,
    7,
    false,
    0xca845d,
  )
  f.oval([0, 0.03, -0.13], [0.085, 0.082, 0.077], 0x8e5147, 0)
  for (const s of [-1, 1]) {
    f.loft(
      [
        [0.043 * s, 0.06, -0.127, 0.036],
        [0.067 * s, 0.12, -0.127, 0.035, 0.024],
        [0.088 * s, 0.19, -0.112, 0.004],
      ],
      fur,
      5,
      true,
    )
    f.tri([s * 0.032, 0.083, -0.157], [s * 0.09, 0.107, -0.152], [s * 0.08, 0.16, -0.134], 0xd78977)
    f.oval([0.041 * s, 0.05, -0.19], [0.014, 0.015, 0.01], 0xfed693, 0)
    f.tri([0, 0, 0.07], [s * 0.111, 0, 0.185], [0, 0, 0.216], 0x4b2940)
  }
  f.build(root)
  const wings = [-1, 1].map((s) => {
    const shoulder = joint(root, s * 0.044, 0.018, 0)
    const wrist = joint(shoulder, s * 0.246, 0.025, -0.16)
    const arm = new Forms(),
      hand = new Forms()
    const elbow: Vec = [s * 0.123, 0.065, 0.02]
    const palm: Vec = [s * 0.246, 0.025, -0.16]
    const foot: Vec = [s * 0.063, -0.01, 0.184]
    const seam: Vec = [s * 0.246, 0.025, 0.109]
    const bone = 0xe7a475
    arm.rod([0, 0, 0], elbow, 0.025, 0.018, bone, 4)
    arm.rod(elbow, palm, 0.018, 0.012, bone, 4)
    arm.tri([0, 0, 0], elbow, foot, 0x563049)
    arm.tri(elbow, palm, foot, 0x72374d)
    arm.tri(palm, [s * 0.148, 0.014, 0.093], foot, 0x944c57)
    arm.tri(palm, seam, [s * 0.148, 0.014, 0.093], 0x72354d)
    arm.build(shoulder)
    // The thin trailing membrane bows inward between the fingers.
    const fingers: Vec[] = [
      [0, 0, 0.269],
      [s * 0.077, 0.012, 0.214],
      [s * 0.151, -0.03, 0.269],
      [s * 0.19, -0.025, 0.184],
      [s * 0.252, -0.046, 0.153],
      [s * 0.29, -0.052, 0.148],
      [s * 0.38, -0.1, 0.184],
    ]
    for (let i = 0; i < fingers.length; i++) {
      const end = fingers[i]!
      if (i) hand.tri([0, 0, 0], fingers[i - 1]!, end, 0x73374e, i % 2 ? 0xb86469 : 0xe79273, 0xc36a66)
      if (i % 2 === 0) hand.rod([0, 0, 0], end, i === 6 ? 0.014 : 0.007, 0.002, bone, 4)
    }
    hand.build(wrist)
    return { s, shoulder, wrist }
  })
  return {
    root,
    pose(phase: number, flap: number) {
      for (const { s, shoulder, wrist } of wings) {
        shoulder.rotation.z = s * (0.14 + Math.sin(phase) * 0.86 * flap)
        wrist.rotation.z = s * (-0.15 + Math.sin(phase - 1.08) * 0.73 * flap)
      }
    },
  }
}

export function lizard(shade: T.Material) {
  const root = new T.Group()
  const shadow = new T.Mesh(new T.PlaneGeometry(0.66, 1.35), shade)
  shadow.rotation.x = -Math.PI / 2
  root.add(shadow)
  const body = joint(root)
  const f = new Forms()
  const jade = 0x2d9584,
    stripe = 0xc6ea78,
    amber = 0xff9939
  f.loft(
    [
      [0, 0.118, -0.217, 0.06],
      [0, 0.11, -0.106, 0.095, 0.083],
      [0, 0.098, 0.063, 0.112, 0.081],
      [0, 0.09, 0.22, 0.054, 0.05],
    ],
    jade,
    8,
    false,
    0xf1d190,
  )
  f.loft(
    [
      [0, 0.147, -0.366, 0.048, 0.04],
      [0, 0.167, -0.275, 0.099, 0.076],
      [0, 0.152, -0.22, 0.087, 0.073],
      [0, 0.12, -0.175, 0.064, 0.049],
    ],
    amber,
    8,
    false,
    0xffdb8a,
  )
  for (const s of [-1, 1]) {
    f.oval([s * 0.072, 0.19, -0.288], [0.029, 0.031, 0.03], 0x1e1a26, 1)
    f.oval([s * 0.086, 0.204, -0.307], [0.008, 0.008, 0.008], 0xffedb9, 0)
    for (let i = 0; i < 5; i++) {
      const z = 0.062 * i - 0.127
      f.oval([s * 0.056, 0.169 - i * 0.004, z], [0.024, 0.013, 0.027], i % 2 ? 0x124257 : stripe, 0)
    }
  }
  f.build(body)
  const tail = joint(body, 0, 0.093, 0.176)
  const fan = new Forms()
  fan.loft(
    [
      [0, 0, 0, 0.064],
      [0.026, -0.013, 0.17, 0.044],
      [0.112, -0.049, 0.34, 0.028],
      [0.139, -0.066, 0.46, 0.017],
      [0.128, -0.075, 0.59, 0.004],
    ],
    0x40999a,
    6,
  )
  fan.rod([0.08, -0.036, 0.274], [0.096, -0.042, 0.307], 0.037, 0.035, 0x163850)
  fan.rod([0.123, -0.055, 0.38], [0.131, -0.061, 0.408], 0.027, 0.025, stripe)
  fan.build(tail)
  const pairs = [-1, 1].map((s) => {
    const pivot = joint(body)
    const legs = new Forms()
    for (const k of [-1, 1]) {
      const x = k * s
      const knee: Vec = [x * 0.162, 0.071, k * 0.069]
      const ankle: Vec = [x * 0.196, 0.016, k * 0.174]
      legs.rod([x * 0.055, 0.11, k * 0.12], knee, 0.037, 0.027, jade)
      legs.rod(knee, ankle, 0.026, 0.016, 0x67b87e)
      for (let j = -1; j <= 1; j++)
        legs.rod(
          ankle,
          [x * (0.23 + 0.026 * j), 0.012, k * 0.174 - 0.055 + 0.015 * j],
          0.011,
          0.004,
          0xf9be62,
          4,
        )
    }
    legs.build(pivot)
    return pivot
  })
  return {
    root,
    pose(phase: number, speed: number) {
      const step = Math.sin(phase) * speed
      body.rotation.y = step * 0.14
      tail.rotation.y = -step * 0.44 + Math.sin(phase * 0.35) * 0.14
      for (const [i, pair] of pairs.entries()) {
        const sign = i === 0 ? 1 : -1
        pair.rotation.y = sign * step * 0.34
        pair.position.y = Math.max(0, sign * Math.cos(phase)) * speed * 0.033
      }
    },
  }
}
