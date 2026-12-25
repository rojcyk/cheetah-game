import type { Condition, Weather } from '../game/weather.ts'
import type { DayClock } from '../game/clock.ts'
import type { Input, Player } from '../game/player.ts'
import type { ChaseCamera } from '../render/camera.ts'
import { Atlas } from './map.ts'
import { visibilityControls } from './visibility.ts'

export const element = (id: string) => document.getElementById(id)!
const forecast: Record<Condition, string> = {
  breeze: 'Breeze',
  rain: 'Rain',
  storm: 'Storm',
  wind: 'Strong wind',
}
type Panel = 'map' | 'pause' | null
export class Controls {
  private atlas = new Atlas()
  private keys = new Set<string>()
  private mount = false
  private jump = false
  private sprint = false
  private lastForwardTap = -Infinity
  private panel: Panel = null
  private readonly fps = element('fps')
  private sampleStart?: number
  private frames = 0
  private stick = { x: 0, y: 0 }
  get paused() {
    return this.panel !== null
  }

  private readonly pauseAudio: (paused: boolean) => void
  private readonly weather: Weather
  constructor(view: ChaseCamera, clock: DayClock, weather: Weather, pauseAudio: (paused: boolean) => void) {
    this.weather = weather
    this.pauseAudio = pauseAudio
    visibilityControls(() => this.show('pause'))
    element('weather').onclick = () => weather.cycle()
    const skip = () => {
      clock.skip()
      this.show(null)
    }
    element('pause-button').onclick = () => this.show('pause')
    element('mini').onclick = element('map-button').onclick = () => this.show('map')
    element('resume').onclick = element('close-map').onclick = () => this.show(null)
    element('time-button').onclick = skip
    element('overlay').onclick = (e) => {
      if (e.target === element('overlay')) this.show(null)
    }
    const toggleSprint = () => {
      this.sprint = !this.sprint
      this.lastForwardTap = -Infinity
      element('run-button').classList.toggle('active', this.sprint)
      element('run-button').setAttribute('aria-pressed', String(this.sprint))
      element('run-hint').classList.toggle('active', this.sprint)
      element('run').textContent = this.sprint ? 'Sprint on' : 'Sprint'
    }
    element('run-button').onclick = toggleSprint
    window.addEventListener('keydown', (e) => {
      if (e.metaKey || e.altKey || e.ctrlKey || e.repeat) return
      if (e.code === 'Escape') {
        if (element('hud').hidden) element('hud').hidden = false
        else this.show(this.paused ? null : 'pause')
      }
      if (e.code === 'KeyM') this.show(this.panel === 'map' ? null : 'map')
      if (this.paused) return
      if (e.code === 'KeyT') skip()
      if (e.code === 'KeyR') weather.cycle()
      if (e.code === 'KeyH') element('hud').hidden = !element('hud').hidden
      if (e.code === 'Space') {
        e.preventDefault()
        this.jump = true
      }
      if (e.code === 'KeyE') this.mount = true
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') toggleSprint()
      if (e.code === 'KeyW') {
        if (e.timeStamp - this.lastForwardTap < 300) toggleSprint()
        else this.lastForwardTap = e.timeStamp
      }
      this.keys.add(e.code)
    })
    window.addEventListener('keyup', (e) => this.keys.delete(e.code))
    window.addEventListener('blur', () => this.clearKeys())
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && !this.paused) this.show('pause')
      else this.pauseAudio(this.paused)
    })
    const canvas = element('world')
    let pointer: { id: number; x: number; y: number } | undefined
    canvas.onpointerdown = (e) => {
      canvas.setPointerCapture(e.pointerId)
      view.startOrbit()
      pointer = { id: e.pointerId, x: e.clientX, y: e.clientY }
    }
    canvas.onpointermove = (e) => {
      if (pointer?.id !== e.pointerId) return
      view.orbit(e.clientX - pointer.x, e.clientY - pointer.y)
      pointer.x = e.clientX
      pointer.y = e.clientY
    }
    canvas.onlostpointercapture = () => {
      view.endOrbit()
      pointer = undefined
    }
    canvas.onwheel = (e) => {
      view.zoom += e.deltaY * 0.006
    }
    canvas.oncontextmenu = (e) => e.preventDefault()
    const stick = element('stick')
    const drag = (e: PointerEvent) => {
      if (!stick.hasPointerCapture(e.pointerId)) return
      const rect = stick.getBoundingClientRect()
      const x = e.clientX - rect.left - rect.width * 0.5,
        y = e.clientY - rect.top - rect.height * 0.5
      const d = Math.max(36, Math.hypot(x, y))
      this.stick = { x: x / d, y: y / d }
      stick.querySelector('div')!.style.transform = 'translate(' + (x / d) * 36 + 'px,' + (y / d) * 36 + 'px)'
    }
    stick.onpointerdown = (e) => {
      stick.setPointerCapture(e.pointerId)
      drag(e)
    }
    stick.onpointermove = drag
    stick.onlostpointercapture = () => {
      this.stick = { x: 0, y: 0 }
      stick.querySelector('div')!.style.transform = ''
    }
    element('ride-button').onclick = () => {
      this.mount = true
    }
    element('jump-button').onpointerdown = () => {
      this.jump = true
    }
  }

  private clearKeys() {
    this.keys.clear()
    this.lastForwardTap = -Infinity
  }

  private show(panel: Panel) {
    this.sampleStart = undefined
    this.clearKeys()
    this.jump = this.mount = false
    this.stick = { x: 0, y: 0 }
    this.panel = panel
    this.pauseAudio(this.paused)
    element('overlay').hidden = !panel
    element('map').hidden = panel !== 'map'
    element('pause').hidden = panel !== 'pause'
    if (panel) element(panel === 'map' ? 'close-map' : 'resume').focus()
    else element('world').focus()
  }

  input(): Input {
    const held = (a: string, b: string) => Number(this.keys.has(a) || this.keys.has(b))
    const input = {
      forward: held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown') - this.stick.y,
      right: held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft') + this.stick.x,
      sprint: this.sprint,
      jump: this.jump,
      mount: this.mount,
    }
    this.jump = this.mount = false
    return input
  }

  // Count rendered frames using wall time, independent of simulation substeps.
  recordFrame(now: number) {
    if (this.fps.hidden || this.paused) return
    if (this.sampleStart === undefined) {
      this.sampleStart = now
      this.frames = 0
      return
    }
    this.frames++
    const elapsed = now - this.sampleStart
    if (elapsed < 750) return
    this.fps.textContent = Math.round((1000 * this.frames) / elapsed) + ' FPS'
    this.sampleStart = now
    this.frames = 0
  }

  draw(player: Player, clock: DayClock, yaw: number) {
    if (this.panel === 'pause') return
    if (this.panel === 'map') {
      this.atlas.update(player, yaw, true)
      return
    }
    this.atlas.update(player, yaw, false)
    if (element('hud').hidden) return
    const title = player.mounted ? 'Dismount' : 'Mount'
    if (element('ride').textContent !== title) {
      element('ride').textContent = element('ride-button').textContent = title
      element('jump-hint').hidden = element('jump-button').hidden = !player.mounted
    }
    const button = element('weather')
    if (button.dataset.kind !== this.weather.kind) {
      button.dataset.kind = this.weather.kind
      element('forecast').textContent = forecast[this.weather.kind]
      button.setAttribute('aria-label', forecast[this.weather.kind] + '. Change weather')
    }
    if (element('clock').textContent !== clock.time) {
      element('clock').textContent = clock.time
      element('period').textContent = clock.period
      element('moon').toggleAttribute('hidden', clock.daylight)
      element('sun').toggleAttribute('hidden', !clock.daylight)
    }
  }
}
