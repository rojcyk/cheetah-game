import { shade, type Vec } from './forms.ts'
import { Sculpt, ear, eye, ivory, ink, sides } from './sculpt.ts'

type Grazer = 'gazelle' | 'giraffe' | 'zebra'
export const crest: Record<Grazer, Vec> = {
  gazelle: [0, 0.584, -0.382],
  giraffe: [0, 2.4, -0.79],
  zebra: [0, 0.752, -0.493],
}

export function grazerNeck(f: Sculpt, kind: Grazer, hide: number) {
  const tall = kind === 'giraffe',
    striped = kind === 'zebra'
  const [, y, z] = crest[kind],
    w = tall ? 0.216 : striped ? 0.198 : 0.134
  f.pattern = tall ? -1 : striped ? -4 : 0
  f.profile(
    [
      [0, -0.34 * y, 0, w * 1.03, w * 1.02, hide],
      [0, -0.076 * y, 0, w * 1.33, w * 1.71, hide],
      [0, 0.148 * y, z * 0.135, w * 1.24, w * 1.74, hide],
      [0, 0.38 * y, z * 0.39, w * 0.934, w * 1.28, hide],
      [0, 0.71 * y, z * 0.689, w * 0.715, w * 0.938, hide],
      [0, 0.94 * y, z * 0.93, w * 0.75, w * 0.871, hide],
      [0, y, z, w * 0.66, w * 0.739, hide],
    ],
    12,
    true,
    (_, __, v) => (v > 0.78 ? ivory : undefined),
  )
  f.pattern = 0
  if (tall || striped) {
    // The mane follows the nape, wider and distinctly upright on the zebra.
    const tip = tall ? 0x723720 : ink
    f.profile(
      [
        [0, 0.12 * y, w * 1.11, w * 0.36, w * 0.67, tip],
        [0, 0.28 * y, z * 0.27 + w * 1.381, w * 0.39, w * (striped ? 1.09 : 0.61), tip],
        [0, 0.714 * y, z * 0.7 + w * 1.18, w * 0.27, w * (striped ? 0.83 : 0.44), tip],
        [0, y, z + w * 0.87, w * 0.23, w * 0.51, tip],
        [0, y + w * 0.88, z + w * 0.5, w * 0.08, w * 0.26, tip],
      ],
      6,
      true,
    )
  }
}

export function grazerHead(f: Sculpt, kind: Grazer, hide: number, male: boolean, young: boolean) {
  const tall = kind === 'giraffe',
    striped = kind === 'zebra'
  const mascara = striped ? ink : 0x4c2624,
    muzzle = striped ? ink : tall ? 0x7d4230 : 0x3e2124
  const stop = (striped ? -3.16 : tall ? -2.94 : -2.36) + (young ? 0.27 : 0)
  f.pattern = striped ? -2 : 0
  f.profile(
    [
      [0, -0.91, stop + 0.4, 0.563, 0.519, hide],
      [0, -0.601, -1.47, 0.578, 0.742, hide],
      [0, -0.186, -0.93, 0.74, 0.925, hide],
      [0, 0.031, -0.28, 1, 1.144, hide],
      [0, 0.04, 0.293, 0.943, 0.915, hide],
      [0, -0.075, 0.744, 0.612, 0.67, hide],
    ],
    12,
    false,
    (_, __, v) => (v < -0.65 ? ivory : undefined),
  )
  f.pattern = 0
  const start = f.count
  // A light throat and chin curve under the dark, flattened nose.
  f.profile(
    [
      [0, -1.3, stop + 0.083, 0.42, 0.217, striped ? 0x553836 : ivory],
      [0, -1.28, stop + 0.42, 0.568, 0.297, striped ? 0x654340 : ivory],
      [0, -0.988, -1.14, 0.483, 0.314, ivory],
      [0, -0.576, -0.479, 0.724, 0.421, ivory],
    ],
    8,
  )
  const end = f.count
  f.profile(
    [
      [0, -0.964, stop - 0.166, 0.412, 0.268, muzzle],
      [0, -0.969, stop + 0.103, 0.669, 0.43, muzzle],
      [0, -0.901, stop + 0.473, 0.603, 0.464, striped ? 0x473238 : hide],
      [0, -0.746, stop + 0.779, 0.592, 0.482, hide],
    ],
    10,
  )
  for (const s of sides) {
    ear(
      f,
      s,
      [0.625, 0.478, 0.13],
      [
        striped ? 0.386 : tall ? 1.04 : 1.079,
        striped ? 1.681 : tall ? 0.716 : 1.367 + s * 0.13,
        0.179 + s * 0.122,
      ],
      striped ? 0.398 : 0.501,
      striped ? ink : 0xae5428,
      0xff9673,
      false,
      hide,
    )
    f.fan(
      [s * 0.418, -0.882, stop - 0.178],
      [
        [s * 0.212, -0.817, stop - 0.179],
        [s * 0.531, -0.724, stop - 0.079],
        [s * 0.527, -0.963, stop - 0.079],
        [s * 0.344, -1.013, stop - 0.173],
      ],
      0x110e1c,
      ink,
    )
    if (!striped) {
      f.strip(
        [
          [
            [s * 0.42, 0.643, -0.884],
            [s * 0.793, 0.714, -0.511],
          ],
          [
            [s * 0.409, 0.324, -1.207],
            [s * 0.929, 0.368, -0.602],
          ],
          [
            [s * 0.331, -0.143, -1.472],
            [s * 0.702, -0.174, -1.041],
          ],
          [
            [s * 0.302, -0.664, stop + 0.522],
            [s * 0.591, -0.753, stop + 0.562],
          ],
        ],
        ivory,
        0xffd392,
      )
      f.strip(
        [
          [
            [s * 0.711, 0.143, -1.099],
            [s * 0.848, 0.171, -0.897],
          ],
          [
            [s * 0.621, -0.248, -1.302],
            [s * 0.73, -0.264, -1.087],
          ],
          [
            [s * 0.538, -0.54, -1.633],
            [s * 0.588, -0.557, -1.536],
          ],
          [
            [s * 0.518, -0.703, stop + 0.433],
            [s * 0.535, -0.722, stop + 0.417],
          ],
        ],
        mascara,
      )
      f.fan(
        [s * 0.786, 0.531, -0.86],
        [
          [s * 0.369, 0.456, -1.012],
          [s * 0.536, 0.829, -0.622],
          [s * 0.968, 0.494, -0.423],
          [s * 0.924, 0.296, -0.739],
        ],
        hide,
        0xffbd64,
      )
      const reach = male ? 1 : 0.5
      if (tall && young) {
        f.sweep(
          [
            [s * 0.43, 0.77, 0.14, 0.2, hide],
            [s * 0.46, 1.15, 0.16, 0.16, 0x633125],
            [s * 0.46, 1.23, 0.16, 0.075, ink],
          ],
          7,
        )
      } else if (tall) {
        f.sweep(
          [
            [s * 0.432, 0.726, 0.141, 0.227, hide],
            [s * 0.479, 1.373, 0.18, 0.159, hide],
            [s * 0.496, 1.616, 0.16, 0.241, 0x522d25],
            [s * 0.491, 1.771, 0.141, 0.121, ink],
          ],
          7,
        )
      } else if (!young) {
        f.sweep(
          [
            [s * 0.401, 0.866, -0.134, 0.221, 0x53332d],
            [s * 0.52, 1.134, 0.02, 0.203, mascara],
            [s * 0.739, 1.03 + reach * 1.051, 0.473 * reach, 0.164, 0x37202a],
            [s * 0.821, 1.03 + reach * 1.79, 0.593 * reach, 0.126, ink],
            [s * 0.744, 1.03 + reach * 2.51, 0.492 * reach, 0.091, 0x51404a],
            [s * 0.578, 1.03 + reach * 3.052, 0.049, 0.048, 0x997256],
            [s * 0.49, 1.03 + reach * 3.363, -0.234, 0.008, ivory],
          ],
          7,
        )
      }
    }
    eye(
      f,
      s,
      [0.771, 0.149, -0.897],
      (tall ? 0.276 : striped ? 0.265 : 0.339) * (young ? 1.14 : 1),
      0.896,
      0xc86a24,
      0.156,
    )
  }
  return { start, end }
}

export function heavyHead(f: Sculpt, rhino: boolean, hide: number, young: boolean) {
  const jaw = rhino ? hide : 0x433038
  f.profile(
    [
      [0, -0.199, -1.294, 0.211, 0.157, jaw],
      [0, -0.187, -1.157, 0.316, 0.231, jaw],
      [0, -0.113, -0.951, 0.331, 0.274, hide],
      [0, 0.039, -0.723, 0.377, 0.36, hide],
      [0, 0.085, -0.481, 0.41, 0.42, hide],
      [0, 0.059, -0.214, 0.427, 0.401, hide],
      [0, 0.055, 0.237, 0.454, 0.408, hide],
    ],
    12,
    false,
    (_, __, v) => (v < -0.735 ? shade(hide, 0.65) : undefined),
  )
  const start = f.count
  f.profile(
    [
      [0, -0.359, -1.263, 0.232, 0.066, jaw],
      [0, -0.345, -1.049, 0.32, 0.117, hide],
      [0, -0.212, -0.591, 0.331, 0.164, hide],
    ],
    8,
  )
  const end = f.count
  if (rhino && young) {
    f.sweep(
      [
        [0, -0.015, -1.093, 0.13, 0x58433c],
        [0, 0.13, -1.1, 0.085, 0xb09475],
        [0, 0.185, -1.12, 0.03, ivory],
      ],
      8,
    )
  } else if (rhino) {
    f.sweep(
      [
        [0, -0.015, -1.093, 0.165, 0x58433c],
        [0, 0.105, -1.091, 0.139, 0xb09475],
        [0, 0.319, -1.144, 0.093, 0xe6c59c],
        [0, 0.534, -1.224, 0.044, ivory],
        [0, 0.684, -1.322, 0.008, ivory],
      ],
      9,
    )
    f.sweep(
      [
        [0, 0.19, -0.848, 0.141, 0x664a3c],
        [0, 0.346, -0.843, 0.089, 0xcaaa85],
        [0, 0.511, -0.896, 0.02, ivory],
      ],
      8,
    )
    f.profile(
      [
        [0, -0.017, -0.372, 0.462, 0.43, shade(hide, 0.7)],
        [0, 0.03, -0.249, 0.493, 0.452, hide],
        [0, 0.09, 0.148, 0.511, 0.439, hide],
      ],
      11,
    )
  }
  for (const s of sides) {
    ear(
      f,
      s,
      [0.287, 0.297, -0.422],
      rhino ? [0.161, 0.337, 0.064] : [0.364, 0.002, 0.117],
      0.123,
      jaw,
      0xcb7657,
    )
    f.fan(
      [s * 0.229, -0.179, -1.286],
      [
        [s * 0.112, -0.123, -1.291],
        [s * 0.237, -0.081, -1.23],
        [s * 0.271, -0.204, -1.221],
        [s * 0.172, -0.216, -1.3],
      ],
      0x130e18,
      ink,
    )
    f.fan(
      [s * 0.355, 0.177, -0.846],
      [
        [s * 0.182, 0.109, -0.987],
        [s * 0.267, 0.311, -0.741],
        [s * 0.411, 0.239, -0.586],
        [s * 0.399, 0.114, -0.71],
      ],
      shade(hide, 1.43),
      hide,
    )
    eye(f, s, [0.339, 0.071, -0.83], young ? 0.085 : 0.063, 1.132, 0xff9f40, 0.227)
    if (!rhino && !young) {
      f.sweep(
        [
          [s * 0.029, 0.328, -0.691, 0.158, 0x87664e],
          [s * 0.165, 0.365, -0.646, 0.193, 0xb69877],
          [s * 0.346, 0.309, -0.66, 0.139, 0x7b5849],
          [s * 0.566, 0.173, -0.663, 0.099, 0x977257],
          [s * 0.713, 0.237, -0.702, 0.076, 0xc4986c],
          [s * 0.792, 0.393, -0.758, 0.05, ivory],
          [s * 0.748, 0.633, -0.746, 0.007, ivory],
        ],
        9,
      )
      f.fan(
        [s * 0.38, 0.015, -0.644],
        [
          [s * 0.233, 0.069, -0.93],
          [s * 0.398, 0.164, -0.565],
          [s * 0.452, -0.113, -0.298],
          [s * 0.384, -0.106, -0.437],
          [s * 0.338, -0.299, -0.436],
        ],
        shade(hide, 1.21),
        hide,
      )
    }
  }
  return { start, end }
}

export function elephantEar(f: Sculpt, s: number, hide: number, inner = 0xa17678) {
  // Scalloped fans with heavy outer rims and a warmer interior.
  const rim: Vec[] = [
    [s * 0.353, 0.871, -0.634],
    [s * 0.814, 1.143, -0.382],
    [s * 1.327, 1.073, -0.238],
    [s * 1.652, 0.719, -0.201],
    [s * 1.573, 0.311, -0.179],
    [s * 1.412, 0.124, -0.183],
    [s * 1.46, 0.092, -0.198],
    [s * 1.16, -0.464, -0.251],
    [s * 0.827, -0.714, -0.433],
    [s * 0.634, -0.568, -0.653],
    [s * 0.51, 0.034, -0.639],
  ]
  const fold: Vec[] = rim.map(([x, y, z]) => [0.83 * x + s * 0.14, 0.83 * y + 0.038, z - 0.091])
  const front: Vec[] = rim.map(([x, y, z]) => [x, y, z - 0.037])
  for (let i = 0; i < rim.length; i++) {
    const j = (i + 1) % rim.length
    f.strip(
      [
        [front[i]!, fold[i]!],
        [front[j]!, fold[j]!],
      ],
      0x6f6171,
      0x9b7a7c,
    )
    f.strip(
      [
        [front[i]!, rim[i]!],
        [front[j]!, rim[j]!],
      ],
      0x5c5364,
    )
  }
  f.fan([s * 0.724, 0.191, -0.72], fold, 0x635365, inner)
  f.fan([s * 0.843, 0.443, -0.131], rim, hide, 0x6e6271)
}

export function elephantHead(f: Sculpt, hide: number, male: boolean, young: boolean) {
  f.profile(
    [
      [0, 0.261, -1.291, 0.292, 0.383, hide],
      [0, 0.346, -1.12, 0.51, 0.611, hide],
      [0, 0.437, -0.917, 0.659, 0.733, hide],
      [0, 0.418, -0.534, 0.751, 0.836, hide],
      [0, 0.281, -0.179, 0.704, 0.686, hide],
      [0, 0.119, 0.241, 0.624, 0.482, hide],
    ],
    14,
  )
  for (const s of sides) {
    elephantEar(f, s, hide)
    f.fan(
      [s * 0.551, 0.347, -1.149],
      [
        [s * 0.289, 0.263, -1.334],
        [s * 0.426, 0.558, -1.143],
        [s * 0.627, 0.537, -0.93],
        [s * 0.668, 0.268, -0.91],
      ],
      shade(hide, 1.29),
      hide,
    )
    eye(f, s, [0.504, 0.208, -1.113], young ? 0.113 : 0.087, 0.958, 0xe8983c, 0.046)
    if (young) continue
    const length = male ? 1 : 0.68
    f.sweep(
      [
        [s * 0.341, 0.065, -1.025, 0.161, 0x675a64],
        [s * 0.38, -0.176, -1.206, 0.125, 0xc8a885],
        [s * 0.46, -0.394, -1.483, 0.098, 0xf2d5a5],
        [s * 0.574, -0.451, -1.404 - 0.396 * length, 0.071, ivory],
        [s * 0.653, -0.402, -1.427 - 0.638 * length, 0.046, ivory],
        [s * 0.692, -0.229, -1.424 - 0.845 * length, 0.009, 0xfffae7],
      ],
      9,
    )
  }
}

export function trunk(f: Sculpt, hide: number) {
  f.sweep(
    [
      [0, 0.339, 0.067, 0.223, hide],
      [0, 0.035, 0, 0.306, hide],
      [0, -0.323, -0.092, 0.237, hide],
      [0, -0.718, -0.217, 0.206, hide],
      [0, -1.164, -0.33, 0.163, hide],
      [0, -1.594, -0.284, 0.141, hide],
      [0, -1.776, -0.322, 0.126, hide],
      [0, -1.904, -0.461, 0.114, 0x9d8582],
      [0, -1.933, -0.597, 0.102, 0xb98c84],
    ],
    10,
  )
}
