import { mix, smooth } from './math.ts'

export const conditions = ['breeze', 'rain', 'storm', 'wind'] as const
export type Condition = (typeof conditions)[number]

const targets = {
  breeze: { rain: 0, cover: 0, wind: 0.14, dust: 0 },
  rain: { rain: 0.54, cover: 0.79, wind: 0.37, dust: 0 },
  storm: { rain: 1, cover: 1, wind: 0.94, dust: 0 },
  wind: { rain: 0, cover: 0.25, wind: 1, dust: 1 },
} as const

// State belongs to the simulation. Rendering and sound use the same transitions.
export class Weather {
  kind: Condition = 'breeze'
  rain = 0
  wind = 0.14
  cover = 0
  dust = 0
  wet = 0
  flow = 0
  lightning = 0
  thunder = 0
  private remaining: number
  private blendTime = 1
  private progress = 1
  private from: Record<keyof typeof targets.breeze, number> = targets.breeze
  private strength = 0.14
  private time = 0
  private nextStrike = Infinity
  private rumbleIn = Infinity
  private random: () => number

  constructor(random = Math.random) {
    this.random = random
    this.remaining = 105 + random() * 76
  }

  private change(kind: Condition, manual: boolean) {
    this.from = { rain: this.rain, cover: this.cover, wind: this.strength, dust: this.dust }
    this.kind = kind
    this.progress = 0
    this.blendTime = manual ? 3.2 : 10
    this.remaining = kind === 'breeze' ? 115 + this.random() * 80 : 34 + this.random() * 34
    this.nextStrike = kind === 'storm' ? this.blendTime + 1 + this.random() * 3 : Infinity
  }
  cycle() {
    this.change(conditions[(conditions.indexOf(this.kind) + 1) % conditions.length]!, true)
  }

  update(dt: number) {
    this.remaining -= dt
    if (this.remaining <= 0) {
      // Every spell of rough weather is followed by a much longer fair spell.
      const p = this.random()
      this.change(this.kind !== 'breeze' ? 'breeze' : p < 0.45 ? 'rain' : p < 0.84 ? 'wind' : 'storm', false)
    }
    const target = targets[this.kind]
    this.progress = Math.min(1, this.progress + dt / this.blendTime)
    const blend = smooth(0, 1, this.progress)
    this.cover = mix(this.from.cover, target.cover, blend)
    this.rain = mix(this.from.rain, target.rain, blend)
    this.dust = mix(this.from.dust, target.dust, blend)
    this.strength = mix(this.from.wind, target.wind, blend)
    this.time += dt
    const gust = 0.86 + 0.19 * Math.sin(this.time * 1.84) + 0.11 * Math.sin(this.time * 0.73)
    this.wind = this.strength * gust
    // Integrate speed so a variation in wind never jumps the clouds or rain.
    this.flow += dt * this.wind
    this.wet = Math.max(this.rain, this.wet - dt * 0.043)
    this.lightning = Math.max(0, this.lightning - dt * 1.6)
    this.rumbleIn -= dt
    if (this.rumbleIn <= 0) {
      this.thunder++
      this.rumbleIn = Infinity
    }
    this.nextStrike -= dt
    if (this.nextStrike <= 0) {
      this.lightning = 1
      this.rumbleIn = 1.1 + this.random() * 1.8
      this.nextStrike = 12 + this.random() * 12
    }
  }
}
