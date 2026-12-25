import { distance, smooth } from '../game/math.ts'
import type { Actor, Player } from '../game/player.ts'
import { lakeDistance, rockCover, trailDistance, trailWidth } from '../game/terrain.ts'

// Each bank in foley.wav stores consecutive, individually faded variations.
const samples = {
  pad: { start: 0, duration: 0.3, count: 5 },
  boot: { start: 1.5, duration: 0.3, count: 4 },
  cloth: { start: 2.7, duration: 0.3, count: 3 },
  splash: { start: 3.6, duration: 0.3, count: 2 },
  bird: { start: 4.2, duration: 0.9, count: 3 },
}
type Sound = keyof typeof samples

// Two contacts per cycle, grouped in pairs for the cat. Works when reversing too.
const contact = (actor: Actor, lead = 0) => Math.floor((actor.stride + lead) / Math.PI + 0.5)

export class Foley {
  buffer?: AudioBuffer
  private readonly movement: AudioNode
  private readonly nature: AudioNode
  private readonly last = new Map<Sound, number>()
  private voices = 0
  private birdIn = 12 + Math.random() * 15
  private paws = 0
  private boots = 0
  private jumping = false
  private hopping = false

  constructor(movement: AudioNode, nature: AudioNode) {
    this.movement = movement
    this.nature = nature
  }

  private play(sound: Sound, level: number, pitch = 1, delay = 0) {
    if (!this.buffer || this.voices >= 8 || level < 0.01) return
    const { start, duration, count } = samples[sound]
    const last = this.last.get(sound)
    let variant = Math.floor(Math.random() * (last === undefined ? count : count - 1))
    if (last !== undefined && variant >= last) variant++
    this.last.set(sound, variant)
    const context = this.movement.context
    const source = context.createBufferSource()
    source.buffer = this.buffer
    source.playbackRate.value = pitch * (0.94 + Math.random() * 0.12)
    const gain = context.createGain()
    gain.gain.value = level * (0.88 + Math.random() * 0.12)
    source.connect(gain)
    if (sound === 'bird') {
      const pan = context.createStereoPanner()
      pan.pan.value = Math.random() * 1.3 - 0.65
      gain.connect(pan).connect(this.nature)
    } else gain.connect(this.movement)
    this.voices++
    source.onended = () => this.voices--
    source.start(context.currentTime + delay, start + duration * variant, duration)
  }

  private step(actor: Actor, sound: 'pad' | 'boot', weight: number, landing = false, sprint = 0) {
    const { x, z } = actor
    const wet = lakeDistance(x, z) < 1.015
    const firm = trailDistance(x, z) < trailWidth(x, z) || rockCover(x, z) > 0.5
    const pitch = landing ? 0.8 : firm ? 1.04 : 0.94
    const level = weight * (wet ? 0.48 : firm ? 1 : 0.84) * (sound === 'pad' ? 0.9 : 1)
    if (sprint) {
      // The paws in each pair are staggered by ±0.31 radians in pawTarget.
      // Swap the accent from the trailing forepaw to the leading hind paw.
      const fore = this.paws % 2 === 0
      const delay = 0.62 / (13 + 0.33 * actor.speed)
      this.play('pad', level * (1 - sprint * (fore ? 0.54 : 0.15)), pitch)
      this.play('pad', level * sprint * (fore ? 0.85 : 0.46), pitch, delay)
    } else this.play(sound, level, pitch)
    if (wet) this.play('splash', weight * 0.64, 0.88)
    if (landing && sound === 'pad') this.play('pad', level * 0.5, 0.89, 0.042)
  }

  update(player: Player, day: number, dt: number) {
    const { cat, girl, lift, mounted, hopping } = player
    const sprint = smooth(5.2, 11.5, cat.speed)
    const paws = contact(cat, 0.62 * sprint)
    const boots = contact(girl)
    const jumping = lift > 0
    if (jumping && !this.jumping) {
      this.step(cat, 'pad', 0.4)
      this.play('cloth', 0.15)
    } else if (this.jumping && !jumping) {
      this.step(cat, 'pad', 0.55, true)
    } else if (hopping && !this.hopping) {
      this.play('cloth', 0.27, 0.88)
    } else if (this.hopping && !hopping) {
      if (mounted) this.play('cloth', 0.24, 0.78)
      else this.step(girl, 'boot', 0.43, true)
    } else if (!hopping && !jumping) {
      if (!mounted && boots !== this.boots && girl.speed > 0.35) {
        this.step(girl, 'boot', 0.34 + 0.08 * smooth(2.5, 5, girl.speed))
      }
      if (paws !== this.paws && cat.speed > 0.35) {
        const weight = mounted
          ? 0.27 + 0.09 * smooth(4, 15, cat.speed)
          : 0.13 * smooth(9, 1, distance(cat, girl))
        this.step(cat, 'pad', weight * (paws % 2 ? 1 : 0.78), false, sprint)
      }
    }
    this.hopping = hopping
    this.jumping = jumping
    this.paws = paws
    this.boots = boots
    if (day > 0.35 && (this.birdIn -= dt) <= 0) {
      this.play('bird', 0.095 * day, 0.99 + Math.random() * 0.18)
      this.birdIn = 25 + Math.random() * 45
    }
  }
}
