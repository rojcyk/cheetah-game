import { clamp, distance, smooth, type Point } from '../game/math.ts'
import { sleepBreath, type Player } from '../game/player.ts'
import { lakeDistance } from '../game/terrain.ts'
import type { Weather } from '../game/weather.ts'
import type { Animal } from '../game/wildlife.ts'
import { AnimalVoices, spatialCall } from './calls.ts'
import { Foley } from './foley.ts'
import { Music } from './music.ts'

interface Surroundings {
  takeoff?: Point
  weather: Weather
  animals: readonly Animal[]
  yaw: number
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

function wingbeats(context: AudioContext, parent: AudioNode) {
  const clip = load(context, 'wings.mp3')
  const pan = context.createStereoPanner()
  pan.connect(parent)
  const volume = bus(pan)
  let busy = false
  return async (origin: Point, focus: Point, yaw: number) => {
    if (busy) return
    busy = true
    const now = context.currentTime
    const d = distance(origin, focus)
    const right = (origin.x - focus.x) * Math.cos(yaw) - (origin.z - focus.z) * Math.sin(yaw)
    const buffer = await clip
    if (!buffer || context.currentTime - now > 0.22) {
      busy = false
      return
    }
    const source = context.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = 0.93 + Math.random() * 0.17
    pan.pan.value = clamp(right / Math.max(3, d), -0.85, 0.85)
    volume.gain.value = 0.46 * (1 - 0.64 * smooth(3, 11, d))
    source.connect(volume)
    source.onended = () => {
      source.disconnect()
      busy = false
    }
    source.start()
  }
}

function sleepingCat(context: AudioContext, parent: AudioNode) {
  const pan = context.createStereoPanner()
  pan.connect(parent)
  let requested = false
  let clip: AudioBuffer | undefined
  let active: { source: AudioBufferSourceNode; volume: GainNode; level: number; pan: number } | undefined
  return (player: Player, yaw: number, audible: boolean) => {
    const asleep = audible && !player.dungeon && player.sleepTime > 0
    if (asleep && !requested) {
      requested = true
      void load(context, 'cheetah-snore.mp3').then((buffer) => (clip = buffer))
    }
    // Let two quiet breaths pass. Never start a late decode after she wakes.
    const elapsed = player.sleepTime - 2 * sleepBreath
    const now = context.currentTime
    if (!asleep || elapsed < 0 || !clip) {
      if (active) {
        active.volume.gain.setTargetAtTime(0, now, 0.035)
        active.source.stop(now + 0.2)
        active = undefined
      }
      return
    }
    if (!active) {
      const source = context.createBufferSource()
      const volume = bus(pan)
      source.buffer = clip
      source.loop = true
      source.connect(volume)
      source.onended = () => {
        source.disconnect()
        volume.disconnect()
      }
      source.start(0, elapsed % clip.duration)
      active = { source, volume, level: 0, pan: Infinity }
    }
    const { cat, focus } = player
    const right = (cat.x - focus.x) * Math.cos(yaw) - (cat.z - focus.z) * Math.sin(yaw)
    const balance = clamp(right / 5, -0.65, 0.65)
    // At the default mix, keep the quiet snore recording near the loudness of Emberlight.
    const level = 1.5 * (1 - smooth(2.5, 8, distance(focus, cat)))
    if (Math.abs(active.pan - balance) > 0.005) {
      pan.pan.setTargetAtTime(balance, now, 0.12)
      active.pan = balance
    }
    if (Math.abs(active.level - level) > 0.001) {
      active.volume.gain.setTargetAtTime(level, now, 0.15)
      active.level = level
    }
  }
}

function createMix() {
  const context = new AudioContext()
  const master = bus(context.destination)
  const music = bus(master)
  const soundtrack = new Music(context, music, (file) => load(context, file))
  const effects = bus(master)
  const nature = bus(effects, 1)
  const foley = new Foley(bus(effects, 1))
  const voices = new AnimalVoices(context, nature, (name) => load(context, name))
  void load(context, 'foley.wav').then((buffer) => (foley.buffer = buffer))
  const grass = ambience(context, nature, 'grass', 22)
  const insects = ambience(context, nature, 'crickets', 16)
  const water = ambience(context, nature, 'shore', 11)
  let crackle: ReturnType<typeof ambience> | undefined
  const fire = (distance: number) => {
    if (distance < 10) crackle ??= ambience(context, nature, 'campfire', 12)
    crackle?.(0.38 * smooth(10, 1.3, distance))
  }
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
  return {
    context,
    master,
    music,
    soundtrack,
    effects,
    nature,
    wings: wingbeats(context, nature),
    foley,
    voices,
    grass,
    insects,
    water,
    fire,
    snore: sleepingCat(context, nature),
    weatherMix,
  }
}

export class Soundscape {
  private mix?: ReturnType<typeof createMix>
  private underground = false
  private music = 0.55
  private effects = 0.8
  private paper?: HTMLAudioElement
  private paused = false
  private suspendTimer?: ReturnType<typeof setTimeout>
  private greeting?: { animal: Animal; clip: Promise<AudioBuffer | undefined> }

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
    if (this.paper) {
      this.paper.volume = this.effects
      if (!this.effects) this.paper.pause()
    }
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

  turnPage() {
    if (!this.effects || typeof Audio === 'undefined') return
    // The journal freezes the entire game audio context. Reuse one short
    // clip outside it so browsing never advances the paused music.
    const paper = (this.paper ??= new Audio('./audio/page-turn.wav'))
    paper.volume = this.effects
    paper.currentTime = 0
    void paper.play().catch(() => {})
  }

  shutter() {
    if (!this.mix || this.paused || !this.effects) return
    const { context, effects } = this.mix
    // Two short, damped mechanical clicks as the shutter opens and closes.
    const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * 0.145), context.sampleRate)
    const samples = buffer.getChannelData(0)
    for (let i = 0; i < samples.length; i++) {
      const t = i / context.sampleRate
      const second = t > 0.067
      const u = second ? t - 0.067 : t
      const metal = Math.sin(u * (second ? 3650 : 5100)) + 0.38 * Math.sin(u * 11600)
      samples[i] = Math.exp(-u * (second ? 83 : 122)) * (0.19 * metal + 0.58 * (Math.random() - 0.5))
    }
    const click = context.createBufferSource()
    click.buffer = buffer
    click.connect(effects)
    click.onended = () => click.disconnect()
    click.start()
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

  // Rescue greetings go to Effects directly, even underground.
  private prepareGreeting(animal: Animal) {
    if (this.greeting?.animal !== animal) {
      const species = animal.herd.species
      const file = species === 'giraffe' ? 'giraffe' : 'free-' + species
      this.greeting = { animal, clip: load(this.mix!.context, file + '.mp3') }
    }
    return this.greeting
  }

  async rescue(animal: Animal, player: Player, yaw: number) {
    if (!this.mix) return
    this.mix.voices.hush()
    if (this.effects === 0) return
    const { context, effects } = this.mix
    const room = player.dungeon
    const greeting = this.prepareGreeting(animal)
    const buffer = await greeting.clip
    if (!buffer || this.greeting !== greeting || player.dungeon !== room) return
    if (room ? !room.freed : animal.action !== 'recover') return
    const voice = context.createBufferSource()
    voice.buffer = buffer
    const pan = context.createStereoPanner()
    pan.pan.value = spatialCall(animal.herd.species, animal, player.focus, yaw).pan
    pan.connect(effects)
    const level = bus(pan, 0.88)
    voice.connect(level)
    voice.onended = () => {
      voice.disconnect()
      level.disconnect()
      pan.disconnect()
    }
    voice.start()
  }

  update(player: Player, day: number, dt: number, { weather, animals, yaw, takeoff }: Surroundings) {
    if (!this.mix || this.paused || this.mix.context.state !== 'running') return
    this.mix.soundtrack.update(
      player.dungeon ? 'cave' : player.sitting ? 'camp' : 'surface',
      dt,
      this.music > 0,
    )
    this.mix.fire(!player.dungeon && player.camp ? distance(player.focus, player.camp) : Infinity)
    this.mix.snore(player, yaw, this.effects > 0)
    const { grass, insects, water, foley, voices, weatherMix } = this.mix
    const { nature, context } = this.mix
    if (this.underground !== !!player.dungeon) {
      this.underground = !!player.dungeon
      nature.gain.setTargetAtTime(this.underground ? 0.035 : 1, context.currentTime, 0.2)
    }
    const { x, z, speed } = player.focus
    grass((0.16 * Math.sqrt(day) + 0.08 * smooth(3, 15, speed)) * (1 - weather.rain * 0.73))
    insects(0.13 * Math.sqrt(1 - day) * (1 - weather.rain))
    water(0.2 * smooth(1.95, 1.02, lakeDistance(x, z)))
    weatherMix(weather)
    foley.update(player)
    if (!player.dungeon && this.greeting?.animal.action !== 'recover') this.greeting = undefined
    if (this.effects === 0) return
    if (!player.dungeon) {
      if (takeoff) void this.mix.wings(takeoff, player.focus, yaw)
      if (!this.greeting) voices.update(player, animals, yaw, day, weather.rain, dt, foley.buffer)
    } else if (!player.dungeon.freed && animals[0]) this.prepareGreeting(animals[0])
  }
}
