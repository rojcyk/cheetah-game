import { TAU } from '../game/math.ts'
import type { Look, SummitHat } from '../game/wardrobe.ts'
import { shade, type Vec } from './forms.ts'
import { elephantEar } from './herbivores.ts'
import { ear, ink, ivory, Sculpt, sides } from './sculpt.ts'

// A soft crown with a rolled cuff. Keep the markings in the same mesh as
// the hat so the rider and the spinning collectible can both use plain felt.
const felt = {
  lion: [0xffb640, 0x9d3722],
  elephant: [0x9d98c0, 0x503b76],
  giraffe: [0xffd66a, 0x894122],
  zebra: [0xfff5dc, 0x24364e],
  rhino: [0x8eabb6, 0x195567],
  cheetah: [0xffb02c, 0x623029],
} as const satisfies Record<SummitHat, [number, number]>

export function isAnimalHat(id: Look['hat']): id is SummitHat {
  return Object.hasOwn(felt, id)
}

// Fit the appliqués to the same curved surface as the crown.
function point(a: number, t: number, lift = 0.004): Vec {
  const r = (0.28 + lift) * Math.cos(t)
  return [r * Math.sin(a), 0.21 + (0.23 + lift) * Math.sin(t), 0.01 - r * Math.cos(a)]
}

function spots(f: Sculpt, giraffe: boolean) {
  // Wrap staggered rows around the dome, leaving the eyes and muzzle clear.
  for (const [row, count] of (giraffe ? [13, 10, 6] : [19, 16, 11, 6]).entries()) {
    const t = giraffe ? 0.237 + row * 0.49 : 0.13 + row * 0.354
    for (let i = 0; i < count; i++) {
      const a = ((i + (row % 2) * 0.5) * TAU) / count
      if (Math.cos(a) > 0.67 && t < 0.6) continue
      const size = giraffe ? 0.19 : 0.067 + 0.025 * Math.sin(i * 5 + row)
      const rim = Array.from({ length: 6 }, (_, j) => {
        const angle = (j * TAU) / 6 + i
        return point(a + (size * Math.cos(angle)) / Math.cos(t), t + size * Math.sin(angle))
      })
      f.fan(point(a, t, 0.009), rim, giraffe ? 0xa4461f : ink)
    }
  }
}

function cub(f: Sculpt, lion: boolean, base: number) {
  if (lion) {
    // Layer swept, russet locks around the ears and across the nape.
    for (let i = -6; i <= 6; i++) {
      const a = i * 0.314
      const lock = (r: number, z: number): Vec => [r * Math.sin(a), 0.235 + r * Math.cos(a) * 0.82, z]
      const tip = i % 2 ? 0xe15d21 : 0xff932d
      f.sweep([
        [...lock(0.17, 0.063), 0.118, 0x8b2a1c],
        [...lock(0.275, 0.08), 0.084, 0xbf4115],
        [...lock(0.336, 0.119), 0.055, tip],
        [...lock(0.39, 0.185), 0.006, tip],
      ])
    }
  } else spots(f, false)
  for (const s of sides) {
    ear(f, s, [0.159, 0.351, -0.07], [0.089, 0.154, 0.016], 0.09, lion ? base : ink, 0xff9383, true, ivory)
    if (!lion)
      f.sweep([
        [s * 0.11, 0.3, -0.222, 0.019, ink],
        [s * 0.103, 0.266, -0.244, 0.015, ink],
        [s * 0.125, 0.203, -0.24, 0.009, ink],
      ])
    f.oval([s * 0.046, 0.222, -0.254], [0.065, 0.045, 0.048], ivory)
    for (const dx of [0.041, 0.069]) f.oval([s * dx, 0.224, -0.3], [0.006, 0.006, 0.005], 0x703023, 0)
  }
  f.oval([0, 0.254, -0.292], [0.045, 0.029, 0.025], ink, 0)
}

function elephant(f: Sculpt, base: number) {
  for (const s of sides) {
    // Use the herd's scalloped ear silhouette at toy scale.
    f.at([s * 0.093, 0.244, 0.09], 0.224)
    elephantEar(f, s, base, 0xff9f9e)
    f.at([0, 0, 0])
    f.sweep([
      [s * 0.061, 0.227, -0.244, 0.027, ivory],
      [s * 0.077, 0.172, -0.304, 0.019, ivory],
      [s * 0.092, 0.174, -0.357, 0.004, 0xfffae7],
    ])
  }
  f.sweep(
    [
      [0, 0.29, -0.206, 0.064, base],
      [0, 0.24, -0.285, 0.061, base],
      [0, 0.17, -0.314, 0.046, 0x807ca7],
      [0, 0.139, -0.378, 0.038, base],
      [0, 0.165, -0.432, 0.033, base],
      [0, 0.224, -0.445, 0.043, 0xbeb9de],
      [0, 0.227, -0.446, 0.024, 0x48365d],
    ],
    10,
  )
}

function grazer(f: Sculpt, giraffe: boolean, base: number) {
  const mane = giraffe ? 0x813420 : ink
  if (giraffe) spots(f, true)
  else {
    // Narrow the stripes as they sweep down from the mane to the cuff.
    for (let i = -5; i <= 5; i++) {
      const start = i === 0 ? 0.38 : Math.abs(i) === 1 ? 0.68 : 0
      const rows: [Vec, Vec][] = []
      for (let j = 0; j <= 9; j++) {
        const t = start + (1.45 - start) * (j / 9)
        const a = i * 0.56 + Math.sin(i) * 0.15 * Math.cos(3 * t)
        const w = 0.016 + 0.13 * Math.sin(j * 0.212)
        rows.push([point(a - w, t), point(a + w, t)])
      }
      f.strip(rows, ink)
    }
    // The stiff brush follows the curve of the cap all the way down the back.
    for (let i = 0; i < 9; i++) {
      const a = i * 0.24 - 0.58
      f.oval(
        [0, 0.21 + 0.253 * Math.cos(a), 0.01 + 0.292 * Math.sin(a)],
        [0.047, 0.093, 0.061],
        i % 2 ? 0x594958 : ink,
        0,
        [a + 0.18, 0, 0],
      )
    }
  }
  f.oval([0, 0.219, -0.259], [0.117, 0.059, 0.079], giraffe ? 0xffba70 : 0x554553)
  for (const s of sides) {
    ear(
      f,
      s,
      [0.164, 0.329, 0.014],
      giraffe ? [0.211, 0.09, 0.024] : [0.106, 0.201, 0.03],
      0.082,
      base,
      0xf58a77,
      false,
      mane,
    )
    f.oval([s * 0.047, 0.231, -0.329], [0.014, 0.012, 0.009], mane, 0)
    if (!giraffe) continue
    f.rod([s * 0.088, 0.389, 0], [s * 0.128, 0.55, 0.02], 0.04, 0.026, base, 8)
    f.oval([s * 0.128, 0.55, 0.02], [0.053, 0.052, 0.053], mane)
  }
}

function rhino(f: Sculpt, base: number) {
  f.oval([0, 0.228, -0.26], [0.137, 0.064, 0.091], 0x6a8393)
  for (const s of sides) {
    ear(f, s, [0.162, 0.318, 0.063], [0.109, 0.157, -0.012], 0.076, base, 0x59405b)
    f.oval([s * 0.068, 0.231, -0.336], [0.021, 0.014, 0.015], ink, 0)
  }
  f.sweep(
    [
      [0, 0.251, -0.287, 0.07, 0xd4b489],
      [0, 0.321, -0.326, 0.053, ivory],
      [0, 0.418, -0.342, 0.029, 0xfff6d2],
      [0, 0.48, -0.323, 0.003, ivory],
    ],
    10,
  )
  f.sweep(
    [
      [0, 0.365, -0.14, 0.054, 0xd4b489],
      [0, 0.431, -0.161, 0.036, ivory],
      [0, 0.502, -0.149, 0.004, 0xfff6d2],
    ],
    9,
  )
}

export function animalHat(f: Sculpt, id: SummitHat) {
  const [base, band] = felt[id]
  const trim = 0xffca61
  f.profile(
    [
      [0, 0.137, 0.01, 0.251, 0.253, band],
      [0, 0.15, 0.01, 0.283, 0.283, trim],
      [0, 0.16, 0.01, 0.288, 0.288, band],
      [0, 0.192, 0.01, 0.288, 0.288, band],
      [0, 0.201, 0.01, 0.284, 0.284, trim],
    ],
    24,
    true,
  )
  f.profile(
    Array.from({ length: 7 }, (_, i) => {
      const a = (i - 0.4) * 0.26
      const [radius, y] = point(Math.PI / 2, a, 0)
      return [0, y, 0.01, radius, radius, shade(base, 0.93 + i * 0.04)]
    }),
    32,
    true,
  )
  for (const s of sides) {
    f.oval([s * 0.115, 0.299, -0.22], [0.033, 0.036, 0.024], ink, 1, [0, -s * 0.47, 0])
    f.oval([s * 0.12, 0.311, -0.239], [0.01, 0.01, 0.009], 0xffffff, 0)
  }
  switch (id) {
    case 'cheetah':
    case 'lion':
      return cub(f, id === 'lion', base)
    case 'elephant':
      return elephant(f, base)
    case 'rhino':
      return rhino(f, base)
    case 'zebra':
    case 'giraffe':
      return grazer(f, id === 'giraffe', base)
  }
}
