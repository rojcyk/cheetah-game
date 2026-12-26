import type { Bone } from 'three'
import { clamp, distance, mix, smooth } from '../game/math.ts'
import { browseCycle } from '../game/browse.ts'
import type { Animal } from '../game/wildlife.ts'
import { ground } from '../game/terrain.ts'

// The audible attack, two sustained surges and release of the lion clip.
// Use clip time so a pause or the small playback-rate variation stays in sync.
export function roar(time: number) {
  const voice = smooth(0.13, 0.48, time) * smooth(1.86, 1.39, time)
  const breath = smooth(0, 0.34, time) * smooth(2.26, 1.36, time)
  return { breath, gape: voice * (0.91 - 0.09 * Math.cos((time - 0.73) * 13.5)) }
}

export function feedingPose(
  a: Animal,
  neck: Bone,
  head: Bone,
  jaw: Bone | undefined,
  tip: Bone | undefined,
  supportY: number,
) {
  const species = a.herd.species
  const down = a.headDown
  const drink = a.action === 'drink'
  const feeding = drink || a.action === 'graze' || a.action === 'browse'
  if (jaw) jaw.rotation.set(0, 0, 0)
  if (!feeding && species !== 'elephant') return
  const p = a.phase
  const chew = 0.5 + 0.5 * Math.sin(8.7 * p + 0.72 * Math.sin(p * 3))
  const tug = smooth(0.5, 1, Math.cos(5.4 * p)) * down
  if (species === 'elephant' && jaw && tip) {
    if (a.action === 'browse' && a.bough) {
      // Extend towards this branch, hook the tip around the leaves, then
      // fold the lower joints in first so the bite travels under the chin.
      const time = p % browseCycle
      const lift = smooth(0.25, 1.48, time) * smooth(3.21, 2.04, time)
      const hook = smooth(1.56, 1.93, time) * smooth(2.42, 2.05, time)
      const curl = smooth(1.98, 3.13, time) * smooth(4.79, 3.85, time)
      const rise = (a.bough.y - supportY) / a.scale - 2.6
      const reach = distance(a, a.bough) / a.scale - 2.13
      const pitch = 1.27 + Math.atan2(rise, reach)
      neck.rotation.x = 0.34 * lift + 0.1 * curl
      neck.rotation.y = Math.sin(time * 4) * 0.036 * lift
      head.rotation.x = mix(0.28, pitch - 0.42, lift) + 0.39 * curl
      head.rotation.z = 0.04 * Math.sin(time * 3.5)
      jaw.rotation.x = 0.06 * lift - 1.87 * curl
      tip.rotation.x = 0.17 * lift + 0.48 * hook - 1.68 * curl
      return
    }
    // The trunk bends at the base, middle and tip. Scoop first, then
    // fold the tip back under the mouth as the head lifts.
    const curl = feeding ? smooth(0.76, 0.06, down) : 0
    const draw = feeding ? down : 0
    neck.rotation.x = 0.035 * Math.sin(p * 2) * (1 - 0.83 * draw) - 0.283 * draw + 0.1 * curl
    neck.rotation.y = 0.1 * Math.cos(p * 1.6) * (1 - 0.78 * draw)
    head.rotation.x = mix(0.27 + 0.19 * Math.sin(2.5 * p), 0.23, draw) + 0.41 * curl
    head.rotation.z = 0.145 * Math.cos(p * 1.6) * (1 - draw * 0.82)
    jaw.rotation.x = -1.87 * curl + 0.075 * Math.sin(2 * p - 0.45) * (1 - draw)
    tip.rotation.x = -1.68 * curl + (drink ? -0.042 : 0.09) * tug
    return
  }
  if (!feeding) return
  if (jaw) {
    jaw.rotation.x = -(drink ? 0.036 : 0.095) * chew
    jaw.rotation.y = drink ? 0 : 0.044 * Math.sin(8.7 * p)
  }
  const sweep = drink ? 0.024 : 0.265
  neck.rotation.y = mix(neck.rotation.y, sweep * Math.sin(2.1 * p), down)
  head.rotation.y *= 1 - down * 0.67
  if (species === 'giraffe') {
    // Giraffes strip leaves above eye level.
    neck.rotation.x += 0.18 * down - 0.045 * tug
    head.rotation.x += 0.26 * down - 0.09 * tug
    return
  }
  const bird = species === 'ostrich'
  const heavy = species === 'rhino' || species === 'buffalo'
  const reach = bird ? 0.78 : heavy ? 1.68 : species === 'zebra' ? 1.84 : 1.13
  const h =
    drink && a.herd.lake
      ? a.herd.lake.level
      : ground(a.x - Math.sin(a.yaw) * reach * a.scale, a.z - Math.cos(a.yaw) * reach * a.scale)
  // Adapt to the slope at the muzzle, with a small regular pulse for
  // sipping and a much wider side-to-side search when taking bites.
  const height = clamp((h - supportY) / a.scale, -0.18, 0.19)
  const pitch = bird ? -2.39 : heavy ? -1.003 : species === 'zebra' ? -1.875 : -1.951
  const nibble = drink ? 0.014 * chew : bird ? 0.24 * tug : 0.079 * tug
  neck.rotation.x = mix(
    neck.rotation.x,
    pitch + height / (heavy ? 1.05 : bird ? 0.6 : species === 'zebra' ? 1.05 : 0.69) + nibble,
    down,
  )
  if (!heavy)
    head.rotation.x = mix(
      head.rotation.x,
      (bird ? 2.16 : species === 'zebra' ? 1.38 : 1.32) + 0.03 * chew,
      down,
    )
}
