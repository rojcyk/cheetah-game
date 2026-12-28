import { Wardrobe, type ItemId } from '../game/wardrobe.ts'
import { cell } from '../game/terrain.ts'
import { patients, type Animal, type SavedCompanion } from '../game/wildlife.ts'
import { rescueTiming, type HeartTarget, type Rescue } from '../render/rescueHeart.ts'

const key = 'acacia.rescues'
const wardrobeKey = 'acacia.wardrobe'
const companionKey = 'acacia.companion'

export function readCompanion(): SavedCompanion | undefined {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(companionKey) ?? 'null')
    if (!saved || typeof saved !== 'object') return
    const { species, male, ix, iz } = saved as Partial<SavedCompanion>
    if (
      species &&
      patients.includes(species) &&
      typeof male === 'boolean' &&
      typeof ix === 'number' &&
      Number.isSafeInteger(ix) &&
      typeof iz === 'number' &&
      Number.isSafeInteger(iz)
    )
      return { species, male, ix, iz }
  } catch {
    // Missing or damaged companion data does not affect the rescue total.
  }
}

export function saveCompanion(animal: Animal) {
  const species = patients.find((kind) => kind === animal.herd.species)
  if (!species) return
  const record: SavedCompanion = {
    species,
    male: animal.male,
    ix: cell(animal.herd.x),
    iz: cell(animal.herd.z),
  }
  try {
    localStorage.setItem(companionKey, JSON.stringify(record))
  } catch {
    // The animal can still follow for this session when storage is disabled.
  }
}

export function clearCompanion() {
  try {
    localStorage.removeItem(companionKey)
  } catch {
    // Releasing the animal still works for the rest of this session.
  }
}

function readTotal() {
  try {
    const saved = Number(localStorage.getItem(key))
    if (Number.isSafeInteger(saved) && saved >= 0) return saved
  } catch {
    // Storage can be blocked even in a browser with a localStorage API.
  }
  return 0
}

function readWardrobe() {
  try {
    return new Wardrobe(localStorage.getItem(wardrobeKey))
  } catch {
    return new Wardrobe()
  }
}

export class RescueCounter {
  readonly wardrobe = readWardrobe()

  get hearts() {
    return this.wardrobe.balance(this.total)
  }

  saveWardrobe() {
    try {
      localStorage.setItem(wardrobeKey, this.wardrobe.serialize())
    } catch {
      // As with rescue credit, purchases and finds still work for this session.
    }
  }

  private saveBalance() {
    this.saveWardrobe()
    this.count.textContent = String(this.hearts)
  }

  addHearts() {
    this.wardrobe.addHearts()
    this.saveBalance()
  }

  resetHearts() {
    this.wardrobe.resetHearts(this.total)
    this.pending = false
    this.saveBalance()
  }

  buy(id: ItemId) {
    if (!this.wardrobe.buy(id, this.total)) return false
    this.saveBalance()
    return true
  }

  private total = readTotal()
  private pending = false
  private readonly icon = document.getElementById('rescue-icon')!
  private readonly count = document.getElementById('rescue-count')!
  private readonly target = { x: 0, y: 0 }
  private readonly canvas: HTMLCanvasElement

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.count.textContent = String(this.hearts)
  }

  // Commit on the rescue event, independently of animation, pause or HUD visibility.
  credit() {
    this.total = Math.max(readTotal(), this.total) + 1
    this.pending = true
    try {
      localStorage.setItem(key, String(this.total))
    } catch {
      // Keep session progress if the browser is out of space.
    }
  }

  update(rescue: Rescue | undefined, reducedMotion: boolean): HeartTarget | undefined {
    const age = rescue?.rescueAge ?? 0
    const flying = !reducedMotion && age >= rescueTiming.dissolve && age < rescueTiming.end
    // Read the live icon only during flight. Its location can change with
    // safe areas, orientation, the FPS switch and the cave objective.
    const icon = flying ? this.icon.getBoundingClientRect() : undefined
    if (this.pending && (age === 0 || reducedMotion || age >= rescueTiming.collect)) {
      this.count.textContent = String(this.hearts)
      this.pending = false
      if (icon?.width) {
        this.icon.animate(
          [
            { transform: 'scale(1)' },
            { transform: 'scale(1.6)', filter: 'drop-shadow(0 0 6px #ff5cae) brightness(1.6)', offset: 0.31 },
            { transform: 'scale(1)' },
          ],
          { duration: 540, easing: 'ease-out' },
        )
      }
    }
    if (!icon?.width) return
    const rect = this.canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    this.target.x = (2 * (icon.left + icon.width / 2 - rect.left)) / rect.width - 1
    this.target.y = 1 - (2 * (icon.top + icon.height / 2 - rect.top)) / rect.height
    return this.target
  }
}
