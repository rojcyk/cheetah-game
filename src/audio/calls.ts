import { clamp, distance, smooth, type Point } from '../game/math.ts'
import { pursuing } from '../game/pursuit.ts'
import type { Animal, Species } from '../game/wildlife.ts'
import type { Player } from '../game/player.ts'

// Beyond these distances the quieter calls would feel disembodied.
const reach: Record<Species, number> = {
  elephant: 68,
  giraffe: 26,
  zebra: 52,
  gazelle: 27,
  lion: 78,
  hyena: 63,
  rhino: 35,
  buffalo: 39,
  ostrich: 45,
}
type Call = { singer: Species; origin: Animal; sad?: boolean } | { singer: 'cheetah' | 'bird' }
type Singer = Call['singer']

// The scheduler has one slot, held from selection through decoding and the
// end of playback. A growl can skip the rest between calls, never a call.
export class CallScheduler {
  private busy = false
  private quiet = 4 + Math.random() * 4
  private listenIn = 0.65
  private elapsed = 0
  private recent = new Map<Singer, number>()
  private run = 0
  private resting = 0
  private growled = false
  private previous: Point | undefined

  end() {
    this.busy = false
    this.quiet = 7 + Math.random() * 7
  }

  update(
    player: Player,
    animals: readonly Animal[],
    day: number,
    rain: number,
    dt: number,
  ): Call | undefined {
    this.elapsed += dt
    this.quiet -= dt
    this.listenIn -= dt
    const cat = player.cat
    const speed = this.previous && dt > 0 ? Math.min(cat.speed, distance(cat, this.previous) / dt) : 0
    if (!this.previous) this.previous = { x: cat.x, z: cat.z }
    this.previous.x = cat.x
    this.previous.z = cat.z

    // Brief turns and jumps are still part of the same sustained run.
    if (speed > 4 && !player.hopping) {
      this.resting = 0
      this.run += dt * (0.5 + 0.5 * smooth(5.2, 11.5, speed))
    } else if ((this.resting += dt) > 1.5) {
      this.run = 0
      this.growled = false
    }
    if (this.busy) return
    // Let the player hear a patient on approach, even during the much
    // longer pause between ordinary calls. Never interrupt another animal.
    if (this.listenIn <= 0) {
      this.listenIn = 0.4
      const patient = animals.find((a) => a.action === 'sick' && distance(a, player.focus) < 21)
      if (patient) {
        this.listenIn = 8 + Math.random() * 4
        this.busy = true
        return { singer: patient.herd.species, origin: patient, sad: true }
      }
    }
    if (!this.growled && this.run >= 12 && this.resting === 0 && !player.lift && this.available('cheetah')) {
      this.busy = this.growled = true
      this.recent.set('cheetah', this.elapsed + 36)
      return { singer: 'cheetah' }
    }
    if (this.quiet > 0 || (!this.growled && this.run > 8 && this.available('cheetah'))) return
    const bird = day > 0.35 && rain < 0.16 && this.available('bird')
    let best = 0
    let caller: Animal | undefined
    for (const a of animals) {
      if (a.guardian || a.action === 'sick' || a.action === 'recover') continue
      const kind = a.herd.species
      if (!this.available(kind) || pursuing(a) || (a.action === 'rest' && kind !== 'hyena')) continue
      const d = distance(a, player.focus)
      if (d > reach[kind] * 0.9) continue
      const interest = a.action === 'alert' || a.action === 'flee' ? 1.5 : 1
      const weight = interest * (1 - d / reach[kind]) * (0.28 + Math.random())
      if (weight > best) {
        caller = a
        best = weight
      }
    }
    let call: Call
    if (bird && (!caller || Math.random() < 0.12)) call = { singer: 'bird' }
    else if (caller) call = { singer: caller.herd.species, origin: caller }
    else {
      this.quiet = 1.5
      return
    }
    const cooldown = call.singer === 'bird' ? 55 + Math.random() * 30 : 23 + Math.random() * 15
    this.recent.set(call.singer, this.elapsed + cooldown)
    this.busy = true
    return call
  }
  private available(singer: Singer) {
    return this.elapsed >= (this.recent.get(singer) ?? 0)
  }
}

export function spatialCall(singer: Species, origin: Point, focus: Point, yaw: number, sad = false) {
  const d = distance(origin, focus)
  const right = (origin.x - focus.x) * Math.cos(yaw) - (origin.z - focus.z) * Math.sin(yaw)
  const gain = singer === 'lion' ? 0.52 : singer === 'gazelle' || singer === 'giraffe' ? 0.18 : 0.26
  const level = sad ? 0.54 * (1 - smooth(5, 25, d)) : gain * (1 - smooth(3, reach[singer], d))
  return { level, pan: clamp(right / Math.max(3, d), -0.88, 0.88) }
}

export class AnimalVoices {
  private readonly scheduler = new CallScheduler()
  private readonly context: AudioContext
  private readonly pan: StereoPannerNode
  private readonly volume: GainNode
  private readonly cache = new Map<string, Promise<AudioBuffer | undefined>>()
  private readonly load: (name: string) => Promise<AudioBuffer | undefined>
  private current?: Call
  private source?: AudioBufferSourceNode
  private started = 0
  private yaw = 0
  private lastBird = -1

  constructor(
    context: AudioContext,
    parent: AudioNode,
    load: (name: string) => Promise<AudioBuffer | undefined>,
  ) {
    this.context = context
    this.pan = context.createStereoPanner()
    this.volume = context.createGain()
    this.volume.connect(this.pan).connect(parent)
    this.load = load
  }
  update(
    player: Player,
    animals: readonly Animal[],
    yaw: number,
    day: number,
    rain: number,
    dt: number,
    foley?: AudioBuffer,
  ) {
    this.yaw = yaw
    if (this.current) {
      this.place(this.current, player, true)
      if (this.source && this.current.singer === 'lion' && !this.current.sad)
        this.current.origin.roarTime =
          (this.context.currentTime - this.started) * this.source.playbackRate.value
    }
    const call = this.scheduler.update(player, animals, day, rain, dt)
    if (call) void this.play(call, player, foley)
  }
  private place(call: Call, player: Player, moving: boolean) {
    if (!('origin' in call)) return
    const { level, pan } = spatialCall(call.singer, call.origin, player.focus, this.yaw, call.sad)
    const now = this.context.currentTime
    this.volume.gain.setTargetAtTime(level, now, moving ? 0.07 : 0.003)
    this.pan.pan.setTargetAtTime(pan, now, moving ? 0.07 : 0.003)
  }

  // A rescue replaces any pending or playing call with the happy greeting.
  hush() {
    if (this.current?.singer === 'lion') this.current.origin.roarTime = undefined
    this.current = undefined
    this.scheduler.end()
    if (this.source) {
      const now = this.context.currentTime
      this.volume.gain.setTargetAtTime(0, now, 0.012)
      this.source.stop(now + 0.06)
      this.source = undefined
    }
  }

  private async play(call: Call, player: Player, foley?: AudioBuffer) {
    const { singer } = call
    this.current = call
    let buffer = foley
    if (singer !== 'bird') {
      const name = ('sad' in call && call.sad ? 'sad-' : '') + singer + '.mp3'
      if (!this.cache.has(name)) this.cache.set(name, this.load(name))
      buffer = await this.cache.get(name)
      if (this.current !== call) return
    }
    if (!buffer) {
      this.current = undefined
      this.scheduler.end()
      return
    }
    const source = this.context.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = 0.965 + Math.random() * 0.07
    source.connect(this.volume)
    this.source = source
    this.started = this.context.currentTime
    source.onended = () => {
      source.disconnect()
      if (this.current !== call) return
      if (call.singer === 'lion') call.origin.roarTime = undefined
      this.source = undefined
      this.current = undefined
      this.scheduler.end()
    }
    if (singer === 'bird' || singer === 'cheetah') {
      const cat = singer === 'cheetah',
        now = this.context.currentTime
      this.volume.gain.setTargetAtTime(cat ? 0.38 : 0.095, now, 0.003)
      this.pan.pan.setTargetAtTime(cat ? 0 : Math.random() * 1.3 - 0.65, now, 0.003)
    } else this.place(call, player, false)
    if (singer === 'bird') {
      this.lastBird = (this.lastBird + 1 + Math.floor(Math.random() * 2)) % 3
      source.start(0, 4.2 + 0.9 * this.lastBird, 0.9)
    } else source.start()
  }
}
