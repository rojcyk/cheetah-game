import type { Species } from '../game/wildlife.ts'
import { shade, type Vec } from './forms.ts'
import { Sculpt, eye, ivory, ink, sides } from './sculpt.ts'

export const shapes = {
  rhino: { hip: 1.15, length: 1.6, width: 0.743, depth: 0.781, radius: 0.191, hide: 0x95868b, pattern: 0 },
  buffalo: { hip: 1.14, length: 1.25, width: 0.55, depth: 0.595, radius: 0.125, hide: 0x553833, pattern: 0 },
  ostrich: { hip: 1.19, length: 0.64, width: 0.38, depth: 0.423, radius: 0.048, hide: 0xad8371, pattern: 0 },
  elephant: { hip: 1.75, length: 1.63, width: 0.91, depth: 1.12, radius: 0.267, hide: 0x918796, pattern: 0 },
  giraffe: { hip: 2.55, length: 1.07, width: 0.48, depth: 0.63, radius: 0.111, hide: 0xffdf8c, pattern: -1 },
  zebra: { hip: 1.13, length: 0.965, width: 0.38, depth: 0.447, radius: 0.087, hide: 0xffefd7, pattern: -2 },
  gazelle: {
    hip: 0.847,
    length: 0.61,
    width: 0.221,
    depth: 0.246,
    radius: 0.043,
    hide: 0xde792c,
    pattern: 0,
  },
  lion: { hip: 0.84, length: 0.903, width: 0.293, depth: 0.332, radius: 0.094, hide: 0xde9440, pattern: 0 },
  hyena: {
    hip: 0.69,
    length: 0.726,
    width: 0.258,
    depth: 0.284,
    radius: 0.076,
    hide: 0xbb8650,
    pattern: 7.7,
  },
}

export function torso(f: Sculpt, species: Species, male: boolean, young: boolean) {
  const { length: l, width: w, depth: h, hide, pattern } = shapes[species]
  const heavy = species === 'buffalo' || species === 'elephant' || species === 'rhino'
  const gazelle = species === 'gazelle',
    hyena = species === 'hyena',
    lion = species === 'lion'
  const slope = species === 'giraffe' ? 0.27 : hyena ? 0.3 : species === 'buffalo' ? 0.115 : 0
  const tuck = heavy ? 0.812 : lion || gazelle ? 0.64 : 0.715
  f.pattern = young && lion ? 6.1 : pattern
  f.profile(
    [
      [0, h * (0.12 + slope), -l, 0.38 * w, 0.48 * h, hide],
      [0, h * (0.03 + slope), -l * 0.835, 0.775 * w, 0.851 * h, hide],
      [0, h * (0.04 + slope * 0.86), -l * 0.593, 0.963 * w, (heavy || hyena ? 1.09 : 1) * h, hide],
      [0, h * slope * 0.59, -l * 0.321, w, h, hide],
      [0, 0.027 * h, 0, w * 0.918, h * 0.893, hide],
      [0, (0.156 - slope * 0.5) * h, l * 0.336, w * (tuck + 0.1), h * tuck, hide],
      [0, (0.069 - slope) * h, l * 0.62, w * 0.956, h * 0.869, hide],
      [0, (0.03 - slope) * h, l * 0.843, w * 0.821, h * 0.782, hide],
      [0, (0.01 - slope) * h, l * 0.99, w * 0.416, h * 0.441, hide],
      [0, (0.039 - slope) * h, l * 1.024, w * 0.19, h * 0.196, hide],
    ],
    gazelle ? 16 : 12,
    false,
    (i, _, v) => {
      if (gazelle) {
        if (i >= 8 && v < 0.35) return ivory
        if (v < -0.37) return ivory
        if (v < 0 && i >= 3 && i <= 6) return 0x512327
        if (v > 0.925) return 0xbe5120
      } else if (v < -0.67) return heavy || hyena ? shade(hide, 0.77) : ivory
      return
    },
  )
  f.pattern = 0
  if (gazelle) {
    for (const s of sides) {
      for (const [x, y, z, sz] of [
        [0.205, 0.061, -0.133, 0.033],
        [0.202, 0.034, -0.042, 0.024],
        [0.189, 0.071, 0.033, 0.02],
      ] as const) {
        f.fan(
          [s * (x + 0.006), y, z],
          [
            [s * x, y + sz, z],
            [s * (x - 0.006), y, z + sz * 1.72],
            [s * (x + 0.004), y - sz * 0.71, z],
            [s * (x + 0.006), y, z - sz * 0.9],
          ],
          ivory,
        )
      }
    }
  }
  if (hyena) {
    for (let i = 0; i < 5; i++) {
      const z = l * (-0.804 + 0.223 * i),
        y = h * (1.034 + slope - 0.084 * i)
      f.profile(
        [
          [0, y - h * 0.33, z, 0.127, 0.103, hide],
          [0, y, z + 0.035, 0.079, 0.102, 0x56332a],
          [0, y + h * (0.182 + 0.071 * Math.sin(i)), z + 0.209, 0.016, 0.018, ink],
        ],
        5,
        true,
      )
    }
  }
  if (lion && male) {
    f.profile(
      [
        [0, 0.087, -0.79, 0.356, 0.401, 0x7d3222],
        [0, 0.126, -0.613, 0.373, 0.394, 0x7d3222],
        [0, 0.204, -0.198, 0.148, 0.135, 0xa05025],
      ],
      8,
    )
  }
}

export function predatorNeck(f: Sculpt, lion: boolean, male: boolean) {
  const mane = lion && male,
    hide = mane ? 0x773023 : lion ? shapes.lion.hide : shapes.hyena.hide
  f.pattern = lion ? 0 : 6.4
  f.profile(
    [
      [0, 0.151, -0.493, 0.158, 0.172, hide],
      [0, 0.092, -0.234, 0.223, 0.248, hide],
      [0, 0.018, 0.02, 0.252, 0.283, hide],
      [0, 0.014, 0.219, 0.155, 0.209, hide],
    ],
    10,
    false,
    (_, __, v) => (v < -0.6 && lion && !mane ? ivory : undefined),
  )
  f.pattern = 0
  if (!mane) return
  f.profile(
    [
      [0, 0.113, -0.516, 0.264, 0.321, 0x9a4222],
      [0, 0.126, -0.348, 0.427, 0.471, hide],
      [0, 0.098, -0.128, 0.411, 0.51, 0x692523],
      [0, 0.169, 0.186, 0.266, 0.351, hide],
    ],
    11,
  )
  // Two overlapping sweeps from the forehead into the ruff and bib.
  for (const s of sides) {
    for (let i = -3; i <= 3; i++) {
      const a = i * 0.485,
        x = Math.cos(a),
        y = Math.sin(a)
      const reach = 0.482 + 0.032 * Math.sin(i * 1.9 + s)
      const point = (r: number, k: number, z: number): Vec => [s * (r * x - y * k), 0.105 + r * y + x * k, z]
      const tint = i < 0 ? 0x84311d : 0xc35620
      f.fan(
        point(0.411, 0, -0.415),
        [
          point(0.205, -0.085, -0.5),
          point(0.246, 0.102, -0.54),
          point(0.398, 0.116, -0.301),
          point(reach, 0.025, -0.139),
          point(0.415, -0.125, -0.258),
        ],
        tint,
        0x733125,
      )
      f.fan(
        point(0.463, -0.063, -0.171),
        [
          point(0.386, -0.176, -0.266),
          point(0.429, 0.062, -0.236),
          point(reach + 0.017, -0.163, 0.126 - 0.039 * Math.sin(i + 1)),
          point(0.344, -0.204, 0.055),
        ],
        0xa04621,
        0x612323,
      )
    }
  }
}

export function ostrichBody(f: Sculpt, male: boolean, young: boolean) {
  const feather = young ? 0xe9b061 : male ? 0x362738 : 0x926855,
    mantle = young ? 0xffda90 : male ? 0x47374d : 0xb28463
  if (young) f.pattern = 7.2
  f.profile(
    [
      [0, 0.067, -0.634, 0.184, 0.198, feather],
      [0, 0.01, -0.437, 0.321, 0.346, feather],
      [0, -0.019, -0.132, 0.397, 0.418, feather],
      [0, 0.025, 0.253, 0.367, 0.35, feather],
      [0, 0.16, 0.583, 0.248, 0.197, mantle],
      [0, 0.284, 0.761, 0.127, 0.083, ivory],
    ],
    11,
  )
  f.pattern = 0
  for (const s of sides) {
    for (let i = 0; i < 3; i++) {
      const x = s * (0.332 + i * 0.021),
        y = -0.12 + i * 0.115,
        z = 0.091 - i * 0.089
      f.profile(
        [
          [x * 0.781, y, z - 0.317, 0.093, 0.132, mantle],
          [x, y, z, 0.105, 0.139, feather],
          [x * 0.914, y + 0.044, z + 0.344, 0.097, 0.113, i === 0 ? ivory : mantle],
          [x * 0.746, y + 0.091, z + 0.567, 0.015, 0.013, i === 0 ? ivory : feather],
        ],
        6,
      )
    }
    f.profile(
      [
        [s * 0.121, 0.186, 0.457, 0.159, 0.119, feather],
        [s * 0.158, 0.285, 0.667, 0.128, 0.139, ivory],
        [s * 0.249, 0.473, 0.781, 0.019, 0.016, ivory],
      ],
      6,
    )
  }
}

export function ostrichNeck(f: Sculpt) {
  f.profile(
    [
      [0, -0.13, 0, 0.129, 0.143, 0x4c3237],
      [0, 0.094, -0.054, 0.151, 0.166, ivory],
      [0, 0.293, -0.191, 0.094, 0.1, 0xe5a185],
      [0, 0.616, -0.325, 0.071, 0.075, 0xd18c73],
      [0, 0.961, -0.312, 0.064, 0.073, 0xe3aa8e],
      [0, 1.169, -0.271, 0.073, 0.078, 0xffcbac],
    ],
    8,
    true,
  )
}

export function ostrichHead(f: Sculpt) {
  f.profile(
    [
      [0, -0.026, -0.146, 0.089, 0.092, 0xc17e5b],
      [0, 0.021, -0.054, 0.142, 0.137, 0xeabe9a],
      [0, 0.046, 0.048, 0.125, 0.129, 0xe4b38d],
      [0, 0.055, 0.139, 0.054, 0.055, 0xad6e56],
    ],
    9,
  )
  f.profile(
    [
      [0, -0.081, -0.301, 0.043, 0.018, 0xbf5240],
      [0, -0.043, -0.208, 0.09, 0.031, 0xe68541],
      [0, -0.027, -0.081, 0.098, 0.061, 0xdf7b4c],
    ],
    7,
    false,
    (_, __, v) => (v < -0.43 ? 0x833e37 : undefined),
  )
  for (const s of sides) eye(f, s, [0.102, 0.044, -0.111], 0.053, 0.906, 0x9f532c)
}

export function tail(f: Sculpt, species: Species) {
  const { hip, hide, radius: r } = shapes[species]
  if (species === 'gazelle') {
    f.profile(
      [
        [0, -0.211, 0.117, 0.018, 0.042, ink],
        [0, -0.101, 0.086, 0.049, 0.048, ink],
        [0, 0.016, 0.027, 0.039, 0.037, hide],
        [0, 0.074, -0.021, 0.031, 0.029, hide],
      ],
      6,
      true,
    )
    return
  }
  const lion = species === 'lion',
    hyena = species === 'hyena',
    bush = species === 'zebra' || hyena
  const len = hip * (species === 'giraffe' ? 0.53 : hyena ? 0.534 : 0.727)
  const base = (lion ? 0.551 : 0.443) * r
  f.sweep(
    [
      [0, 0.047, -0.053, base * 1.322, hide],
      [0, 0.013, 0.082, base, hide],
      [0, -0.173 * len, 0.148, base * 0.827, hide],
      [0, -0.526 * len, 0.196, base * 0.657, bush ? ink : hide],
      [0, -0.835 * len, 0.279, base * 0.613, bush ? ink : hide],
      [0, -len, lion ? 0.503 : 0.327, base * 0.44, ink],
    ],
    6,
  )
  f.sweep(
    [
      [0, -len * (bush ? 0.349 : 0.746), bush ? 0.16 : 0.243, base * 0.691, bush ? ink : hide],
      [0, -len, lion ? 0.495 : 0.326, bush ? 0.093 : 0.064, ink],
      [0, -len * 1.227, lion ? 0.613 : 0.376, 0.006, ink],
    ],
    6,
  )
}

export function limb(f: Sculpt, species: Species, s: number, front: boolean) {
  const { hip: h, radius: r, hide, pattern, depth } = shapes[species]
  const bird = species === 'ostrich',
    elephant = species === 'elephant',
    stocky = elephant || species === 'rhino'
  const cat = species === 'lion' || species === 'hyena',
    gazelle = species === 'gazelle',
    giraffe = species === 'giraffe'
  const pale = gazelle || giraffe || species === 'lion'
  if (stocky) {
    // Broad, nearly vertical supporting columns with a continuous flared sole.
    const knee = front ? -0.103 : 0.184
    f.profile(
      [
        [0, -h, -r * 0.136, r * 1.061, r * 1.151, 0x645360],
        [0, -h + r * 0.323, -r * 0.128, r * 1.105, r * 1.266, hide],
        [0, -h + r * 0.816, -r * 0.024, r * 0.964, r * 1.103, hide],
        [0, -h * 0.665, r * knee, r * 0.922, r * 1.021, hide],
        [0, -h * 0.537, r * knee, r * 0.991, r * 1.11, hide],
        [0, -h * 0.326, front ? 0.027 : -0.059, r * 1.099, r * 1.277, hide],
        [-s * r * 0.147, -h * 0.091, 0, r * 1.342, r * 1.561, hide],
        [-s * r * 0.291, depth * 0.238, 0, r * 1.154, r * 1.407, hide],
        [-s * r * 0.706, depth * 0.553, 0, r * 0.777, r * 0.937, hide],
      ],
      10,
      true,
    )
    for (const i of [-1, 0, 1]) {
      const x = r * i * 0.61,
        z = -r * (1.171 - 0.22 * Math.abs(i))
      f.profile(
        [
          [x, -h + r * 0.031, z, r * 0.326, r * 0.282, 0x736168],
          [x, -h + r * 0.336, z, r * 0.275, r * 0.225, 0xb29481],
          [x, -h + r * 0.517, z + r * 0.082, r * 0.146, r * 0.137, 0xb59683],
        ],
        6,
        true,
      )
    }
    return knee * r
  }
  const bend = bird ? 3 : front ? (cat ? 0.41 : -0.492) : 1.034
  const toe = front ? -0.443 : 0.108
  const kneeBend = cat ? (front ? 0.41 : -0.92) : bend
  const ankle = bird ? 0x9c5d54 : giraffe ? ivory : species === 'hyena' ? 0x50302c : hide
  const bulk = bird ? 1.517 : gazelle ? 2.113 : giraffe ? 1.69 : 1.59
  const lowHip = !front && (giraffe || species === 'hyena')
  const joint = cat ? 0.849 : 0.693
  const slim = cat ? 0.602 : 0.487
  f.pattern = species === 'zebra' ? -3 : pattern
  const paleInner = (i: number, x: number) => (pale && x * s < -0.59 && i < 8 ? ivory : undefined)
  f.profile(
    [
      [0, -h + r * 0.601, r * toe, r * slim, r * slim, ankle],
      [0, -h + r * 1.467, r * (toe + 0.171), r * joint, r * (joint + 0.173), ankle],
      [0, -h * 0.769, r * (toe + 0.162), r * slim, r * (slim + 0.044), ankle],
      [0, -h * 0.594, r * kneeBend, r * (joint - 0.072), r * joint, ankle],
      [0, -h * 0.537, r * kneeBend, r * (joint + 0.106), r * (joint + 0.132), ankle],
      [0, -h * 0.476, r * kneeBend * 0.845, r * joint, r * (joint + 0.062), hide],
      [0, -h * 0.367, front ? r * 0.21 : -r * 0.618, r * 0.913, r * 1.221, hide],
      [
        0,
        -h * 0.213,
        front ? r * 0.079 : -r * 0.342,
        r * bulk * 0.89,
        r * bulk * (front ? 1.021 : 1.392),
        hide,
      ],
      [-s * r * 0.049, -h * 0.031, 0, r * bulk, r * bulk * (front ? 1.108 : 1.393), hide],
      [
        -s * r * 0.284,
        depth * (lowHip ? 0.19 : 0.391),
        front ? r * 0.201 : r * 0.099,
        r * bulk * 0.854,
        r * bulk * 1.034,
        hide,
      ],
      [-s * r * 0.741, depth * (lowHip ? 0.327 : 0.604), 0, r * bulk * 0.467, r * bulk * 0.732, hide],
    ],
    8,
    true,
    (i, x) => (i <= 4 && giraffe ? ivory : paleInner(i, x)),
  )
  f.pattern = 0
  if (bird) {
    for (const i of [-1, 1])
      f.sweep(
        [
          [0, -h + 0.065, 0, 0.042, ankle],
          [s * i * 0.041, -h + 0.027, -0.116, 0.031, 0xa96b55],
          [s * i * 0.073, -h + 0.006, i < 0 ? -0.247 : -0.198, 0.011, ink],
        ],
        5,
      )
  } else if (cat) {
    const paw = species === 'lion' ? 0xf6b460 : 0x654032
    f.profile(
      [
        [0, -h, r * (toe - 0.513), r * 0.936, r * 1.21, 0x59302a],
        [0, -h + r * 0.443, r * (toe - 0.596), r * 1.092, r * 1.298, paw],
        [0, -h + r * 0.842, r * (toe - 0.178), r * 0.773, r * 0.87, paw],
        [0, -h + r * 1.313, r * (toe + 0.117), r * 0.702, r * 0.777, ankle],
      ],
      8,
      true,
    )
    for (const i of [-1, 0, 1]) {
      f.profile(
        [
          [r * i * 0.561, -h + r * 0.28, r * (toe - 1.957 + Math.abs(i) * 0.148), r * 0.3, r * 0.224, paw],
          [r * i * 0.558, -h + r * 0.396, r * (toe - 1.569), r * 0.44, r * 0.363, paw],
          [r * i * 0.471, -h + r * 0.486, r * (toe - 0.849), r * 0.492, r * 0.399, paw],
        ],
        6,
      )
    }
  } else {
    f.profile(
      [
        [0, -h + r * 0.775, r * toe, r * 0.596, r * 0.607, ankle],
        [0, -h + r * 1.453, r * (toe + 0.301), r * 0.663, r * 0.691, ankle],
      ],
      7,
      true,
    )
    f.profile(
      [
        [0, -h, r * (toe - 0.566), r * 0.802, r * 1.047, ink],
        [0, -h + r * 0.331, r * (toe - 0.571), r * 0.846, r * 1.051, 0x37232d],
        [0, -h + r * 0.985, r * (toe - 0.155), r * 0.642, r * 0.729, 0x684338],
      ],
      7,
      true,
    )
  }
  return kneeBend * r
}
