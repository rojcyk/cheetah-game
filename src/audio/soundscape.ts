import { clamp, smooth } from '../game/math.ts'
import type { Player } from '../game/player.ts'
import { lakeDistance } from '../game/terrain.ts'
import { Foley } from './foley.ts'

const score = ['far-country', 'after-rain', 'paper-sun']

async function load(context: AudioContext, name: string) {
  try {
    const response = await fetch('/audio/' + name)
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
  const foley = new Foley(bus(effects, 1), nature)
  void load(context, 'foley.wav').then((buffer) => (foley.buffer = buffer))
  const grass = ambience(context, nature, 'grass', 22)
  const insects = ambience(context, nature, 'crickets', 16)
  const water = ambience(context, nature, 'shore', 11)
  return { context, master, music, effects, foley, grass, insects, water }
}

export class Soundscape {
  private mix?: ReturnType<typeof createMix>
  private music = 0.55
  private effects = 0.8
  private paused = false
  private suspendTimer?: ReturnType<typeof setTimeout>
  private nextPiece = 0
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
    const name = score[this.nextPiece]
    this.nextPiece = (this.nextPiece + 1) % score.length
    const buffer = await load(context, name + '.mp3')
    if (!buffer) {
      this.rest = 15
      return
    }
    const source = context.createBufferSource()
    source.buffer = buffer
    source.connect(music)
    source.onended = () => {
      this.rest = 120 + Math.random() * 180
    }
    source.start()
  }

  update(player: Player, day: number, dt: number) {
    if (!this.mix || this.paused || this.mix.context.state !== 'running') return
    if (this.music > 0 && (this.rest -= dt) <= 0) void this.playPiece()
    const { grass, insects, water, foley } = this.mix
    const { x, z, speed } = player.focus
    grass(0.16 * Math.sqrt(day) + 0.08 * smooth(3, 15, speed))
    insects(0.13 * Math.sqrt(1 - day))
    water(0.2 * smooth(1.95, 1.02, lakeDistance(x, z)))
    foley.update(player, day, dt)
  }
}
