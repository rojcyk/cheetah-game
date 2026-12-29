import * as T from 'three'
import { Atmosphere } from './render/atmosphere.ts'
import { Caves } from './game/dungeon.ts'
import { Cavern } from './render/cavern.ts'
import { DayClock } from './game/clock.ts'
import { distance, type Point } from './game/math.ts'
import { Merchant } from './game/merchant.ts'
import { Player, type Actor } from './game/player.ts'
import { ground } from './game/terrain.ts'
import { Weather } from './game/weather.ts'
import { Wildlife } from './game/wildlife.ts'
import { Fauna } from './models/animals.ts'
import { Cheetah } from './models/cheetah.ts'
import { Traveller } from './models/merchant.ts'
import { Rider } from './models/rider.ts'
import { ChaseCamera } from './render/camera.ts'
import { range, setViewDistance } from './render/fade.ts'
import { Film } from './render/film.ts'
import { FrameRate } from './render/frameRate.ts'
import { balanced, mobileBalanced, shadowSize } from './render/graphics.ts'
import { Land } from './render/land.ts'
import { rescueHeart } from './render/rescueHeart.ts'
import { Sky } from './render/sky.ts'
import { identify } from './render/subjects.ts'
import { makeTreasures } from './render/treasures.ts'
import { Pools } from './render/water.ts'
import { Controls } from './ui/controls.ts'
import { clearCompanion, readCompanion, RescueCounter, saveCompanion } from './ui/rescues.ts'
import { Soundscape } from './audio/soundscape.ts'
import { audioControls } from './ui/audio.ts'
import { fullscreenControls } from './ui/fullscreen.ts'
import { graphicsControls } from './ui/graphics.ts'
import { performanceToggle } from './ui/reset.ts'
import type { loading as loadingScreen } from './ui/loading.ts'

export async function start(loading: typeof loadingScreen) {
  await loading.stage(0.18)
  const canvas = document.querySelector<HTMLCanvasElement>('#world')!
  const film = new Film(canvas)
  const rate = new FrameRate()
  const scene = new T.Scene()
  const touch = matchMedia('(pointer: coarse)').matches
  const view = new ChaseCamera(touch ? 'locked' : 'orbit')
  const player = new Player()
  const clock = new DayClock()
  const weather = new Weather()
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const wildlife = new Wildlife(player.focus, readCompanion())
  const caves = new Caves()
  let cavern: Cavern | undefined
  const sky = new Sky(scene)
  const atmosphere = new Atmosphere(scene)
  await loading.stage(0.38)
  const land = new Land(scene, caves.cleared)
  const water = new Pools(scene)
  const fauna = new Fauna(scene)
  const fieldHeart = rescueHeart(scene, ground)
  const rescues = new RescueCounter(canvas)
  const { wardrobe } = rescues
  const nia = new Merchant()
  const nearMerchant: Actor[] = [nia]
  let traveller: Traveller | undefined
  let groundItems: ReturnType<typeof makeTreasures> | undefined
  let cat = new Cheetah(wardrobe.look.skin)
  identify(cat.root, 'cheetah')
  const rider = new Rider(wardrobe.look)
  scene.add(cat.root, rider.root)
  await loading.stage(0.56)
  const audio = new Soundscape()
  const controls = new Controls(view, clock, weather, audioControls(audio), caves, rescues)
  const { photos } = controls
  photos.journal.onPageTurn = () => audio.turnPage()
  const { lens } = photos
  fullscreenControls()
  let dirty = true
  // Keep the route position for comparisons, but release both versions
  // of the model and skip the simulation entirely while Nia is disabled.
  performanceToggle('nia', (enabled) => {
    if (enabled === !!traveller) return
    if (enabled) {
      traveller = new Traveller()
      scene.add(traveller.root)
    } else {
      traveller?.dispose()
      traveller = undefined
    }
    controls.atlas.setMerchant(enabled ? nia : undefined)
    dirty = true
  })
  performanceToggle('ground-items', (enabled) => {
    controls.fitting.groundItemsEnabled = enabled
    if (enabled) groundItems ??= makeTreasures(scene, wardrobe)
    else {
      groundItems?.dispose()
      groundItems = undefined
    }
    dirty = true
  })
  const finishShopPreview = touch && traveller ? controls.fitting.prepareShop() : undefined
  let width = 0,
    height = 0
  const defaults = touch ? mobileBalanced : balanced
  let graphics = defaults
  function applyScale() {
    sky.setShadows(shadowSize(graphics, rate.scale, touch))
    if (width && height) film.resize(width, height, rate.scale)
  }
  graphicsControls(
    (settings) => {
      graphics = settings
      rate.setAdaptive(settings.adaptive)
      setViewDistance(settings.viewDistance)
      film.setGraphics(settings)
      land.grassDensity = settings.grass / 100
      water.reflections = settings.reflections
      applyScale()
      dirty = true
    },
    defaults,
    film.antialiasLevels,
  )
  land.update(player.focus.x, player.focus.z, 0, weather)
  await loading.stage(0.84)
  // WebKit can report a shorter window than the installed app's canvas.
  // Keep the projection and adaptive resolution tied to the visible surface.
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h || (w === width && h === height)) return
    width = w
    height = h
    view.resize(width, height)
    film.resize(width, height, rate.scale)
    dirty = true
  }
  resize()
  new ResizeObserver(resize).observe(canvas)

  let last = performance.now(),
    elapsed = 0
  function frame(now: number) {
    const merchant = traveller ? nia : undefined
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000))
    last = now
    if (!controls.paused) {
      const previousScale = rate.scale
      const insideTent = player.inTent
      const fps = rate.record(now)
      if (fps !== undefined) controls.showFrameRate(fps)
      if (previousScale !== rate.scale) applyScale()
      // Short simulation steps keep jumps and collisions independent of rendering speed.
      for (let remaining = dt; remaining > 1e-8; remaining -= 1 / 60) {
        const step = Math.min(remaining, 1 / 60)
        clock.update(step)
        const room = player.dungeon
        const nearby = merchant && !room && distance(player.focus, merchant) < 10
        if (nearby) for (const animal of wildlife.animals) nearMerchant.push(animal)
        player.update(step, controls.input(), room?.animals ?? (nearby ? nearMerchant : wildlife.animals))
        if (nearby) nearMerchant.length = 1
        merchant?.update(step, player)
        const found = groundItems && wardrobe.collect(player)
        if (found) controls.fitting.found(found)
        if (controls.releaseRequested() && wildlife.freeCompanion(player)) clearCompanion()
        const interact = controls.interact()
        const rescued =
          caves.update(step, player, wildlife, interact) ??
          (interact && !room ? wildlife.heal(player) : undefined)
        if (interact && !rescued && !room && merchant?.canTalk(player)) {
          controls.talk()
          break
        }
        if (rescued) {
          if (rescued === wildlife.follower) saveCompanion(rescued)
          rescues.credit()
          void audio.rescue(rescued, player, view.yaw)
        }
        if (player.dungeon !== room) {
          view.arrive(player)
          const destination = player.dungeon ? (cavern ??= new Cavern()).scene : scene
          destination.add(cat.root, rider.root)
        }
        if (!player.dungeon)
          wildlife.update(
            step,
            player.focus,
            !clock.daylight,
            player.mounted ? undefined : player.cat,
            player.camp,
          )
      }
      controls.updateSleep(player, clock)
      weather.update(dt)
      elapsed += dt
      view.update(
        player,
        dt,
        reducedMotion.matches ? 0 : player.trailEffect,
        wildlife.follower,
        !reducedMotion.matches && merchant?.canTalk(player) ? merchant : undefined,
      )
      if (player.inTent !== insideTent && !reducedMotion.matches)
        canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360, easing: 'ease-out' })
      dirty = true
    } else rate.reset()
    if (dirty) {
      const focus = player.focus
      const room = player.dungeon
      const camera = lens.active ? lens.update(player, view.camera.aspect) : view.camera
      if (cat.skin !== wardrobe.look.skin) {
        cat = cat.withSkin(wardrobe.look.skin)
        identify(cat.root, 'cheetah')
      }
      rider.wear(wardrobe.look)
      rider.update(player, cat.update(player, elapsed), elapsed, room ? 0 : weather.wind)
      if (lens.active) rider.root.visible = false
      cat.root.visible = !lens.active || (!player.mounted && !player.hopping)
      sky.update(clock.hour, camera, focus, weather, elapsed)
      const target = rescues.update(room ?? wildlife, reducedMotion.matches)
      const patient = player.sitting || lens.active ? undefined : wildlife.healable(player)
      let takeoff: Point | undefined
      if (room && cavern) {
        cavern.update(room, player, elapsed, sky.day * (1 - 0.6 * weather.rain), camera, target)
        film.render(cavern.scene, camera, undefined, elapsed, 0, lens.active)
      } else {
        if (traveller) {
          const gap = distance(focus, nia)
          traveller.root.visible = gap < range.wildlife.y
          if (traveller.root.visible) traveller.update(nia, elapsed, gap / camera.zoom)
        }
        groundItems?.update(focus, reducedMotion.matches ? 0 : elapsed, camera.zoom)
        fauna.update(wildlife.animals, focus, elapsed)
        fieldHeart(wildlife, fauna, camera, target, lens.active || patient ? undefined : wildlife.patient)
        takeoff = land.update(focus.x, focus.z, elapsed, weather, player, sky.day, camera.zoom)
        water.update(focus, sky, elapsed, weather)
        atmosphere.update(player, sky.day, elapsed, controls.paused ? 0 : dt, weather)
        film.render(scene, camera, sky, elapsed, reducedMotion.matches ? 0 : player.trailEffect, lens.active)
      }
      if (!lens.active && !controls.paused) {
        const captive = room?.animals[0]
        const height = captive && cavern ? cavern.fauna.standingHeight(captive) + 0.18 : 1.25
        controls.actions.track(player, camera, patient, caves.prompt(player), height, merchant)
      }
      if (lens.active && photos.requested) {
        audio.shutter()
        photos.expose(
          canvas,
          player,
          clock,
          controls.weatherName,
          film.identify(room && cavern ? cavern.scene : scene, camera),
        )
      }
      if (!controls.paused)
        audio.update(player, sky.day, dt, {
          takeoff,
          weather,
          animals: room?.animals ?? wildlife.animals,
          yaw: lens.active ? lens.yaw : view.yaw,
        })
      dirty = false
    }
    controls.draw(now, player, clock, view.yaw, wildlife)
    requestAnimationFrame(frame)
  }
  frame(last)
  finishShopPreview?.()
  loading.finish()
}
