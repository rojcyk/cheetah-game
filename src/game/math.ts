export interface Point {
  x: number
  z: number
}
export const TAU = Math.PI * 2
export const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const damp = (a: number, b: number, rate: number, dt: number) => mix(a, b, 1 - Math.exp(-rate * dt))
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
export function smooth(a: number, b: number, x: number) {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
export function turn(current: number, target: number, rate: number, dt: number) {
  const delta = target - current
  return current + damp(0, Math.atan2(Math.sin(delta), Math.cos(delta)), rate, dt)
}
export function randomSeed(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
