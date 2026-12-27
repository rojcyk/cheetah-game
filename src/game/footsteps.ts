import { clamp, mix, smooth, TAU } from './math.ts'

export const THIGH = 0.312,
  SHIN = 0.3,
  SOLE = 0.068
// Back and front contact points of the boot sole relative to the ankle.
export const HEEL = 0.06,
  TOE = -0.154
export const runBlend = (speed: number) => smooth(2.45, 5.2, speed)
// Metres between consecutive contacts of the same boot. Movement, animation
// and footstep sounds share a phase, with the right heel landing at pi/2.
const cycleLength = (run: number) => mix(1.3, 2.24, run)
export const strideLength = (speed: number) => cycleLength(runBlend(speed))
export const footfall = (stride: number) => Math.floor(stride / Math.PI + 0.5)

export function hips(stride: number, move: number, run: number) {
  const phase = stride - Math.PI / 2 - 0.124 * TAU * run
  // At a walk the hips vault over the planted leg. At a run they compress
  // under the load, then rise through the unsupported part of the stride.
  return mix(0.672, mix(0.635, 0.61, run) - (0.031 + run * 0.018) * Math.cos(2 * phase), move)
}

export class Step {
  z = 0
  height = 0
  pitch = 0
  thigh = 0
  knee = 0
  ankle = 0

  sample(stride: number, side: number, move: number, run: number) {
    const cycle = stride / TAU - 0.25 + (side < 0 ? 0.5 : 0)
    const phase = cycle - Math.floor(cycle)
    const length = cycleLength(run),
      contact = mix(0.719, 0.67, run) / length
    const stance = Math.min(1, phase / contact)
    const swing = Math.max(0, (phase - contact) / (1 - contact))
    const roll = mix(0.23, 0.045, run),
      push = mix(0.61, 0.96, run)
    // During support, match the ground exactly. The return matches
    // both position and velocity at toe-off and at the next heel strike.
    // Round off the back-swing so a fast recovery never pulls the hips down.
    const arc = swing * (1 - swing)
    const returnPhase = smooth(0, 1, swing) + 3.95 * arc ** 2 * (1 - 2 * swing)
    const z = length * (phase - returnPhase) - mix(0.305, 0.255, run)
    this.pitch =
      move *
      (roll * (1 - smooth(0, 0.19, stance)) -
        push * smooth(0.58, 1, stance) -
        0.21 * smooth(0, 0.26, swing) +
        (push + 0.21 + roll) * smooth(0.29, 0.92, swing))
    const lift = smooth(0, 0.326, swing) * (1 - smooth(0.39, 1, swing))
    // Roll around the heel at touchdown and the toe on departure. Release
    // the ground anchor when the foot is clear to swing through.
    const pivot = this.pitch < 0 ? TOE : HEEL
    const c = Math.cos(this.pitch),
      s = Math.sin(this.pitch)
    const sole = SOLE * c + pivot * s
    const planted = 1 - smooth(0, 0.31, swing) + smooth(0.82, 1, swing)
    this.z = mix(side * 0.028, z, move) + planted * (pivot * (1 - c) + SOLE * s)
    // Keep the leading foot off the ground through the flight phase.
    const flight = run * 0.066 * smooth(0.67, 0.88, swing) * smooth(1, 0.907, swing)
    this.height = sole + move * (mix(0.045, 0.182, run) * lift + flight)
  }

  // Lower the shared pelvis when the downhill boot is near full extension.
  get reach() {
    return this.height + Math.sqrt((THIGH + SHIN - 0.002) ** 2 - this.z ** 2)
  }

  solve(hipHeight: number) {
    const down = hipHeight - this.height
    const bend = (this.z ** 2 + down ** 2 - THIGH ** 2 - SHIN ** 2) / (2 * THIGH * SHIN)
    this.knee = -Math.acos(clamp(bend, -1, 1))
    this.thigh =
      Math.atan2(-this.z, down) - Math.atan2(SHIN * Math.sin(this.knee), THIGH + SHIN * Math.cos(this.knee))
    this.ankle = this.pitch - this.thigh - this.knee
  }
}
