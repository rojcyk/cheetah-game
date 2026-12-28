import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { setImmediate, setTimeout } from 'node:timers/promises'
import { score, caveScore } from '../src/audio/music.ts'
import { Dungeon } from '../src/game/dungeon.ts'
import { region } from '../src/game/terrain.ts'
import { Soundscape } from '../src/audio/soundscape.ts'
import { Weather } from '../src/game/weather.ts'
import { populate, Wildlife } from '../src/game/wildlife.ts'
import { Player } from '../src/game/player.ts'

// Keep the audio graph observable without a browser, sound device, or network.
function fixture(t: TestContext) {
  const starts: { file: string; offset: number; when: number; level: () => number; end: () => void }[] = []
  const requests: string[] = []
  const disconnected = { sources: 0, gains: 0 }
  let running = false,
    time = 0
  class Context {
    get currentTime() {
      return time
    }
    destination = { context: this }
    get state() {
      return running ? 'running' : 'suspended'
    }
    async resume() {
      running = true
    }
    async suspend() {
      running = false
    }
    async decodeAudioData(file: string) {
      return { file, duration: 60 }
    }
    createStereoPanner() {
      return {
        context: this,
        pan: { setTargetAtTime: () => {} },
        disconnect: () => {},
        connect: (node: unknown) => node,
      }
    }
    createGain() {
      const gain = { value: 1, setTargetAtTime: (to: number) => (gain.value = to) }
      return { context: this, gain, connect: (node: unknown) => node, disconnect: () => disconnected.gains++ }
    }
    createBufferSource() {
      let level = () => 0
      return {
        buffer: { file: '' },
        stop() {
          this.onended()
        },
        playbackRate: { value: 1 },
        onended: () => {},
        disconnect: () => disconnected.sources++,
        connect(node: GainNode) {
          level = () => node.gain.value
        },
        start(when = 0, offset = 0) {
          starts.push({ file: this.buffer.file, offset, when, level, end: this.onended })
        },
      }
    }
  }
  const oldContext = globalThis.AudioContext
  const oldFetch = globalThis.fetch
  Object.assign(globalThis, {
    AudioContext: Context,
    fetch: async (path: string) => {
      const file = new URL(path, 'https://acacia.test/').pathname
      requests.push(file)
      return { ok: existsSync('public' + file), arrayBuffer: async () => file }
    },
  })
  t.after(() => {
    Object.assign(globalThis, { AudioContext: oldContext, fetch: oldFetch })
  })
  const sound = new Soundscape()
  const player = new Player()
  const weather = new Weather(() => 0.5)
  const animals: ReturnType<typeof populate> = []
  const update = (day = 1, dt = 1 / 60) => {
    if (running) time += dt
    sound.update(player, day, dt, { weather, animals: player.dungeon?.animals ?? animals, yaw: 0 })
  }
  return { sound, player, update, requests, starts, weather, animals, disconnected, running: () => running }
}

test('audio unlock is idempotent and preserves the mix through a pause', async (t) => {
  const { sound, player, update, requests, starts, running } = fixture(t)
  update()
  assert.equal(requests.length, 0)
  sound.unlock()
  sound.unlock()
  await setImmediate()
  assert.equal(requests.length, 5)
  assert.equal(requests.filter((file) => file.endsWith('/wings.mp3')).length, 1)
  const layer = (name: string) => starts.find((s) => s.file.endsWith(name + '.mp3'))!.level()
  update()
  assert.ok(layer('grass') > 0)
  assert.equal(layer('crickets'), 0)
  const distant = layer('shore')
  sound.setPaused(true)
  await setTimeout(100)
  assert.equal(running(), false)
  update(0, 360)
  assert.equal(requests.length, 5)
  sound.setPaused(false)
  assert.equal(running(), true)
  Object.assign(player.cat, { x: -13, z: -9 })
  update(0)
  assert.ok(layer('crickets') > 0)
  assert.equal(layer('grass'), 0)
  assert.ok(layer('shore') > distant)
  assert.equal(starts.length, 3)
})

test('page turns reuse one clip and honour effects volume while the game stays paused', async (t) => {
  const { sound, running } = fixture(t)
  const original = globalThis.Audio
  const plays: number[] = []
  let clips = 0
  class Paper {
    volume = 1
    currentTime = 0
    constructor(url: string) {
      clips++
      assert.equal(url, './audio/page-turn.wav')
      assert.ok(existsSync('public/audio/page-turn.wav'))
    }
    async play() {
      assert.equal(this.currentTime, 0)
      plays.push(this.volume)
      this.currentTime = 0.3
    }
    pause() {
      this.currentTime = 0
    }
  }
  Object.assign(globalThis, { Audio: Paper })
  t.after(() => {
    Object.assign(globalThis, { Audio: original })
  })
  sound.unlock()
  sound.setPaused(true)
  await setTimeout(100)
  sound.turnPage()
  sound.setLevels(0, 0.25)
  sound.turnPage()
  sound.setLevels(0, 0)
  sound.turnPage()
  assert.equal(clips, 1)
  assert.deepEqual(plays, [0.8, 0.25])
  assert.equal(running(), false)
})

test('takeoffs use a single reusable wing layer, respecting pause, distance and effects volume', async (t) => {
  const { sound, player, weather, starts, disconnected } = fixture(t)
  const takeoff = (x: number) =>
    sound.update(player, 1, 1 / 60, { weather, animals: [], yaw: 0, takeoff: { x, z: 0 } })
  sound.unlock()
  await setImmediate()
  starts.length = 0
  sound.setLevels(0, 0)
  takeoff(2)
  sound.setLevels(0, 1)
  sound.setPaused(true)
  takeoff(2)
  sound.setPaused(false)
  await setImmediate()
  assert.equal(starts.length, 0)
  takeoff(2)
  takeoff(4)
  await setImmediate()
  assert.equal(starts.length, 1)
  const wing = starts[0]!
  assert.equal(wing.file, '/audio/wings.mp3')
  const close = wing.level()
  wing.end()
  assert.equal(disconnected.sources, 1)
  takeoff(8)
  await setImmediate()
  assert.ok(starts[1]!.level() > 0 && starts[1]!.level() < close)
})

test('music plays every piece before reshuffling and leaves 15–35 seconds between pieces', async (t) => {
  const { sound, update, starts } = fixture(t)
  sound.setLevels(0, 1)
  sound.unlock()
  update(0, 301)
  await setImmediate()
  assert.equal(starts.length, 3)
  sound.setLevels(0.5, 1)
  update(0, 11)
  await setImmediate()
  const first = starts.at(-1)!
  assert.match(first.file, /far-country|woven-light|little-river|blue-hour/)
  assert.equal(first.level(), 1) // Per-track gain before the shared music volume slider
  update(0, 600)
  await setImmediate()
  assert.equal(starts.length, 4)
  const played = [first.file]
  for (let i = 1; i < score.length * 2; i++) {
    const current = starts.at(-1)!
    current.end()
    update(0, 14.99)
    await setImmediate()
    assert.equal(starts.at(-1), current)
    update(0, 20.02)
    await setImmediate()
    const next = starts.at(-1)!.file
    assert.notEqual(next, current.file)
    played.push(next)
  }
  assert.ok(score.length >= 6)
  const expected = new Set(score.map((name) => '/audio/' + name + '.mp3'))
  assert.deepEqual(new Set(played.slice(0, score.length)), expected)
  assert.deepEqual(new Set(played.slice(score.length)), expected)
})

test('paw pairs follow stride, leave the ground during jumps, and splash at the bank', async (t) => {
  const { sound, player, update, starts, disconnected } = fixture(t)
  sound.unlock()
  await setImmediate()
  starts.length = 0
  player.cat.speed = 15
  const stride = () => {
    player.cat.stride += Math.PI
    update()
    const hits = starts.splice(0)
    hits.forEach((hit) => hit.end())
    return hits
  }
  const fore = stride()
  const hind = stride()
  assert.deepEqual(disconnected, { sources: 4, gains: 4 })
  for (const pair of [fore, hind]) {
    assert.equal(pair.length, 2)
    assert.ok(pair.every((hit) => hit.offset < 1.5))
    assert.notEqual(pair[0]!.offset, pair[1]!.offset)
    const delay = pair[1]!.when - pair[0]!.when
    assert.ok(delay > 0.03 && delay < 0.04)
  }
  assert.ok(fore[0]!.level() < fore[1]!.level())
  assert.ok(hind[0]!.level() > hind[1]!.level())
  player.cat.speed = 5.2
  assert.equal(stride().length, 1)
  player.lift = 1
  assert.ok(stride().length > 0)
  assert.deepEqual(stride(), [])
  player.lift = 0
  assert.equal(stride().length, 2)
  Object.assign(player.cat, { x: -13, z: -9.5 })
  assert.ok(stride().some(({ offset }) => offset >= 3.6))
  player.mounted = false
  player.cat.speed = 0
  player.girl.speed = 2.45
  player.girl.stride -= Math.PI
  assert.ok(stride().some(({ offset }) => offset >= 1.5 && offset < 2.7))
})

test('weather loops load once and thunder plays once per rumble', async (t) => {
  const { sound, weather, update, starts, requests } = fixture(t)
  sound.setLevels(0, 1)
  sound.unlock()
  update(0)
  weather.cycle()
  weather.update(4)
  update(0)
  await setImmediate()
  update(0)
  const loops = starts.filter((s) => /wind|rain/.test(s.file))
  assert.equal(loops.length, 2)
  assert.ok(loops.every((s) => s.level() > 0))
  weather.cycle()
  weather.update(7)
  update(0)
  await setImmediate()
  assert.ok(weather.lightning > 0)
  assert.ok(!starts.some((s) => s.file.includes('thunder')))
  weather.update(3)
  update(0)
  await setImmediate()
  update(0)
  assert.equal(starts.filter((s) => s.file.includes('thunder')).length, 1)
  weather.cycle()
  weather.cycle()
  weather.update(4)
  update(0)
  assert.ok(loops.every((s) => s.level() === 0))
  assert.equal(requests.filter((s) => s.endsWith('/rain.mp3')).length, 1)
})

test('animal playback holds a single slot until the active clip ends', async (t) => {
  const { sound, animals, update, starts } = fixture(t)
  sound.setLevels(0, 1)
  sound.unlock()
  animals.push(...populate(0, 0))
  update(0, 18)
  update(0, 90)
  await setImmediate()
  const voices = () => starts.filter((s) => /gazelle|elephant/.test(s.file))
  assert.equal(voices().length, 1)
  update(0, 90)
  assert.equal(voices().length, 1)
  voices()[0]!.end()
  update(0, 6.99)
  await setImmediate()
  assert.equal(voices().length, 1)
  update(0, 7.02)
  await setImmediate()
  assert.equal(voices().length, 2)
})

test('cave music crossfades, alternates, and picks up the surface piece where it faded away', async (t) => {
  const { sound, player, update, starts } = fixture(t)
  sound.setLevels(0.5, 0)
  sound.unlock()
  update(1, 11)
  await setImmediate()
  const surface = starts.at(-1)!
  const room = new Dungeon(region(0, 0).cave!, false)
  player.relocate({ x: 0, z: -5 }, 0, room)
  update()
  await setImmediate()
  const first = starts.at(-1)!
  assert.ok(caveScore.some((name) => first.file.endsWith(name + '.mp3')))
  assert.equal(first.level(), 0)
  update(1, 1.6)
  assert.ok(Math.abs(surface.level() ** 2 + first.level() ** 2 - 1) < 0.001)
  assert.ok(first.level() > 0.6 && surface.level() > 0.6)
  update(1, 1.6)
  assert.equal(first.level(), 1)
  update(1, 54)
  await setImmediate()
  const second = starts.at(-1)!
  assert.ok(caveScore.some((name) => second.file.endsWith(name + '.mp3')))
  assert.notEqual(first.file, second.file)
  update(1, 4)
  player.relocate({ x: 0, z: 0 }, 0)
  update()
  await setImmediate()
  const resumed = starts.at(-1)!
  assert.equal(surface.file, resumed.file)
  assert.ok(resumed.offset >= 3.2)
  update(1, 3.2)
  assert.equal(resumed.level(), 1)
})

test('each rescue plays an audible animal greeting even during the ambient cooldown', async (t) => {
  const { sound, update, player, starts } = fixture(t)
  sound.setLevels(0, 1)
  sound.unlock()
  for (let seed = 0; seed < 8; seed++) {
    const room = new Dungeon({ ...region(0, 0).cave!, id: 'test', seed }, false)
    player.relocate({ x: room.plan.gate.x, z: room.plan.gate.z + 3 }, 0, room)
    update()
    await setImmediate()
    const animal = room.animals[0]!
    const species = animal.herd.species
    const n = starts.length
    room.freed = true
    await sound.rescue(animal, player, 0)
    update()
    assert.equal(starts.length, n + 1)
    const voice = starts.at(-1)!
    assert.equal(voice.file, '/audio/' + (species === 'giraffe' ? '' : 'free-') + species + '.mp3')
    assert.equal(voice.level(), 0.88)
    voice.end()
  }
})

test('turning around in the doorway reverses the fade, even on the first frame', async (t) => {
  const { sound, player, update, starts } = fixture(t)
  sound.setLevels(0.65, 0)
  sound.unlock()
  update(1, 11)
  await setImmediate()
  const outdoor = starts.at(-1)!
  for (const wait of [0, 1.3]) {
    player.relocate({ x: 0, z: -4 }, 0, new Dungeon(region(0, 0).cave!, false))
    update()
    await setImmediate()
    const indoor = starts.at(-1)!
    assert.notEqual(outdoor, indoor)
    if (wait) update(1, wait)
    player.relocate({ x: 0, z: 0 }, 0)
    update(1, 4)
    await setImmediate()
    assert.equal(starts.at(-1), indoor)
    assert.equal(outdoor.level(), 1)
    assert.ok(indoor.level() < 0.001)
  }
})

test('a nearby whimper repeats sparingly and gives way to one happy greeting on healing', async (t) => {
  const { sound, player, update, animals, starts } = fixture(t)
  const wildlife = new Wildlife()
  wildlife.update(1 / 60, player.focus, false)
  const patient = wildlife.patient!
  animals.push(patient)
  sound.setLevels(0, 1)
  sound.unlock()
  player.relocate({ x: patient.x - 40, z: patient.z }, 0)
  const calls = () => starts.filter((s) => s.file.includes('zebra'))
  update(0, 12)
  await setImmediate()
  assert.equal(calls().length, 0)
  player.relocate({ x: patient.x - 3, z: patient.z }, 0)
  update(0, 1)
  await setImmediate()
  assert.equal(calls()[0]!.file, '/audio/sad-zebra.mp3')
  calls()[0]!.end()
  update(0, 6)
  await setImmediate()
  assert.equal(calls().length, 1)
  update(0, 7)
  await setImmediate()
  assert.equal(calls().length, 2)
  const greeting = sound.rescue(wildlife.heal(player)!, player, 0)
  update()
  await greeting
  update(0, 12)
  await setImmediate()
  assert.deepEqual(
    calls().map((s) => s.file),
    ['/audio/sad-zebra.mp3', '/audio/sad-zebra.mp3', '/audio/free-zebra.mp3'],
  )
  for (const name of ['zebra', 'gazelle', 'hyena', 'lion'])
    assert.ok(existsSync('public/audio/sad-' + name + '.mp3'))
})

test('roar animation follows playback time on the calling lion alone', async (t) => {
  const { sound, animals, update, starts } = fixture(t)
  sound.setLevels(0, 1)
  sound.unlock()
  animals.push(...populate(0, 0).filter((a) => a.herd.species === 'lion'))
  const lion = animals[0]!
  lion.action = 'alert'
  update(0, 10)
  await setImmediate()
  const call = starts.find((s) => s.file === '/audio/lion.mp3')!
  assert.ok(call)
  update(0, 0.8)
  assert.ok(Math.abs(lion.roarTime! - 0.8) < 0.04)
  assert.equal(animals[1]!.roarTime, undefined)
  call.end()
  assert.equal(lion.roarTime, undefined)
})

test('snoring waits for sustained sleep, stays continuous in the tent and stops on waking', async (t) => {
  const { sound, player, update, starts, requests, disconnected } = fixture(t)
  sound.unlock()
  const dt = 1 / 60
  const idle = { forward: 0, right: 0, mount: false, jump: false, sprint: false }
  const snores = () => starts.filter((s) => s.file.endsWith('/cheetah-snore.mp3'))
  player.update(dt, { ...idle, mount: true })
  for (let i = 0; i < 40; i++) player.update(dt, idle)
  player.update(dt, { ...idle, camp: true })
  player.update(dt, { ...idle, camp: true })
  for (let i = 0; i < 350; i++) player.update(dt, idle)
  assert.ok(player.sleepTime > 0 && player.sleepTime < 5)
  update()
  await setImmediate()
  update()
  assert.equal(snores().length, 0)
  for (let i = 0; i < 360; i++) player.update(dt, idle)
  update()
  // The mono recording is 5.6 LU quieter than the music before mixing.
  const musicLevel = 0.55 * 10 ** (5.6 / 20)
  assert.ok(snores()[0]!.level() * 0.8 >= musicLevel)
  player.update(dt, { ...idle, tent: true })
  update()
  assert.equal(player.inTent, true)
  assert.equal(snores().length, 1)
  assert.ok(snores()[0]!.level() * 0.8 >= musicLevel)
  player.update(dt, { ...idle, tent: true })
  const before = disconnected.sources
  player.update(dt, { ...idle, mount: true })
  update()
  assert.equal(snores()[0]!.level(), 0)
  assert.equal(disconnected.sources, before + 1)
  assert.equal(requests.filter((s) => s.endsWith('/cheetah-snore.mp3')).length, 1)
})

test('sitting crossfades into the fireside track and standing resumes the bookmarked song', async (t) => {
  const { sound, player, update, starts, requests } = fixture(t)
  sound.unlock()
  update(1, 11)
  await setImmediate()
  const song = starts.at(-1)!
  const idle = { forward: 0, right: 0, mount: false, jump: false, sprint: false }
  const dt = 1 / 60
  player.update(dt, { ...idle, mount: true })
  for (let i = 0; i < 40; i++) player.update(dt, idle)
  player.update(dt, { ...idle, camp: true })
  update()
  await setImmediate()
  assert.ok(requests.includes('/audio/campfire.mp3'))
  assert.ok(!requests.includes('/audio/emberlight.mp3'))
  player.update(dt, { ...idle, camp: true })
  update()
  await setImmediate()
  const fire = starts.at(-1)!
  assert.equal(fire.file, '/audio/emberlight.mp3')
  update(1, 1.6)
  assert.ok(song.level() > 0.6 && fire.level() > 0.6)
  update(1, 1.6)
  assert.equal(fire.level(), 1)
  player.update(dt, { ...idle, camp: true })
  update()
  await setImmediate()
  const resumed = starts.at(-1)!
  assert.equal(resumed.file, song.file)
  assert.ok(resumed.offset >= 3.2)
  update(1, 3.2)
  assert.equal(resumed.level(), 1)
  assert.ok(fire.level() < 1e-6)
})
