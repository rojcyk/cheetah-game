import { Vector3, type PerspectiveCamera } from 'three'
import type { Merchant } from '../game/merchant.ts'
import type { Player } from '../game/player.ts'
import type { Animal } from '../game/wildlife.ts'

const campIcons = {
  'Set up camp': 'pitch',
  'Find open ground': 'blocked',
  'Sit by fire': 'fire',
  'Stand up': 'walk',
} as const satisfies Record<NonNullable<Player['campAction']>, string>

type Icon =
  | (typeof campIcons)[keyof typeof campIcons]
  | 'ride'
  | 'enter'
  | 'exit'
  | 'sleep'
  | 'release'
  | 'confirm'
  | 'outside'
  | 'trade'
  | 'heal'
  | 'heart'
type Shortcut = 'E' | 'C' | 'Q' | 'Z' | 'F'

// The visible badge, accessible shortcut and keyboard handler share one binding.
class Action {
  readonly button = document.createElement('button')
  private readonly art = document.createElementNS('http://www.w3.org/2000/svg', 'use')
  readonly key: Shortcut

  constructor(id: string, key: Shortcut, parent: HTMLElement, activate: () => void) {
    this.key = key
    const button = this.button
    button.type = 'button'
    button.id = id
    button.className = 'action'
    button.hidden = true
    button.setAttribute('aria-keyshortcuts', key)
    const picture = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    picture.setAttribute('viewBox', '0 0 100 100')
    picture.setAttribute('aria-hidden', 'true')
    picture.append(this.art)
    const badge = document.createElement('kbd')
    badge.textContent = key
    badge.setAttribute('aria-hidden', 'true')
    button.append(picture, badge)
    button.onclick = activate
    parent.append(button)
  }

  show(icon: Icon, label: string) {
    const button = this.button
    if (button.dataset.icon !== icon) {
      this.art.setAttribute('href', '#i-' + icon)
      button.dataset.icon = icon
    }
    if (button.ariaLabel !== label) {
      button.setAttribute('aria-label', label)
      button.title = label + ' (' + this.key + ')'
    }
    if (button.hidden) button.hidden = false
  }

  hide() {
    if (!this.button.hidden) this.button.hidden = true
  }
}

export interface ActionHandlers {
  mount(): void
  camp(): void
  tent(): void
  sleep(): void
  interact(): void
  release(): void
}

export class Actions {
  private readonly ride: Action
  private readonly camp: Action
  private readonly tent: Action
  private readonly sleep: Action
  private readonly free: Action
  private readonly exit: Action
  private readonly rescue: Action
  private readonly shortcuts: Action[]
  private readonly position = new Vector3()
  private pinX = NaN
  private pinY = NaN

  constructor(handlers: ActionHandlers) {
    const dock = document.getElementById('action-dock')!
    this.free = new Action('free-action', 'F', dock, handlers.release)
    this.exit = new Action('cave-action', 'Q', dock, handlers.interact)
    this.tent = new Action('tent-action', 'Q', dock, handlers.tent)
    this.sleep = new Action('sleep-action', 'Z', dock, handlers.sleep)
    this.camp = new Action('camp-action', 'C', dock, handlers.camp)
    this.ride = new Action('ride-button', 'E', dock, handlers.mount)
    this.rescue = new Action('rescue-action', 'Q', document.getElementById('hud')!, handlers.interact)
    this.shortcuts = [this.ride, this.camp, this.tent, this.sleep, this.free, this.exit, this.rescue]
  }

  press(letter: string) {
    for (const action of this.shortcuts) {
      if (letter === action.key && !action.button.hidden && !action.button.disabled) {
        action.button.click()
        return true
      }
    }
    return false
  }

  update(player: Player, companion: Animal | undefined, confirming: boolean) {
    // Keep the dock still during a jump without queuing a dismount on landing.
    const airborne = player.mounted && player.lift > 0
    if (this.ride.button.disabled !== airborne) this.ride.button.disabled = airborne
    if (!player.canMount && !airborne) this.ride.hide()
    else if (player.mounted) this.ride.show('walk', 'Dismount')
    else this.ride.show('ride', 'Mount')

    const camp = player.campAction
    if (camp) this.camp.show(campIcons[camp], camp)
    else this.camp.hide()
    const tent = player.tentAction
    if (tent) this.tent.show(player.inTent ? 'exit' : 'enter', tent)
    else this.tent.hide()
    if (player.inTent) this.sleep.show('sleep', 'Sleep until morning')
    else this.sleep.hide()

    if (!companion) this.free.hide()
    else if (confirming) this.free.show('confirm', 'Confirm release of ' + companion.herd.species)
    else this.free.show('release', 'Free ' + companion.herd.species)
  }

  // Follow the rendered camera every frame, independently of the slower clock and minimap refresh.
  track(
    player: Player,
    camera: PerspectiveCamera,
    patient: Animal | undefined,
    cavePrompt: string | undefined,
    height: number,
    merchant?: Merchant,
  ) {
    const room = player.dungeon
    const animal = room && cavePrompt && room.canFree(player.focus) ? room.animals[0] : patient
    if (cavePrompt && !animal) this.exit.show('outside', cavePrompt)
    else this.exit.hide()
    const trade = !animal && merchant?.canTalk(player) ? merchant : undefined
    const target = animal ?? trade
    if (!target) return this.rescue.hide()

    const { x, z } = target
    const point = this.position.set(x, player.elevation(x, z) + (trade ? 1.92 : height), z).project(camera)
    if (point.z < -1 || point.z > 1) {
      if (!trade) return this.rescue.hide()
      point.set(0, -0.54, 0)
    }
    if (!animal) this.rescue.show('trade', 'Talk to Nia')
    else this.rescue.show(room ? 'heart' : 'heal', cavePrompt ?? 'Heal the ' + animal.herd.species)
    const style = this.rescue.button.style
    // Measure against the HUD, which can be taller than Safari's viewport.
    // Ignore tiny movements as the camera settles.
    const pinX = Math.round((1 + point.x) * 1000) / 20
    const pinY = Math.round((1 - point.y) * 1000) / 20
    if (this.pinX !== pinX) {
      this.pinX = pinX
      style.setProperty('--pin-x', pinX + 'cqw')
    }
    if (this.pinY !== pinY) {
      this.pinY = pinY
      style.setProperty('--pin-y', pinY + 'cqh')
    }
  }
}
