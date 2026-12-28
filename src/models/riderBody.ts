import { Bone, type Group, Matrix4, type Mesh, Skeleton, SkinnedMesh, Sphere, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Step, SHIN, SOLE, THIGH } from '../game/footsteps.ts'
import type { Look } from '../game/wardrobe.ts'
import { joint, matte, shade, type Vec } from './forms.ts'
import { Sculpt, sides, weights } from './sculpt.ts'

const dark = 0x3c1d23,
  gold = 0xffbf50

function dyes(
  shirt: number,
  highlight: number,
  leather: number,
  trim: number,
  denim: number,
  scarf: number,
  cuff: number,
  skin = 0xffc393,
) {
  return {
    shirt,
    highlight,
    leather,
    trim,
    denim,
    scarf,
    cuff,
    skin,
    faded: denim === 0x244665 ? 0x386486 : shade(denim, 1.58),
  }
}

const fabrics = {
  trail: dyes(0x119e9d, 0x36d6c3, 0x7d3521, 0xca6e30, 0x244665, 0xea281e, 0xffdda1),
  linen: dyes(0xffefd0, 0xfff9ec, 0x69402f, 0x9d5730, 0x32669c, 0x297ea0, 0x72bcc7),
  orchard: dyes(0xf17d2a, 0xffbe56, 0x803839, 0xd95623, 0x523845, 0x65943e, 0xffe7a3),
  scout: dyes(0xd39851, 0xffd68c, 0x435633, 0x96a654, 0x5d5135, 0xa83120, 0xffe1ad),
  rose: dyes(0xed4363, 0xff9f9e, 0xa02842, 0xffc071, 0x542a54, 0xffde9d, 0xffc7ba),
  lagoon: dyes(0x16749e, 0x41e0d1, 0x133466, 0x37bfae, 0x193b53, 0x0cc9ce, 0xe6ffdb),
  starlight: dyes(0x6a3c94, 0x9f78d8, 0x302450, 0xe8a948, 0x271d43, 0xc17ddf, 0xffda73),
  royal: dyes(0xffc337, 0xffeb89, 0x9f2732, 0xffba39, 0x461e33, 0xeb4c24, 0xffce42),
  clay: dyes(0xb13722, 0xfd8640, 0x53281f, 0xfcc261, 0x593337, 0x1e8f91, 0xfba549),
  canopy: dyes(0x38a565, 0x97d14c, 0x104437, 0xe5b641, 0x2a443a, 0xffda52, 0xc6ec6f),
  merchant: dyes(0x0a8c94, 0x45cfac, 0x493052, 0xf49c37, 0x402b50, 0xff8423, 0xffd578, 0x995435),
} satisfies Record<Look['outfit'] | 'merchant', ReturnType<typeof dyes>>
type Style = keyof typeof fabrics

export function jacket(style: Style, neck = false) {
  const { shirt, highlight, leather, trim, denim, faded, scarf, cuff, skin } = fabrics[style]
  const vest = style !== 'linen' && style !== 'orchard' && style !== 'rose'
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
      [0, 0.066, 0, 0.148, 0.098, shade(shirt, 0.5)],
      [0, 0.114, 0, 0.148, 0.102, shirt],
      [0, 0.136, 0, 0.143, 0.098, highlight],
      [0, 0.161, 0, 0.14, 0.101, shirt],
      [0, 0.308, 0, 0.161, 0.12, highlight],
      [0, 0.374, 0, 0.171, 0.098, shirt],
      [0, 0.41, 0, 0.1, 0.077, shade(shirt, 0.35)],
    ],
    16,
    true,
  )
  if (vest)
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
          i === 0 ? shade(trim, 1.7) : i === 1 ? shade(leather, 1.66) : leather,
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
        cuff,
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
  f.oval([0, 0.058, -0.143], [0.021, 0.02, 0.005], highlight, 0)
  for (const s of sides) f.oval([s * 0.09, 0.059, -0.103], [0.009, 0.009, 0.008], gold, 0)
  if (neck) f.rod([0, 0.371, 0], [0, 0.505, 0], 0.066, 0.062, skin, 12)
  // The travelling capes have a pointed hem and a double border.
  if (['lagoon', 'starlight', 'royal', 'clay', 'canopy', 'merchant'].includes(style)) {
    const cloak = style === 'clay' || style === 'canopy' ? shirt : leather
    for (let i = 0; i < 24; i++) {
      const row = (n: number): Vec[] => {
        const a = (n * Math.PI) / 12
        const x = Math.sin(a),
          z = -Math.cos(a)
        const point = (w: number, y: number, d: number): Vec => [x * w, y, d * z]
        const hem = 0.269 - 0.092 * z * z + (n % 2) * 0.018
        return [
          point(0.094, 0.416, 0.09),
          point(0.246, 0.364, 0.14),
          point(0.297, hem + 0.04, 0.154),
          point(0.302, hem + 0.025, 0.159),
          point(0.306, hem, 0.163),
        ]
      }
      const a = row(i),
        b = row(i + 1)
      for (let j = 0; j < 4; j++) {
        const color = j === 2 ? cuff : j === 3 ? trim : cloak
        f.strip(
          [
            [a[j]!, b[j]!],
            [a[j + 1]!, b[j + 1]!],
          ],
          color,
          shade(color, 0.76),
        )
      }
      if (i % 2 === 0 && (style === 'royal' || style === 'starlight' || style === 'merchant')) {
        const [x, y, z] = a[3]!
        f.oval([x, y - 0.027, z], [0.013, 0.028, 0.013], gold, 0)
      }
    }
  }
  if (!vest) {
    for (let i = 0; i < 4; i++)
      f.oval([0, 0.154 + i * 0.043, -0.104 - i * 0.007], [0.011, 0.011, 0.007], leather, 0)
  }
  // Folded kerchief with a pointed end and bound edging.
  // The ends tuck into the front of the vest, below the back neckline.
  f.profile(
    [
      [0, 0.368, -0.084, 0.078, 0.045, shade(scarf, 0.35)],
      [0, 0.389, -0.074, 0.12, 0.064, scarf],
      [0, 0.408, -0.07, 0.103, 0.059, shade(scarf, 1.56)],
      [0, 0.414, -0.073, 0.081, 0.043, shade(scarf, 0.62)],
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
      shade(scarf, 1.35),
      shade(scarf, 0.66),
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
      trim,
      cuff,
    )
  }
  return f
}

function clothingMesh(forms: Sculpt, joint: Group) {
  const mesh = forms.build(joint)
  mesh.scale.set(0.91, 1, 0.94)
  return mesh
}

function sleeve(shoulder: Group, elbow: Group, s: number, style: Style) {
  const { shirt, highlight, leather, trim, scarf, cuff, skin } = fabrics[style]
  const arm = new Sculpt()
  arm.profile(
    [
      [s * 0.024, -0.181, 0, 0.05, 0.05, shirt],
      [s * 0.022, -0.145, 0, 0.059, 0.067, shirt],
      [s * 0.019, -0.129, 0, 0.054, 0.06, shade(shirt, 0.58)],
      [s * 0.01, -0.065, 0, 0.06, 0.065, shirt],
      [0, -0.017, 0, 0.068, 0.074, highlight],
      [-s * 0.009, 0.019, 0, 0.059, 0.059, highlight],
      [-s * 0.019, 0.041, 0, 0.031, 0.04, shirt],
    ],
    10,
    true,
  )
  arm.profile(
    [
      [s * 0.025, -0.199, 0, 0.053, 0.054, shade(cuff, 0.48)],
      [s * 0.025, -0.19, 0, 0.061, 0.062, cuff],
      [s * 0.022, -0.157, 0, 0.063, 0.065, shade(cuff, 1.24)],
      [s * 0.021, -0.15, 0, 0.058, 0.061, shade(cuff, 0.77)],
    ],
    10,
    true,
  )
  if (style === 'orchard' || style === 'rose') {
    arm.oval([s * 0.017, -0.052, 0], [0.091, 0.102, 0.093], shirt, 2)
    arm.oval([s * 0.085, -0.052, 0], [0.027, 0.046, 0.046], scarf, 1)
  }
  if (style === 'scout' || style === 'royal') arm.oval([s * 0.014, 0.012, 0], [0.093, 0.037, 0.086], trim, 1)
  const fore = new Sculpt()
  fore.profile(
    [
      [-s * 0.017, -0.188, 0, 0.03, 0.032, skin],
      [-s * 0.012, -0.121, 0, 0.033, 0.036, skin],
      [-s * 0.006, -0.051, 0, 0.043, 0.045, shade(skin, 1.13)],
      [0, 0, 0, 0.042, 0.044, shade(skin, 0.7)],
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
      [-s * 0.023, -0.259, -0.012, 0.019, 0.023, shade(skin, 0.55)],
      [-s * 0.023, -0.246, -0.007, 0.034, 0.04, skin],
      [-s * 0.018, -0.215, 0, 0.04, 0.045, skin],
      [-s * 0.018, -0.19, 0, 0.033, 0.041, shade(skin, 1.18)],
      [-s * 0.016, -0.169, 0, 0.029, 0.03, skin],
    ],
    9,
    true,
  )
  fore.oval([-s * 0.037, -0.208, -0.034], [0.019, 0.03, 0.019], skin, 1, [0.28, 0, -s * 0.18])
  if (style === 'starlight' || style === 'royal' || style === 'lagoon' || style === 'merchant') {
    fore.profile(
      [
        [-s * 0.016, -0.16, 0, 0.046, 0.046, cuff],
        [-s * 0.012, -0.106, 0, 0.052, 0.054, leather],
        [0, -0.025, 0, 0.055, 0.057, shirt],
        [0, 0.024, 0, 0.051, 0.056, trim],
      ],
      10,
      true,
    )
  }
  return [clothingMesh(arm, shoulder), clothingMesh(fore, elbow)]
}

function jeans(hip: Group, knee: Group, s: number, style: Style) {
  const { denim, faded, leather, trim, highlight } = fabrics[style]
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
      [0, -0.135, 0.006, 0.069, 0.075, shade(leather, 1.12)],
      [0, -0.091, 0.006, 0.072, 0.077, leather],
    ],
    10,
    true,
  )
  calf.profile(
    [
      [0, -0.13, 0.006, 0.071, 0.077, trim],
      [0, -0.115, 0.006, 0.077, 0.082, leather],
      [0, -0.084, 0.005, 0.08, 0.084, trim],
      [0, -0.078, 0.005, 0.076, 0.081, shade(trim, 1.31)],
    ],
    10,
    true,
  )
  calf.oval([s * 0.077, -0.108, 0], [0.009, 0.023, 0.021], gold, 0)
  calf.oval([s * 0.084, -0.108, 0], [0.006, 0.013, 0.011], highlight, 0)
  return [clothingMesh(leg, hip), clothingMesh(calf, knee)]
}

function boot(ankle: Group, style: Style) {
  const { leather, trim } = fabrics[style]
  const f = new Sculpt()
  f.profile(
    [
      [0, -SOLE, -0.05, 0.061, 0.117, dark],
      [0, -SOLE + 0.019, -0.05, 0.064, 0.12, 0x512027],
      [0, -SOLE + 0.025, -0.05, 0.063, 0.12, trim],
      [0, -0.017, -0.053, 0.06, 0.111, leather],
      [0, 0.006, -0.038, 0.057, 0.091, shade(leather, 1.55)],
      [0, 0.036, 0, 0.055, 0.061, leather],
      [0, 0.053, 0, 0.047, 0.05, leather],
    ],
    14,
    true,
  )
  return clothingMesh(f, ankle)
}

export function limb(parent: Group, upper: Group, side: number) {
  const name = side < 0 ? 'left' : 'right'
  const shoulder = joint(upper, side * 0.157, 0.364, 0)
  const elbow = joint(shoulder, side * 0.025, -0.193, 0)
  elbow.name = name + ' elbow'
  const hip = joint(parent, side * 0.077, 0, 0)
  const knee = joint(hip, 0, -THIGH, 0)
  const ankle = joint(knee, 0, -SHIN, 0)
  ankle.name = name + ' ankle'
  const hand = new Vector3(-side * 0.018, -0.203, 0)
  return { step: new Step(), shoulder, elbow, hip, knee, ankle, side, hand }
}

export function dress(upper: Group, limbs: ReturnType<typeof limb>[], style: Style, neck = true) {
  const top = jacket(style, neck).build(upper)
  top.scale.set(0.9, 1, 0.92)
  const meshes = [top]
  for (const { shoulder, elbow, hip, knee, ankle, side } of limbs) {
    meshes.push(...sleeve(shoulder, elbow, side, style), ...jeans(hip, knee, side, style), boot(ankle, style))
  }
  return meshes
}

// Each piece is authored in its joint's own space. Keep those coordinates
// and use an identity inverse bind so the outfit can change mid-stride.
// The whole outfit then costs one draw in each pass, including shadows.
export function bindClothing(root: Group, parts: Mesh[]) {
  const bones = parts.map((part) => {
    const bone = new Bone()
    part.parent!.add(bone)
    part.updateMatrix()
    part.geometry.applyMatrix4(part.matrix)
    part.removeFromParent()
    return bone
  })
  const geometry = mergeGeometries(
    parts.map((part, i) => {
      const joint: [number] = [i]
      return weights(part.geometry, () => joint)
    }),
  )
  const mesh = new SkinnedMesh(geometry, matte)
  mesh.bind(
    new Skeleton(
      bones,
      bones.map(() => new Matrix4()),
    ),
    new Matrix4(),
  )
  mesh.castShadow = mesh.receiveShadow = true
  mesh.boundingSphere = new Sphere(new Vector3(0, 0.6, 0), 1.55)
  root.add(mesh)
  return mesh
}
