export const score = [
  'far-country',
  'little-river',
  'after-rain',
  'woven-light',
  'paper-sun',
  'blue-hour',
] as const
type Song = (typeof score)[number]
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

export const caveScore = ['hidden-spring', 'stone-lanterns'] as const
type Piece = Song | (typeof caveScore)[number]
type Voice = {
  piece: Piece
  cave: boolean
  start: number
  source: AudioBufferSourceNode
  gain: GainNode
}

const fadeSeconds = 3.2

// Keep the previous piece audible until the next decode finishes. Two
// voices suffice, even when the player turns around inside the doorway.
export class Music {
  private readonly context: AudioContext
  private readonly parent: AudioNode
  private readonly load: (file: string) => Promise<AudioBuffer | undefined>
  private readonly surface = new Playlist()
  private caveIndex = Math.floor(Math.random() * caveScore.length)
  private active?: Voice
  private outgoing?: Voice
  private bookmark?: { piece: Piece; offset: number }
  private blend = 1
  private loading = false
  private cave = false
  private rest = 5 + Math.random() * 5

  constructor(
    context: AudioContext,
    parent: AudioNode,
    load: (file: string) => Promise<AudioBuffer | undefined>,
  ) {
    this.context = context
    this.parent = parent
    this.load = load
  }

  update(cave: boolean, dt: number, enabled: boolean) {
    if (cave !== this.cave) {
      this.cave = cave
      this.rest = 0
      if (this.outgoing?.cave === cave) {
        const previous = this.active
        this.active = this.outgoing
        this.outgoing = previous
        this.blend = 1 - this.blend
      }
    }
    const now = this.context.currentTime
    if (this.blend < 1 || this.outgoing) {
      // Finish the handoff between two cave pieces quickly on a return
      // to the surface, before introducing the next voice.
      const duration = this.active?.cave === cave ? fadeSeconds : 0.25
      this.blend = Math.min(1, this.blend + dt / duration)
      const angle = (this.blend * Math.PI) / 2
      this.active?.gain.gain.setTargetAtTime(Math.sin(angle), now, 0.04)
      this.outgoing?.gain.gain.setTargetAtTime(Math.cos(angle), now, 0.04)
      if (this.blend === 1 && this.outgoing) {
        const { piece, start, source, cave } = this.outgoing
        const offset = now - start
        if (!cave && source.buffer && source.buffer.duration - offset > 6) this.bookmark = { piece, offset }
        source.stop(now + 0.12)
        this.outgoing = undefined
      }
    }
    if (!enabled || this.loading || this.outgoing || (this.rest -= dt) > 0) return
    const song = this.active
    if (song && song.cave === cave) {
      if (!cave || now - song.start < song.source.buffer!.duration - fadeSeconds) return
    }
    void this.play(cave)
  }

  private async play(cave: boolean) {
    this.loading = true
    const saved = cave ? undefined : this.bookmark
    const piece = cave ? caveScore[this.caveIndex]! : (saved?.piece ?? this.surface.next())
    const buffer = await this.load(piece + '.mp3')
    this.loading = false
    if (this.cave !== cave) return
    if (!buffer) {
      this.rest = 5
      if (!cave) this.bookmark = undefined
      else this.caveIndex = 1 - this.caveIndex
      return
    }
    if (cave) this.caveIndex = 1 - this.caveIndex
    else this.bookmark = undefined
    const now = this.context.currentTime
    const gain = this.context.createGain()
    const source = this.context.createBufferSource()
    const offset = saved?.offset ?? 0
    source.buffer = buffer
    source.connect(gain)
    gain.connect(this.parent)
    this.outgoing = this.active
    this.active = { piece, cave, start: now - offset, gain, source }
    this.blend = this.outgoing ? 0 : 1
    gain.gain.value = this.blend
    source.onended = () => {
      source.disconnect()
      gain.disconnect()
      if (this.outgoing?.source === source) this.outgoing = undefined
      if (this.active?.source !== source) return
      this.active = undefined
      this.rest = !cave && !this.cave ? 15 + Math.random() * 20 : 0
    }
    source.start(now, offset)
  }
}
