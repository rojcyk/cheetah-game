import { smooth } from './math.ts'

const morning = 7
const closeEyes = 0.85
const openEyes = closeEyes + 3
const awake = openEyes + 1.15

export const PERIODS = [
  { start: 5.5, name: 'Dawn' },
  { start: morning, name: 'Morning' },
  { start: 11, name: 'Midday' },
  { start: 14, name: 'Afternoon' },
  { start: 17, name: 'Golden Hour' },
  { start: 18.5, name: 'Dusk' },
  { start: 19.5, name: 'Night' },
]
export class DayClock {
  hour = 17.45
  private sleepElapsed?: number

  get sleeping() {
    return this.sleepElapsed !== undefined
  }
  get eyesOpen() {
    const t = this.sleepElapsed
    if (t === undefined) return 1
    return 1 - smooth(0, closeEyes, t) + smooth(openEyes, awake, t)
  }
  sleepUntilMorning() {
    this.sleepElapsed ??= 0
  }
  get period() {
    return PERIODS.findLast((p) => p.start <= this.hour)?.name ?? 'Night'
  }
  get daylight() {
    return this.hour >= 5.5 && this.hour < 19
  }
  get time() {
    const minutes = Math.floor(this.hour * 60)
    return [Math.floor(minutes / 60), minutes % 60].map((n) => String(n).padStart(2, '0')).join(':')
  }
  update(dt: number) {
    if (this.sleepElapsed !== undefined) {
      // Change the lighting under closed lids. Leave the world simulation
      // running at its normal pace and start the clock again on waking.
      this.sleepElapsed += dt
      if (this.sleepElapsed >= closeEyes) this.hour = morning
      if (this.sleepElapsed >= awake) this.sleepElapsed = undefined
      return
    }
    this.hour = (this.hour + dt / 60) % 24
  }
  skip() {
    if (this.sleeping) return
    this.hour = [6.25, 9, 12, 15, 17.45, 18.7, 22].find((hour) => hour > this.hour + 0.01) ?? 6.25
  }
}
