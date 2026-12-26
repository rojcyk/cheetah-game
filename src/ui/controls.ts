import type { Condition, Weather } from '../game/weather.ts'
import type { DayClock } from '../game/clock.ts'
import type { Input, Player } from '../game/player.ts'
import type { ChaseCamera } from '../render/camera.ts'
import type { Caves } from '../game/dungeon.ts'
import type { Wildlife } from '../game/wildlife.ts'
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
  private atlas: Atlas
  private readonly caves: Caves
  private action = false
  private keys = new Set<string>()
  private mount = false
  private jump = false
  private sprint = false
  private lastForwardTap = -Infinity
  private panel: Panel = null
  private readonly fps = element('fps')
  private stick = { x: 0, y: 0 }
  get paused() {
    return this.panel !== null
  }

  private readonly pauseAudio: (paused: boolean) => void
  private readonly weather: Weather
  constructor(
    view: ChaseCamera,
    clock: DayClock,
    weather: Weather,
    pauseAudio: (paused: boolean) => void,
    caves: Caves,
  ) {
    this.caves = caves
    this.atlas = new Atlas(caves)
    element('cave-action').onclick = () => {
      this.action = true
    }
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
      if (e.key === 'Enter' && !element('cave-action').hidden) {
        e.preventDefault()
        this.action = true
      }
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
      if (view.locked || e.pointerType === 'touch') return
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
    canvas.onlostpointercapture = (e) => {
      if (pointer?.id !== e.pointerId) return
      view.endOrbit()
      pointer = undefined
    }
    canvas.onwheel = (e) => {
      e.preventDefault()
      view.scroll(e.deltaY)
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
    element('jump-button').onclick = (event) => {
      // Assistive activation can fire a click without a preceding pointerdown.
      if (event.detail === 0) this.jump = true
    }
  }

  interact() {
    const pressed = this.action
    this.action = false
    return pressed
  }

  private clearKeys() {
    this.action = false
    this.keys.clear()
    this.lastForwardTap = -Infinity
  }

  private show(panel: Panel) {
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

  showFrameRate(fps: number) {
    if (!this.fps.hidden) this.fps.textContent = fps + ' FPS'
  }

  draw(player: Player, clock: DayClock, yaw: number, wildlife: Wildlife) {
    if (this.panel === 'pause') return
    if (this.panel === 'map') {
      this.atlas.update(player, yaw, true, wildlife)
      return
    }
    this.atlas.update(player, yaw, false, wildlife)
    const room = player.dungeon
    const patient = wildlife.healable(player)
    const prompt = patient ? 'Heal the ' + patient.herd.species : this.caves.prompt(player)
    const buttonText = element('cave-label')
    element('cave-action').hidden = !prompt
    if (prompt && buttonText.textContent !== prompt) {
      element('cave-action').classList.toggle('heal', !!patient)
      buttonText.textContent = prompt
    }
    const name = room ? 'Torchlight Hollow' : 'Acacia'
    if (element('map-name').textContent !== name) element('map-name').textContent = name
    const weather = element('weather')
    weather.hidden = !!room
    element('cave-status').hidden = !room
    if (room) {
      const rescue = room.animals[0]
      const text = room.freed ? (rescue ? 'Heading outside' : 'Rescued') : 'Find the ' + rescue!.herd.species
      if (element('cave-status').textContent !== text) element('cave-status').textContent = text
    }
    if (element('hud').hidden) return
    const title = player.mounted ? 'Dismount' : 'Mount'
    if (element('ride').textContent !== title) {
      element('ride').textContent = title
      const ride = element('ride-button')
      ride.setAttribute('aria-label', title)
      ride.dataset.mounted = String(player.mounted)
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
