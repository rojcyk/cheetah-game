import { type Group, Vector3 } from 'three'
import { Step, SHIN, SOLE, THIGH } from '../game/footsteps.ts'
import { joint, type Vec } from './forms.ts'
import { Sculpt, sides } from './sculpt.ts'

const skin = 0xffc393,
  teal = 0x119e9d,
  turquoise = 0x36d6c3,
  cream = 0xffdda1
const dark = 0x3c1d23,
  leather = 0x7d3521,
  trim = 0xca6e30,
  gold = 0xffbf50
const denim = 0x244665,
  faded = 0x386486

export function outfit(upper: Group) {
  const f = new Sculpt()
  f.profile(
    [
      [0, -0.064, 0.014, 0.112, 0.076, denim],
      [0, -0.042, 0.008, 0.156, 0.103, denim],
      [0, 0.013, 0.008, 0.17, 0.114, denim],
      [0, 0.088, 0, 0.146, 0.094, faded],
    ],
    14,
    true,
  )
  // Two open sides of a suede waistcoat over the linen shirt.
  f.profile(
    [
      [0, 0.066, 0, 0.148, 0.098, 0x0b757a],
      [0, 0.114, 0, 0.148, 0.102, teal],
      [0, 0.136, 0, 0.143, 0.098, turquoise],
      [0, 0.161, 0, 0.14, 0.101, teal],
      [0, 0.308, 0, 0.161, 0.12, turquoise],
      [0, 0.374, 0, 0.171, 0.098, teal],
      [0, 0.41, 0, 0.1, 0.077, 0x046b6a],
    ],
    16,
    true,
  )
  for (const s of sides) {
    const panels = [
      [0.086, 0.162, 0.116, 0.35],
      [0.112, 0.157, 0.111, 0.24],
      [0.201, 0.151, 0.117, 0.235],
      [0.3, 0.174, 0.132, 0.28],
      [0.353, 0.181, 0.121, 0.46],
      [0.404, 0.127, 0.089, 0.63],
    ] as const
    const seam = (offset: number) =>
      panels.map(([y, w, d, opening], i): Vec => {
        const a = opening + offset * (Math.PI - opening)
        return [s * w * Math.sin(a), y + (i === 0 ? 0.016 * Math.cos(a * 2.7 + 0.5) : 0), -d * Math.cos(a)]
      })
    let last = seam(0)
    for (let i = 0; i < 10; i++) {
      const next = seam(0.037 + i * 0.107)
      f.strip(
        last.map((p, j) => [p, next[j]!]),
        i === 0 ? trim : leather,
        i === 0 ? 0xf9aa55 : i === 1 ? 0xa64e24 : leather,
      )
      last = next
    }
    for (const [x, y, z] of [
      [0.06, 0.167, -0.11],
      [0.068, 0.252, -0.117],
      [0.113, 0.34, -0.096],
    ] as const)
      f.oval([s * x, y, z], [0.009, 0.009, 0.006], gold, 0)
    f.strip(
      [
        [
          [s * 0.159, 0.338, -0.057],
          [s * 0.158, 0.352, -0.057],
        ],
        [
          [s * 0.113, 0.319, -0.102],
          [s * 0.113, 0.333, -0.102],
        ],
        [
          [s * 0.068, 0.344, -0.121],
          [s * 0.068, 0.358, -0.121],
        ],
      ],
      trim,
      cream,
    )
  }
  f.profile(
    [
      [0, 0.027, 0, 0.176, 0.121, dark],
      [0, 0.034, 0, 0.178, 0.124, 0x954225],
      [0, 0.039, 0, 0.177, 0.123, 0x57251b],
      [0, 0.087, 0, 0.166, 0.117, 0x692d1d],
      [0, 0.094, 0, 0.164, 0.114, trim],
    ],
    16,
    true,
  )
  f.oval([0, 0.058, -0.125], [0.049, 0.039, 0.013], gold)
  f.oval([0, 0.058, -0.137], [0.034, 0.025, 0.007], leather)
  f.oval([0, 0.058, -0.143], [0.021, 0.02, 0.005], turquoise, 0)
  for (const s of sides) f.oval([s * 0.09, 0.059, -0.103], [0.009, 0.009, 0.008], gold, 0)
  f.rod([0, 0.371, 0], [0, 0.505, 0], 0.066, 0.062, skin, 12)
  // Folded red kerchief with a pointed end and cream edging.
  // The ends tuck into the front of the vest, below the back neckline.
  f.profile(
    [
      [0, 0.368, -0.084, 0.078, 0.045, 0x951a1e],
      [0, 0.389, -0.074, 0.12, 0.064, 0xea281e],
      [0, 0.408, -0.07, 0.103, 0.059, 0xff502a],
      [0, 0.414, -0.073, 0.081, 0.043, 0xb91d19],
    ],
    14,
    true,
  )
  for (const s of sides) {
    const collar: Vec = [s * 0.108, 0.398, -0.068],
      point: Vec = [0.006, 0.25, -0.139]
    f.fan(
      [s * 0.05, 0.357, -0.142],
      [collar, [0, 0.396, -0.135], [0.006, 0.313, -0.157], point],
      0xff4728,
      0xc61b15,
    )
    f.strip(
      [
        [
          [s * 0.094, 0.387, -0.083],
          [s * 0.099, 0.393, -0.081],
        ],
        [
          [s * 0.055, 0.324, -0.128],
          [s * 0.058, 0.334, -0.13],
        ],
        [
          [0.006, 0.268, -0.145],
          [0.006, 0.28, -0.149],
        ],
      ],
      0xff994d,
      cream,
    )
  }
  f.build(upper).scale.set(0.9, 1, 0.92)
}

function sleeve(shoulder: Group, elbow: Group, s: number) {
  const arm = new Sculpt()
  arm.profile(
    [
      [s * 0.024, -0.181, 0, 0.05, 0.05, teal],
      [s * 0.022, -0.145, 0, 0.059, 0.067, teal],
      [s * 0.019, -0.129, 0, 0.054, 0.06, 0x097e83],
      [s * 0.01, -0.065, 0, 0.06, 0.065, teal],
      [0, -0.017, 0, 0.068, 0.074, turquoise],
      [-s * 0.009, 0.019, 0, 0.059, 0.059, turquoise],
      [-s * 0.019, 0.041, 0, 0.031, 0.04, teal],
    ],
    10,
    true,
  )
  arm.profile(
    [
      [s * 0.025, -0.199, 0, 0.053, 0.054, 0xe68c47],
      [s * 0.025, -0.19, 0, 0.061, 0.062, cream],
      [s * 0.022, -0.157, 0, 0.063, 0.065, 0xffefc3],
      [s * 0.021, -0.15, 0, 0.058, 0.061, 0xf6b568],
    ],
    10,
    true,
  )
  arm.build(shoulder).scale.set(0.91, 1, 0.94)
  const fore = new Sculpt()
  fore.profile(
    [
      [-s * 0.017, -0.188, 0, 0.03, 0.032, skin],
      [-s * 0.012, -0.121, 0, 0.033, 0.036, skin],
      [-s * 0.006, -0.051, 0, 0.043, 0.045, 0xffcda0],
      [0, 0, 0, 0.042, 0.044, 0xf4a373],
      [0, 0.029, 0, 0.022, 0.023, skin],
    ],
    10,
    true,
  )
  fore.profile(
    [
      [-s * 0.016, -0.174, 0, 0.039, 0.04, trim],
      [-s * 0.015, -0.163, 0, 0.04, 0.042, leather],
      [-s * 0.014, -0.141, 0, 0.041, 0.043, dark],
      [-s * 0.013, -0.133, 0, 0.042, 0.044, trim],
    ],
    9,
    true,
  )
  fore.oval([s * 0.026, -0.154, 0], [0.008, 0.013, 0.014], gold, 0)
  fore.profile(
    [
      [-s * 0.023, -0.259, -0.012, 0.019, 0.023, 0xea9264],
      [-s * 0.023, -0.246, -0.007, 0.034, 0.04, skin],
      [-s * 0.018, -0.215, 0, 0.04, 0.045, skin],
      [-s * 0.018, -0.19, 0, 0.033, 0.041, 0xffd1ab],
      [-s * 0.016, -0.169, 0, 0.029, 0.03, skin],
    ],
    9,
    true,
  )
  fore.oval([-s * 0.037, -0.208, -0.034], [0.019, 0.03, 0.019], skin, 1, [0.28, 0, -s * 0.18])
  fore.build(elbow).scale.set(0.91, 1, 0.94)
}

function jeans(hip: Group, knee: Group, s: number) {
  const leg = new Sculpt()
  leg.profile(
    [
      [0, -THIGH - 0.052, 0, 0.036, 0.03, denim],
      [0, -THIGH - 0.025, -0.003, 0.061, 0.062, denim],
      [0, -THIGH + 0.015, -0.005, 0.066, 0.071, faded],
      [0, -THIGH + 0.048, 0, 0.065, 0.067, denim],
      [0, -0.127, 0.004, 0.077, 0.086, denim],
      [0, -0.047, 0.005, 0.089, 0.097, faded],
      [0, 0.027, 0.005, 0.082, 0.092, denim],
      [0, 0.056, 0.005, 0.06, 0.063, denim],
    ],
    10,
    true,
  )
  leg.build(hip).scale.set(0.91, 1, 0.94)
  const calf = new Sculpt()
  calf.profile(
    [
      [0, -0.138, 0.009, 0.052, 0.06, denim],
      [0, -0.089, 0.006, 0.064, 0.071, denim],
      [0, -0.066, 0.002, 0.059, 0.066, faded],
      [0, -0.019, 0, 0.066, 0.065, denim],
      [0, 0.03, 0, 0.054, 0.054, denim],
    ],
    10,
    true,
  )
  calf.profile(
    [
      [0, -SHIN - 0.013, 0, 0.041, 0.045, leather],
      [0, -SHIN + 0.021, 0, 0.049, 0.051, leather],
      [0, -SHIN + 0.051, 0, 0.052, 0.056, leather],
      [0, -0.135, 0.006, 0.069, 0.075, 0x84381e],
      [0, -0.091, 0.006, 0.072, 0.077, leather],
    ],
    10,
    true,
  )
  calf.profile(
    [
      [0, -0.13, 0.006, 0.071, 0.077, trim],
      [0, -0.115, 0.006, 0.077, 0.082, 0x963c1e],
      [0, -0.084, 0.005, 0.08, 0.084, trim],
      [0, -0.078, 0.005, 0.076, 0.081, 0xe89543],
    ],
    10,
    true,
  )
  calf.oval([s * 0.077, -0.108, 0], [0.009, 0.023, 0.021], gold, 0)
  calf.oval([s * 0.084, -0.108, 0], [0.006, 0.013, 0.011], turquoise, 0)
  calf.build(knee).scale.set(0.91, 1, 0.94)
}

function boot(ankle: Group) {
  const f = new Sculpt()
  f.profile(
    [
      [0, -SOLE, -0.05, 0.061, 0.117, dark],
      [0, -SOLE + 0.019, -0.05, 0.064, 0.12, 0x512027],
      [0, -SOLE + 0.025, -0.05, 0.063, 0.12, trim],
      [0, -0.017, -0.053, 0.06, 0.111, leather],
      [0, 0.006, -0.038, 0.057, 0.091, 0x9b4424],
      [0, 0.036, 0, 0.055, 0.061, leather],
      [0, 0.053, 0, 0.047, 0.05, leather],
    ],
    14,
    true,
  )
  f.build(ankle).scale.set(0.91, 1, 0.94)
}

export function limb(parent: Group, upper: Group, side: number) {
  const name = side < 0 ? 'left' : 'right'
  const shoulder = joint(upper, side * 0.157, 0.364, 0)
  const elbow = joint(shoulder, side * 0.025, -0.193, 0)
  elbow.name = name + ' elbow'
  sleeve(shoulder, elbow, side)
  const hip = joint(parent, side * 0.077, 0, 0)
  const knee = joint(hip, 0, -THIGH, 0)
  const ankle = joint(knee, 0, -SHIN, 0)
  ankle.name = name + ' ankle'
  jeans(hip, knee, side)
  boot(ankle)
  const hand = new Vector3(-side * 0.018, -0.203, 0)
  return { step: new Step(), shoulder, elbow, hip, knee, ankle, side, hand }
}
