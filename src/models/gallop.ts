import { clamp, mix, smooth } from '../game/math.ts'

// Local Z increases toward the tail. These are also the skin's bind positions.
export const spineZ = { neck: -0.78, shoulders: -0.435, back: 0, pelvis: 0.46 } as const

interface SpinePoint {
  y: number
  z: number
  pitch: number
}

export const gallopBlend = (speed: number) => smooth(5.2, 11.5, speed)

export function sampleGait(phase: number, speed: number, lift: number, slope = 0) {
  const leap = smooth(0, 0.36, lift)
  const moving = smooth(0, 1.6, speed) * (1 - leap)
  const gallop = gallopBlend(speed)
  const sprint = moving * gallop

  // Two suspension phases per stride. At 0 the legs reach out, at pi the
  // hind feet pass the tucked front feet. The load moves from front to rear.
  const extension = sprint * Math.cos(phase)
  const load = sprint * Math.sin(phase)
  const trot = moving * (1 - gallop)
  const bounce = -0.028 * trot * Math.cos(phase * 2)
  const spine: Record<keyof typeof spineZ, SpinePoint> = {
    neck: {
      y: -0.17 * sprint - 0.035 * load - 0.028 * extension,
      z: spineZ.neck - 0.06 * sprint - 0.12 * extension,
      pitch: -0.12 * sprint + 0.06 * extension,
    },
    shoulders: {
      y: -0.055 * sprint - 0.128 * load + 0.016 * extension,
      z: spineZ.shoulders - 0.081 * extension,
      pitch: 0.21 * extension - 0.11 * load,
    },
    back: {
      y: 0.018 * sprint - 0.106 * extension + 0.016 * sprint * Math.cos(2 * phase),
      z: spineZ.back - 0.036 * load,
      pitch: -0.176 * load + 0.052 * extension,
    },
    pelvis: {
      y: -0.038 * sprint + 0.129 * load - 0.023 * extension,
      z: spineZ.pelvis + 0.135 * extension,
      pitch: -0.36 * extension - 0.11 * load,
    },
  }
  const arc = leap * slope
  spine.neck.y += 0.24 * arc
  spine.shoulders.y += 0.135 * arc
  spine.pelvis.y -= 0.125 * arc
  // Let the saddle rotate over a longer arc than the paw tuck. Otherwise
  // it tips through its entire range in just the last few frames of flight.
  spine.back.pitch += 0.26 * slope * smooth(0, 0.83, lift)
  spine.neck.z -= 0.078 * leap
  spine.pelvis.z += 0.064 * leap
  return { phase, leap, slope, sprint, extension, load, bounce, trot, spine }
}

export type Gait = ReturnType<typeof sampleGait>

export function pawTarget(gait: Gait, front: boolean, side: number) {
  const { phase, trot, sprint } = gait
  const pair = front ? 1 : -1
  const diagonal = phase + (side * pair > 0 ? 0 : Math.PI)
  // Opposite lead feet on the fore and hind pairs produce a rotary gallop.
  const cycle = phase + pair * side * 0.31
  const travel = -pair * Math.cos(cycle)
  const support = pair * Math.sin(cycle)
  const airborne = 1 - smooth(0.28, 0.95, support)
  const gathered = (1 - Math.cos(cycle)) / 2
  const recovery = smooth(0, -0.9, support)
  const reach =
    (front ? 0.032 : 0.053) +
    0.32 * trot * Math.sin(diagonal) +
    sprint * travel * mix(0.825, front ? 0.51 : 0.71, gathered)
  const tuck = trot * Math.max(0, -Math.cos(diagonal))
  const height = 0.19 * tuck + sprint * airborne * (mix(0.5, 0.315, gathered) + recovery * 0.045)
  const pitch = -0.82 * tuck - sprint * airborne * clamp(travel * 1.33 + recovery, -0.93, 1.57)
  // The hind paws travel outside the forelegs as the spine folds.
  const width = 0.158 + sprint * gathered * (front ? -0.036 : 0.098)
  // Hind paws finish pushing off as the front pair fold. Reach for the
  // landing with the forepaws first, leaving a small lead between sides.
  const { leap, slope } = gait
  const landing = smooth(0.34, -0.75, slope + 0.05 * side)
  const flightReach = front ? mix(0.11, -0.42, landing) : mix(0.55, -0.16, landing)
  const flightHeight = front ? mix(0.46, 0.04, landing) : mix(0.17, 0.42, landing)
  return {
    reach: mix(reach, flightReach + side * 0.044, leap),
    height: mix(height, flightHeight + (1 - slope * slope) * 0.085, leap),
    pitch: mix(pitch, front ? mix(-1.25, 0.18, landing) : -0.82, leap),
    x: side * width,
  }
}
