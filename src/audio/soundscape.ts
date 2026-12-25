import { clamp, smooth } from '../game/math.ts'
import type { Player } from '../game/player.ts'
import { lakeDistance } from '../game/terrain.ts'
import type { Weather } from '../game/weather.ts'
import type { Animal } from '../game/wildlife.ts'
import { AnimalVoices } from './calls.ts'
import { Foley } from './foley.ts'

export const score = [
  'far-country',
  'little-river',
  'after-rain',
  'woven-light',
  'paper-sun',
  'blue-hour',
] as const
type Song = (typeof score)[number]
interface Surroundings {
  weather: Weather
  animals: readonly Animal[]
  yaw: number
}

// Give every piece a turn before reshuffling. Avoid repeating a song at
// the seam between two cycles.
class Playlist {
  private remaining: Song[] = []
  private last?: Song
  next() {
    if (!this.remaining.length) {
      this.remaining = [...score]
      for (let i = this.remaining.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        const swap = this.remaining[i]!
        this.remaining[i] = this.remaining[j]!
        this.remaining[j] = swap
      }
      // Start with one of the more melodic pieces. A short ride can still
      // introduce a new track without changing the order during playback.
      if (!this.last) {
        const index = this.remaining.findIndex((piece) => piece !== 'after-rain' && piece !== 'paper-sun')
        this.remaining.unshift(...this.remaining.splice(index, 1))
      } else if (this.remaining[0] === this.last) this.remaining.push(this.remaining.shift()!)
    }
    return (this.last = this.remaining.shift()!)
  }
}

async function load(context: AudioContext, name: string) {
  try {
    const response = await fetch('./audio/' + name)
    if (response.ok) return await context.decodeAudioData(await response.arrayBuffer())
  } catch {
    // An unavailable clip should only silence that layer.
  }
}

function bus(parent: AudioNode, level = 0) {
  const node = parent.context.createGain()
  node.gain.value = level
  node.connect(parent)
  return node
}

function ambience(context: AudioContext, parent: AudioNode, name: string, seconds: number) {
  const node = bus(parent)
  let target = 0
  let ready = false
  void load(context, name + '.mp3').then((buffer) => {
    if (!buffer) return
    const source = context.createBufferSource()
    source.buffer = buffer
    // Crossfaded loops have 100 ms of matching audio at both ends, clear of the MP3 padding.
    source.loop = true
    source.loopStart = 0.1
    source.loopEnd = seconds + 0.1
    source.connect(node)
    source.start(0, 0.1 + Math.random() * seconds)
    ready = true
  })
  return (level: number) => {
    if (!ready || target === level || (level > 0 && Math.abs(target - level) < 0.001)) return
    target = level
    node.gain.setTargetAtTime(level, context.currentTime, 0.45)
  }
}

function createMix() {
  const context = new AudioContext()
  const master = bus(context.destination)
  const music = bus(master)
  const effects = bus(master)
  const nature = bus(effects, 1)
  const foley = new Foley(bus(effects, 1))
  const voices = new AnimalVoices(context, nature, (name) => load(context, name))
  void load(context, 'foley.wav').then((buffer) => (foley.buffer = buffer))
  const grass = ambience(context, nature, 'grass', 22)
  const insects = ambience(context, nature, 'crickets', 16)
  const water = ambience(context, nature, 'shore', 11)
  // Start weather layers on demand. The first fair spell needs only the base mix.
  let rain: ReturnType<typeof ambience> | undefined
  let wind: ReturnType<typeof ambience> | undefined
  let thunder: Promise<AudioBuffer | undefined> | undefined
  const thunderVolume = bus(nature, 0.3)
  let lastThunder: number | undefined
  const weatherMix = (weather: Weather) => {
    if (weather.wind > 0.2) wind ??= ambience(context, nature, 'wind', 18)
    if (weather.rain > 0) rain ??= ambience(context, nature, 'rain', 20)
    wind?.(0.21 * smooth(0.16, 0.95, weather.wind))
    rain?.(0.34 * weather.rain)
    if (weather.kind === 'storm') thunder ??= load(context, 'thunder.mp3')
    if (lastThunder !== undefined && lastThunder !== weather.thunder) {
      void thunder?.then((buffer) => {
        if (!buffer) return
        const hit = context.createBufferSource()
        hit.buffer = buffer
        hit.playbackRate.value = 0.93 + Math.random() * 0.14
        hit.connect(thunderVolume)
        hit.onended = () => hit.disconnect()
        hit.start()
      })
    }
    lastThunder = weather.thunder
  }
  return { context, master, music, effects, foley, voices, grass, insects, water, weatherMix }
}

export class Soundscape {
  private mix?: ReturnType<typeof createMix>
  private music = 0.55
  private effects = 0.8
  private paused = false
  private suspendTimer?: ReturnType<typeof setTimeout>
  private readonly songs = new Playlist()
  private rest = 5 + Math.random() * 5

  // Called directly from a gesture, including after a browser audio interruption.
  unlock() {
    if (this.mix) {
      if (!this.paused && this.mix.context.state !== 'running') void this.mix.context.resume().catch(() => {})
      return
    }
    try {
      this.mix = createMix()
    } catch {
      return // Web Audio may be unavailable.
    }
    this.setLevels(this.music, this.effects)
    this.syncPlayback()
  }

  setLevels(music: number, effects: number) {
    this.music = clamp(music, 0, 1)
    this.effects = clamp(effects, 0, 1)
    if (!this.mix) return
    const now = this.mix.context.currentTime
    this.mix.music.gain.setTargetAtTime(this.music, now, 0.025)
    this.mix.effects.gain.setTargetAtTime(this.effects, now, 0.025)
  }

  setPaused(paused: boolean) {
    if (this.paused === paused) return
    this.paused = paused
    this.syncPlayback()
  }

  private syncPlayback() {
    if (!this.mix) return
    const { context, master } = this.mix
    clearTimeout(this.suspendTimer)
    master.gain.setTargetAtTime(this.paused ? 0 : 0.75, context.currentTime, 0.01)
    if (this.paused) {
      // Briefly fade before freezing the context, including any unfinished piano phrase.
      this.suspendTimer = setTimeout(() => void context.suspend().catch(() => {}), 70)
    } else {
      void context.resume().catch(() => {})
    }
  }

  private async playPiece() {
    if (!this.mix) return
    const { context, music } = this.mix
    this.rest = Infinity // One pending or playing piece at most. Release the decoded audio on end.
    const name = this.songs.next()
    const buffer = await load(context, name + '.mp3')
    if (!buffer) {
      this.rest = 15
      return
    }
    const source = context.createBufferSource()
    source.buffer = buffer
    source.connect(music)
    source.onended = () => {
      source.disconnect()
      this.rest = 15 + Math.random() * 20
    }
    source.start()
  }

  update(player: Player, day: number, dt: number, { weather, animals, yaw }: Surroundings) {
    if (!this.mix || this.paused || this.mix.context.state !== 'running') return
    if (this.music > 0 && (this.rest -= dt) <= 0) void this.playPiece()
    const { grass, insects, water, foley, voices, weatherMix } = this.mix
    const { x, z, speed } = player.focus
    grass((0.16 * Math.sqrt(day) + 0.08 * smooth(3, 15, speed)) * (1 - weather.rain * 0.73))
    insects(0.13 * Math.sqrt(1 - day) * (1 - weather.rain))
    water(0.2 * smooth(1.95, 1.02, lakeDistance(x, z)))
    weatherMix(weather)
    foley.update(player)
    if (this.effects > 0) voices.update(player, animals, yaw, day, weather.rain, dt, foley.buffer)
  }
}
