import { shade, type Vec } from './forms.ts'
import { Sculpt, ear, eye, ink, ivory, sides } from './sculpt.ts'

// Shared skull landmarks in head-local space. The cheeks, nose bridge and
// underjaw run out to different lengths for the three predators.
export function predatorFace(
  f: Sculpt,
  kind: 'cheetah' | 'lion' | 'hyena',
  gold: number,
  young = false,
  chin = ivory,
  highlight = 0xffcb74,
) {
  const eyes: [number, number][] = []
  const cat = kind === 'cheetah',
    dog = kind === 'hyena'
  const pale = dog ? 0xc58b5e : chin,
    mask = dog ? 0x493039 : gold
  const nose = dog ? (young ? -0.35 : -0.417) : cat ? -0.333 : -0.36
  f.pattern = cat ? 11.2 : 0
  f.profile(
    [
      [0, 0.015, -0.197, 0.136, 0.117, gold],
      [0, 0.028, -0.116, 0.217, 0.182, gold],
      [0, 0.036, 0.018, 0.246, 0.216, gold],
      [0, 0.052, 0.132, 0.209, 0.18, gold],
      [0, 0.038, 0.219, 0.119, 0.104, shade(gold, 0.8)],
    ],
    12,
    false,
    (i, _, v) => (v < -0.6 ? pale : i <= 2 ? gold : undefined),
  )
  f.pattern = 0
  const start = f.count
  // Continuous chin, draped whisker pads and a dark lip just above the chin.
  f.profile([
    [0, -0.139, nose + 0.021, 0.058, 0.031, pale],
    [0, -0.142, nose + 0.067, 0.11, 0.056, pale],
    [0, -0.108, -0.13, 0.147, 0.089, pale],
    [0, -0.061, 0.012, 0.17, 0.116, pale],
  ])
  if (!dog) {
    // The tongue and lower lip ride with the jaw. The canines stay on the skull.
    f.profile([
      [0, -0.117, -0.337, 0.05, 0.014, ink],
      [0, -0.102, -0.29, 0.102, 0.025, 0xbe5451],
      [0, -0.093, -0.22, 0.117, 0.036, 0x76232d],
      [0, -0.067, -0.107, 0.124, 0.052, 0x391627],
    ])
  }
  const end = f.count
  if (!dog) {
    // Bridge the rear of the mouth between the palate and the lower lip.
    // These facets stretch with the moving lower edge during the roar.
    f.profile(
      [
        [0, -0.109, -0.213, 0.109, 0.049, 0x431d28],
        [0, -0.101, -0.137, 0.134, 0.07, 0x531d24],
        [0, -0.07, -0.071, 0.135, 0.065, ink],
      ],
      8,
    )
  }
  const lining = f.count
  if (kind === 'lion' && !young)
    for (const s of sides)
      f.sweep(
        [
          [s * 0.085, -0.086, -0.291, 0.023, 0xffdb9c],
          [s * 0.084, -0.142, -0.295, 0.014, ivory],
          [s * 0.08, -0.177, -0.288, 0.002, ivory],
        ],
        7,
      )
  f.profile(
    [
      [0, -0.108, nose + 0.002, 0.065, 0.016, ink],
      [0, -0.11, nose + 0.069, 0.126, 0.024, ink],
      [0, -0.115, -0.153, 0.143, 0.01, ink],
    ],
    8,
  )
  f.profile(
    [
      [0, -0.022, nose, 0.051, 0.041, mask],
      [0, 0.001, nose + 0.043, 0.069, 0.061, mask],
      [0, 0.029, -0.213, 0.081, 0.083, mask],
      [0, 0.071, -0.147, 0.115, 0.124, gold],
      [0, 0.1, -0.068, 0.14, 0.123, gold],
    ],
    10,
  )
  for (const s of sides) {
    const x = (a: number) => s * a
    ear(
      f,
      s,
      [0.142, 0.137, 0.064],
      [0.084 + s * 0.016, dog ? 0.224 : 0.185 + s * 0.011, 0.016],
      young ? 0.134 : dog ? 0.118 : 0.103,
      cat ? ink : shade(gold, 0.64),
      dog ? 0x9b5146 : 0xdb8061,
      true,
      cat ? chin : undefined,
    )
    // Broad pale cheeks with two swept locks, viewed obliquely as well as head-on.
    f.fan(
      [x(0.191), -0.053, -0.165],
      [
        [x(0.072), 0.031, -0.216],
        [x(0.19), 0.019, -0.145],
        [x(0.243), 0.03, -0.061],
        [x(0.263), -0.016, 0.028],
        [x(0.234), -0.069, -0.039],
        [x(0.242), -0.116, 0.007],
        [x(0.097), -0.154, -0.148],
      ],
      pale,
      dog ? 0xbd835a : cat ? highlight : 0xffd69a,
    )
    f.fan(
      [x(0.23), 0.038, -0.079],
      [
        [x(0.145), 0.066, -0.151],
        [x(0.171), 0.113, -0.123],
        [x(0.252), 0.095, 0.032],
        [x(0.228), 0.06, 0.08],
        [x(0.275), 0.008, 0.076],
        [x(0.217), 0.003, -0.101],
      ],
      shade(gold, 1.14),
      gold,
    )
    f.profile(
      [
        [x(0.046), -0.075, nose - 0.004, 0.041, 0.031, dog ? mask : pale],
        [x(0.051), -0.072, nose + 0.03, 0.053, 0.051, dog ? mask : pale],
        [x(0.057), -0.062, -0.205, 0.071, 0.074, dog ? mask : pale],
        [x(0.079), -0.063, -0.143, 0.091, 0.065, pale],
      ],
      8,
    )
    // The brow tapers into the temple, leaving an uninterrupted dark eye line.
    f.fan(
      [x(0.127), 0.112, -0.202],
      [
        [x(0.045), 0.092, -0.198],
        [x(0.093), 0.142, -0.175],
        [x(0.184), 0.136, -0.116],
        [x(0.218), 0.097, -0.119],
        [x(0.17), 0.085, -0.176],
        [x(0.097), 0.086, -0.213],
      ],
      cat ? highlight : shade(gold, 1.3),
      gold,
    )
    if (cat) {
      // Tapered marks follow the planes between the frontal and crown rings.
      const spot = (u: number, t: number): Vec => [
        x((0.217 + 0.029 * t) * 0.5 * u),
        0.031 + 0.008 * t + (0.182 + 0.034 * t) * (1 - 0.134 * u),
        -0.116 + 0.134 * t,
      ]
      f.fan(
        spot(0.658, 0.226),
        [spot(0.513, 0.18), spot(0.612, 0.015), spot(0.824, 0.124), spot(0.789, 0.312), spot(0.579, 0.447)],
        ink,
      )
      f.fan(
        spot(0.252, 0.517),
        [spot(0.14, 0.491), spot(0.227, 0.288), spot(0.366, 0.496), spot(0.289, 0.653)],
        ink,
      )
      f.fan(
        [x(0.151), 0.168, -0.091],
        [
          [x(0.131), 0.18, -0.099],
          [x(0.146), 0.159, -0.104],
          [x(0.169), 0.153, -0.08],
          [x(0.151), 0.19, -0.053],
        ],
        ink,
      )
      f.sweep(
        [
          [x(0.078), 0.031, -0.223, 0.022, ink],
          [x(0.077), 0.002, -0.238, 0.019, ink],
          [x(0.098), -0.029, -0.242, 0.021, ink],
          [x(0.117), -0.057, -0.245, 0.019, ink],
          [x(0.119), -0.087, -0.244, 0.013, ink],
          [x(0.101), -0.115, -0.249, 0.006, ink],
        ],
        6,
      )
      f.tri([x(0.145), 0.055, -0.206], [x(0.21), 0.074, -0.134], [x(0.16), 0.022, -0.195], ink)
    }
    const first = f.count
    eye(
      f,
      s,
      [0.123, 0.047, -0.193],
      cat || young ? 0.066 : 0.049,
      0.533,
      cat ? 0x26d4ad : 0xff9529,
      cat ? 0.15 : 0.21,
    )
    eyes.push([first, f.count])
  }
  // Faceted nose leather with a warm top plane.
  f.profile(
    [
      [0, -0.034, nose - 0.032, 0.039, 0.017, ink],
      [0, -0.026, nose - 0.022, dog ? 0.083 : 0.064, 0.036, 0x39212a],
      [0, -0.017, nose + 0.018, 0.062, 0.032, 0x5c3332],
    ],
    7,
  )
  f.tri([-0.046, -0.036, nose - 0.031], [0.046, -0.036, nose - 0.031], [0, -0.096, nose - 0.014], ink)
  return { start, end, lining, eyes }
}
