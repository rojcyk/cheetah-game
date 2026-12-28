import type { Condition, Weather } from '../game/weather.ts'
import type { DayClock } from '../game/clock.ts'
import type { Input, Player } from '../game/player.ts'
import type { ChaseCamera } from '../render/camera.ts'
import type { Caves } from '../game/dungeon.ts'
import type { Wildlife } from '../game/wildlife.ts'
import type { Merchant } from '../game/merchant.ts'
import type { RescueCounter } from './rescues.ts'
import { debugControls } from './reset.ts'
import { FittingRoom } from './wardrobe.ts'
import { Actions } from './actions.ts'
import actionIcons from './actions.svg?raw'
import { Atlas } from './map.ts'
import { Photography } from './photography.ts'
import { visibilityControls } from './visibility.ts'

export const element = (id: string) => document.getElementById(id)!

// Keep Enter and Space available to the game after a click or tap.
// Keyboard activation (detail === 0) keeps its place for Tab navigation.
function releasePointerFocus(event: MouseEvent) {
  if (!event.detail || !(event.target instanceof Element)) return
  const control = event.target.closest<HTMLElement>('button, a, input, label')
  if (control instanceof HTMLLabelElement) {
    // The label focuses its input after the click bubbles.
    requestAnimationFrame(() => control.control?.blur())
  } else control?.blur()
}

function settingsTabs() {
  const panel = element('pause')
  const body = element('settings-body')
  const tabs = Array.from(element('settings-tabs').querySelectorAll('button'))
  function select(active: HTMLElement) {
    for (const tab of tabs) {
      const selected = tab === active
      tab.tabIndex = selected ? 0 : -1
      tab.setAttribute('aria-selected', String(selected))
      element(tab.getAttribute('aria-controls')!).hidden = !selected
    }
    body.scrollTop = 0
  }
  for (const tab of tabs) tab.onclick = () => select(tab)
  panel.onkeydown = (event) => {
    const index = tabs.findIndex((tab) => tab.tabIndex === 0)
    if (event.target !== panel && event.target !== tabs[index]) return
    const { key } = event
    if (key === 'PageDown' || key === 'PageUp' || key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault()
      const step = key.startsWith('Page') ? body.clientHeight * 0.9 : 40
      body.scrollTop += key.endsWith('Down') ? step : -step
      return
    }
    let next: HTMLButtonElement
    if (key === 'Home') next = tabs[0]!
    else if (key === 'End') next = tabs[tabs.length - 1]!
    else if (key === 'ArrowLeft') next = tabs[(index + tabs.length - 1) % tabs.length]!
    else if (key === 'ArrowRight') next = tabs[(index + 1) % tabs.length]!
    else return
    event.preventDefault()
    select(next)
    // Arrow keys work immediately on opening, without putting a ring on the tab.
    if (event.target !== panel) next.focus()
  }
}

// Each 24 × 24 outline is a complete glyph. The weather changes the
// lower contour of the sun or crescent.
const forecast: Record<Condition, { label: string; day: string; night: string }> = {
  breeze: {
    label: 'Breeze',
    day: 'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12 1.5V4m0 16v2.5M1.5 12H4m16 0h2.5M4.6 4.6l1.8 1.8m11.2 11.2 1.8 1.8m0-14.8-1.8 1.8M6.4 17.6l-1.8 1.8',
    night: 'M10 2.5a9.6 9.6 0 1 0 11.5 11.6A9 9 0 0 1 10 2.5Z',
  },
  rain: {
    label: 'Rain',
    day: 'M5.5 14a6.6 6.6 0 1 1 13 0M12 1v2M4 4l1.6 1.6M20 4l-1.6 1.6M8 16l-2 4m7-3-2.5 5m7-6-2 4',
    night: 'M4 15A9.5 9.5 0 0 1 11 2a9 9 0 0 0 10.5 9.5 9 9 0 0 1-1.5 3.5M8 16l-2 4m7-3-2.5 5m7-6-2 4',
  },
  storm: {
    label: 'Storm',
    day: 'M5.5 15a7 7 0 1 1 13 0M12 1v2M4 4l1.6 1.6M20 4l-1.6 1.6M13 10l-4 6h6l-4 6',
    night: 'M5 16A9.5 9.5 0 0 1 11 2a9.5 9.5 0 0 0 10.5 9 9 9 0 0 1-3 5M12 11l-4 5.5h7l-4 5.5',
  },
  wind: {
    label: 'Strong wind',
    day: 'M18 9a2.5 2.5 0 1 1 2 4H4.5A5.25 5.25 0 1 1 14.5 10M9.5 1v2M2 4l1.5 1.5M17 4l-1.5 1.5M2 17.5h12a2.5 2.5 0 1 1-2 4',
    night: 'M19 11a8 8 0 0 1-8-9 9 9 0 0 0-6.5 12H20q2 0 2-2M2 18h12a2.5 2.5 0 1 1-2 4',
  },
}
type Panel = 'map' | 'pause' | 'journal' | 'wardrobe' | null
export class Controls {
  readonly photos = new Photography((open) => this.show(open ? 'journal' : null))
  private atlas: Atlas
  readonly actions: Actions
  readonly fitting: FittingRoom
  private indoors = false
  private readonly refreshHearts: () => void
  private action = false
  private keys = new Set<string>()
  private mount = false
  private jump = false
  private camp = false
  private tent = false
  private sleepRequested = false
  private readonly eyelids = element('eyelids')
  private free = false
  private confirmUntil = 0
  private sprint = false
  private lastForwardTap = -Infinity
  private panel: Panel = null
  private nextHudDraw = 0
  private readonly fps = element('fps')
  private stick = { x: 0, y: 0 }
  get paused() {
    return this.panel !== null
  }
  get weatherName() {
    return forecast[this.weather.kind].label
  }

  private readonly pauseAudio: (paused: boolean) => void
  private readonly weather: Weather
  constructor(
    view: ChaseCamera,
    clock: DayClock,
    weather: Weather,
    pauseAudio: (paused: boolean) => void,
    caves: Caves,
    merchant: Merchant,
    rescues: RescueCounter,
  ) {
    // Keep the symbols and their gradient fills in the same document for WebKit.
    element('hud').insertAdjacentHTML('beforebegin', actionIcons)
    this.atlas = new Atlas(caves, merchant)
    this.fitting = new FittingRoom(
      rescues,
      () => this.show('wardrobe'),
      () => this.show(null),
      () => {
        this.atlas.trackMerchant()
        this.show('map')
      },
    )
    this.actions = new Actions({
      mount: () => {
        this.mount = true
      },
      camp: () => {
        this.camp = true
      },
      tent: () => {
        this.tent = true
      },
      sleep: () => {
        if (!this.paused && !clock.sleeping) this.sleepRequested = true
      },
      interact: () => {
        this.action = true
      },
      release: () => {
        const now = performance.now()
        if (now < this.confirmUntil) {
          this.free = true
          this.confirmUntil = 0
        } else this.confirmUntil = now + 4000
      },
    })
    this.weather = weather
    this.pauseAudio = pauseAudio
    document.addEventListener('click', releasePointerFocus)
    settingsTabs()
    this.refreshHearts = debugControls(rescues, this.photos)
    visibilityControls(() => this.show('pause'))
    element('weather').onclick = () => weather.cycle()
    const skip = () => {
      clock.skip()
      this.show(null)
    }
    element('pause-button').onclick = () => this.show('pause')
    element('mini').onclick = () => this.show('map')
    for (const id of ['resume', 'close-pause', 'close-map']) element(id).onclick = () => this.show(null)
    element('time-button').onclick = skip
    element('weather-button').onclick = () => {
      weather.cycle()
      this.show(null)
    }
    element('overlay').onclick = (e) => {
      if (e.target === element('overlay')) this.show(null)
    }
    const sprint = element('run-button')
    const toggleSprint = () => {
      this.sprint = !this.sprint
      this.lastForwardTap = -Infinity
      sprint.setAttribute('aria-pressed', String(this.sprint))
    }
    sprint.onpointerdown = (event) => {
      // While one thumb steers, a second touch can arrive without a click.
      if (event.pointerType === 'touch' && !event.isPrimary) {
        event.preventDefault()
        toggleSprint()
      }
    }
    sprint.onclick = toggleSprint
    window.addEventListener('keydown', (e) => {
      if (e.metaKey || e.altKey || e.ctrlKey || e.repeat) return
      if (this.panel === 'wardrobe') {
        if (e.code === 'Escape' || e.code === 'KeyI') this.show(null)
        return
      }
      if (this.panel === 'journal') return this.photos.journal.key(e)
      if (!this.paused && !clock.sleeping) {
        if (e.code === 'KeyI' && !this.photos.lens.active) return this.show('wardrobe')
        if (e.code === 'KeyJ' && !this.photos.lens.active) return this.show('journal')
        if (e.code === 'KeyP' || (e.code === 'Escape' && this.photos.lens.active)) return this.photos.toggle()
        if (this.photos.lens.active && this.photos.key(e)) return
      }
      if (e.code === 'Escape') {
        if (element('hud').hidden) element('hud').hidden = false
        else this.show(this.paused ? null : 'pause')
      }
      if (clock.sleeping) return
      if (e.code === 'KeyM') this.show(this.panel === 'map' ? null : 'map')
      if (this.paused) return
      // Letter keys follow the printed keyboard layout, including QWERTZ and AZERTY.
      if (!this.photos.lens.active && this.actions.press(e.key.toUpperCase())) {
        e.preventDefault()
        return
      }
      if (e.code === 'KeyT') skip()
      if (e.code === 'KeyR') weather.cycle()
      if (e.code === 'KeyH') element('hud').hidden = !element('hud').hidden
      if (e.code === 'Space') {
        e.preventDefault()
        this.jump = true
      }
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
    const knob = element('stick-knob')
    const radius = 36
    const drag = (e: PointerEvent) => {
      if (!stick.hasPointerCapture(e.pointerId)) return
      const rect = stick.getBoundingClientRect()
      const x = e.clientX - rect.left - rect.width * 0.5,
        y = e.clientY - rect.top - rect.height * 0.5
      const d = Math.max(radius, Math.hypot(x, y))
      this.stick = { x: x / d, y: y / d }
      knob.style.transform = `translate(${this.stick.x * radius}px, ${this.stick.y * radius}px)`
    }
    stick.onpointerdown = (e) => {
      stick.setPointerCapture(e.pointerId)
      drag(e)
    }
    stick.onpointermove = drag
    stick.onlostpointercapture = () => {
      this.stick = { x: 0, y: 0 }
      knob.style.transform = ''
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

  releaseRequested() {
    const pressed = this.free
    this.free = false
    return pressed
  }

  private clearKeys() {
    this.action = this.camp = this.tent = this.free = this.sleepRequested = false
    this.confirmUntil = 0
    this.keys.clear()
    this.lastForwardTap = -Infinity
  }

  talk() {
    this.show('wardrobe', true)
  }

  private show(panel: Panel, shop = false) {
    if (this.panel === 'journal' && panel !== 'journal') this.photos.journal.hide()
    if (this.panel === 'wardrobe' && panel !== 'wardrobe') this.fitting.hide()
    this.clearKeys()
    this.jump = this.mount = false
    this.stick = { x: 0, y: 0 }
    this.panel = panel
    element('hud').inert = !!panel || !this.eyelids.hidden
    this.pauseAudio(this.paused)
    element('overlay').hidden = !panel
    element('map').hidden = panel !== 'map'
    if (panel === 'map') this.atlas.recenter()
    element('wardrobe').hidden = panel !== 'wardrobe'
    if (panel === 'wardrobe') this.fitting.show(shop, this.indoors)
    element('pause').hidden = panel !== 'pause'
    if (panel === 'journal') this.photos.showJournal()
    if (panel === 'pause') {
      this.refreshHearts()
      element('settings-body').scrollTop = 0
    }
    element(panel ?? 'world').focus({ preventScroll: true })
  }

  input(): Input {
    const held = (a: string, b: string) => Number(this.keys.has(a) || this.keys.has(b))
    const input = {
      forward: held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown') - this.stick.y,
      right: held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft') + this.stick.x,
      sprint: this.sprint,
      jump: this.jump,
      mount: this.mount,
      camp: this.camp,
      tent: this.tent,
    }
    this.jump = this.mount = this.camp = this.tent = false
    return input
  }

  showFrameRate(fps: number) {
    if (!this.fps.hidden) this.fps.textContent = fps + ' FPS'
  }

  updateSleep(player: Player, clock: DayClock) {
    if (this.sleepRequested) {
      this.clearKeys()
      if (player.inTent) clock.sleepUntilMorning()
    }
    const lids = this.eyelids
    const sleeping = clock.sleeping
    if (lids.hidden !== !sleeping) {
      lids.hidden = !sleeping
      element('hud').inert = sleeping
    }
    if (!sleeping) return
    const openness = clock.eyesOpen
    lids.classList.toggle('opening', openness > 0)
    if (openness > 0) {
      // Move the lids evenly through the centre, then clear the corners.
      lids.style.setProperty('--opening', openness * (68 + 72 * openness ** 3) + '%')
      lids.style.setProperty('--shade', String(1 - openness))
    }
  }

  draw(now: number, player: Player, clock: DayClock, yaw: number, wildlife: Wildlife) {
    this.indoors = !!player.dungeon
    if (this.panel === 'wardrobe') return this.fitting.draw()
    if (this.panel === 'map') {
      this.atlas.update(player, yaw, true, wildlife)
      return
    }
    if (this.paused || this.photos.lens.active) return
    // Sample navigation with the camera. Only the text and buttons can wait.
    this.atlas.update(player, yaw, false, wildlife)
    if (now <= this.nextHudDraw) return
    this.nextHudDraw = now + 50
    element('hud').classList.toggle('in-tent', player.inTent)
    const room = player.dungeon
    const companion = wildlife.releasable(player)
    if (!companion) this.confirmUntil = 0
    this.actions.update(player, companion, this.confirmUntil > performance.now())
    element('hud').classList.toggle('seated', player.sitting)
    element('hud').classList.toggle('mounted', player.mounted)
    const name = room ? 'Torchlight Hollow' : 'Acacia'
    if (element('map-name').textContent !== name) element('map-name').textContent = name
    element('cave-status').hidden = !room
    if (room) {
      const rescue = room.animals[0]
      const text = room.freed ? (rescue ? 'Heading outside' : 'Rescued') : 'Find the ' + rescue!.herd.species
      if (element('cave-status').textContent !== text) element('cave-status').textContent = text
    }
    if (element('hud').hidden) return
    const weather = element('weather')
    const phase = clock.daylight ? 'day' : 'night'
    const kind = room ? 'cave' : this.weather.kind
    if (weather.dataset.kind !== kind || weather.dataset.phase !== phase) {
      weather.dataset.kind = kind
      weather.dataset.phase = phase
      weather.querySelector('path')!.setAttribute('d', forecast[kind === 'cave' ? 'breeze' : kind][phase])
      weather.toggleAttribute('disabled', !!room)
      const light = clock.daylight ? 'Day' : 'Night'
      weather.setAttribute('aria-label', room ? light : `${light}, ${this.weatherName}. Change weather`)
      weather.title = room ? '' : 'Change weather (R)'
    }
    if (element('clock').textContent !== clock.time) element('clock').textContent = clock.time
  }
}
