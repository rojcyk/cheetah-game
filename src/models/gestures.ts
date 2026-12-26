import { randomSeed, smooth } from '../game/math.ts'
import type { Player } from '../game/player.ts'

// Keep gesture timing separate from the stride clock. Interrupting a gesture
// releases both the cat and rider together, without delaying player input.
const durations = { hug: 4.2, stretch: 3.8, yawn: 2.85, groom: 4.5 }
type Gesture = keyof typeof durations
const order: Gesture[] = ['hug', 'stretch', 'yawn', 'groom']
export class Gestures {
  private next = 7
  private index = 0
  private active?: Gesture
  private start = 0
  private release?: number
  private random = randomSeed(443)
  hug = 0
  stretch = 0
  yawn = 0
  groom = 0
  lick = 0

  update(player: Player, t: number, depth: number) {
    const busy =
      player.sleepPose > 0 ||
      player.hopping ||
      player.lift > 0 ||
      depth > 0.12 ||
      player.cat.speed > 0.12 ||
      player.focus.speed > 0.12 ||
      Math.abs(player.steering) > 0.05
    if (busy) {
      this.next = t + 6 + this.index * 1.3
      if (this.active) this.release ??= t
    } else if (!this.active && t >= this.next) {
      if (!player.mounted && this.index === 0) this.index++
      this.active = order[this.index]
      this.index = (this.index + 1) % order.length
      this.start = t
    }
    const action = this.active
    if (!action) return
    const age = t - this.start
    const fade = this.release === undefined ? 1 : smooth(0.18, 0, t - this.release)
    const duration = durations[action]
    this[action] =
      smooth(0, action === 'groom' ? 0.92 : 1.08, age) * smooth(duration, duration - 1.1, age) * fade
    this.lick = this.groom * (0.5 + 0.5 * Math.sin(age * 8.6))
    if (age >= duration || !fade) {
      this.active = this.release = undefined
      this.next = t + 9 + this.random() * 12
    }
  }
}
