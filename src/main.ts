import * as T from 'three'
import { Atmosphere } from './render/atmosphere.ts'
import { DayClock } from './game/clock.ts'
import { Player } from './game/player.ts'
import { Weather } from './game/weather.ts'
import { Wildlife } from './game/wildlife.ts'
import { Fauna } from './models/animals.ts'
import { Cheetah } from './models/cheetah.ts'
import { Rider } from './models/rider.ts'
import { ChaseCamera } from './render/camera.ts'
import { Film } from './render/film.ts'
import { FrameRate } from './render/frameRate.ts'
import { Land } from './render/land.ts'
import { Sky } from './render/sky.ts'
import { Pools } from './render/water.ts'
import { Controls } from './ui/controls.ts'
import { Soundscape } from './audio/soundscape.ts'
import { audioControls } from './ui/audio.ts'
import { fullscreenControls } from './ui/fullscreen.ts'
import { loading } from './ui/loading.ts'
import { enableInstallation } from './ui/install.ts'

async function start() {
  await loading.stage(0.18)
  const film = new Film(document.querySelector<HTMLCanvasElement>('#world')!)
  const rate = new FrameRate()
  const scene = new T.Scene()
  const view = new ChaseCamera()
  const player = new Player()
  const clock = new DayClock()
  const weather = new Weather()
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const wildlife = new Wildlife()
  const sky = new Sky(scene)
  const atmosphere = new Atmosphere(scene)
  await loading.stage(0.38)
  const land = new Land(scene)
  const water = new Pools(scene)
  const fauna = new Fauna(scene)
  const cat = new Cheetah()
  const rider = new Rider()
  scene.add(cat.root, rider.root)
  await loading.stage(0.56)
  land.update(player.focus.x, player.focus.z, 0, weather)
  await loading.stage(0.84)
  const audio = new Soundscape()
  const controls = new Controls(view, clock, weather, audioControls(audio))
  fullscreenControls()
  let dirty = true
  function resize() {
    view.resize(innerWidth, innerHeight)
    film.resize(innerWidth, innerHeight, rate.scale)
    dirty = true
  }
  window.addEventListener('resize', resize)
  resize()

  let last = performance.now(),
    elapsed = 0,
    nextDraw = 0
  function frame(now: number) {
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000))
    last = now
    if (!controls.paused) {
      const previousScale = rate.scale
      const fps = rate.record(now)
      if (fps !== undefined) controls.showFrameRate(fps)
      if (previousScale !== rate.scale) film.resize(innerWidth, innerHeight, rate.scale)
      // Short simulation steps keep jumps and collisions independent of rendering speed.
      for (let remaining = dt; remaining > 1e-8; remaining -= 1 / 60) {
        const step = Math.min(remaining, 1 / 60)
        clock.update(step)
        player.update(step, controls.input(), wildlife.animals)
        wildlife.update(step, player.focus, !clock.daylight, player.mounted ? undefined : player.cat)
      }
      weather.update(dt)
      elapsed += dt
      view.update(player, dt, reducedMotion.matches ? 0 : player.trailEffect)
      dirty = true
    } else rate.reset()
    if (dirty) {
      const focus = player.focus
      rider.update(player, cat.update(player, elapsed), elapsed, weather.wind)
      fauna.update(wildlife.animals, focus, elapsed)
      land.update(focus.x, focus.z, elapsed, weather)
      sky.update(clock.hour, view.camera, focus, weather)
      if (!controls.paused)
        audio.update(player, sky.day, dt, { weather, animals: wildlife.animals, yaw: view.yaw })
      water.update(focus, sky, elapsed, weather)
      atmosphere.update(player, sky.day, elapsed, dt, weather)
      film.render(scene, view.camera, sky, elapsed, reducedMotion.matches ? 0 : player.trailEffect)
      dirty = false
    }
    if (now > nextDraw) {
      controls.draw(player, clock, view.yaw)
      nextDraw = now + 50
    }
    requestAnimationFrame(frame)
  }
  frame(last)
  loading.finish()
  enableInstallation()
}

void start().catch((error) => {
  loading.fail()
  console.error(error)
})
