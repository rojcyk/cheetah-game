import { distance } from './math.ts'
import type { Player } from './player.ts'
import { ground } from './terrain.ts'

export const slots = ['hat', 'outfit', 'skin'] as const
export type Slot = (typeof slots)[number]

type Source = 'starter' | 'savanna' | 'achievement' | number
function item<const Id extends string>(id: Id, name: string, source: Source) {
  return { id, name, source }
}

// Keep IDs stable across changes to the display names and ordering.
export const catalogue = {
  hat: [
    item('rancher', 'Rancher', 'starter'),
    item('cap', 'River cap', 10),
    item('straw', 'Sun hat', 15),
    item('beret', 'Rose beret', 20),
    item('safari', 'Explorer', 25),
    item('plume', 'Kingfisher', 30),
    item('velvet', 'Star velvet', 40),
    item('crown', 'Sun crown', 50),
    item('bloom', 'Wildflower', 'savanna'),
    item('lynx', 'Lynx ears', 'savanna'),
  ],
  outfit: [
    item('trail', 'Trail rider', 'starter'),
    item('linen', 'River linen', 10),
    item('orchard', 'Orchard', 15),
    item('scout', 'Scout', 20),
    item('rose', 'Hibiscus', 25),
    item('lagoon', 'Lagoon', 30),
    item('starlight', 'Starlight', 40),
    item('royal', 'Sun queen', 50),
    item('clay', 'Red earth', 'savanna'),
    item('canopy', 'Canopy', 'savanna'),
  ],
  skin: [
    item('amber', 'Amber', 'starter'),
    item('frost', 'Silver mist', 'achievement'),
    item('dusk', 'Midnight', 'achievement'),
  ],
}
export type Look = { [K in Slot]: (typeof catalogue)[K][number]['id'] }
export type Item = (typeof catalogue)[Slot][number]
export type ItemId = Item['id']
const starter: Look = { hat: 'rancher', outfit: 'trail', skin: 'amber' }
const all = slots.flatMap((slot): Item[] => catalogue[slot])

export const treasures = [
  { id: 'lynx', x: 15.3, z: -21.7, hint: 'Search the rocks between the first cave and the lake.' },
  { id: 'bloom', x: -9, z: -33, hint: 'Follow the far shore of the first lake, near the palms.' },
  { id: 'canopy', x: 11, z: -52, hint: 'Look under the great baobab north of the lake.' },
  { id: 'clay', x: -71.6, z: -70.2, hint: 'Climb the striped mesa northwest of the lake.' },
] as const satisfies readonly { id: ItemId; x: number; z: number; hint: string }[]

export class Wardrobe {
  private owned = new Set<ItemId>(Object.values(starter))
  readonly look = { ...starter }
  private spent = 0

  constructor(record?: string | null) {
    if (!record) return
    try {
      const data = JSON.parse(record)
      if (!Array.isArray(data?.owned)) return
      if (Number.isSafeInteger(data.spent) && data.spent > 0) this.spent = data.spent
      for (const { id } of all) {
        if (!data.owned.includes(id)) continue
        this.owned.add(id)
      }
      for (const slot of slots) {
        const choice = this.options(slot).find((item) => item.id === data.look?.[slot])
        if (choice) this.equip(choice.id)
      }
    } catch {
      // Damaged wardrobe data never invalidates rescue credit.
    }
  }

  serialize() {
    // Ownership and spending are one record. The lifetime rescue counter
    // stays monotonic, including when a rescue animation is still flying.
    return JSON.stringify({ owned: [...this.owned], look: this.look, spent: this.spent })
  }

  balance(rescued: number) {
    return Math.max(0, rescued - this.spent)
  }

  resetHearts(rescued: number) {
    this.spent = rescued
  }

  has(id: ItemId) {
    return this.owned.has(id)
  }

  options(slot: Slot) {
    return catalogue[slot].filter(({ id }) => this.has(id))
  }

  equip(id: ItemId) {
    if (!this.has(id)) return false
    const slot = slots.find((key) => catalogue[key].some((entry) => entry.id === id))
    if (!slot) return false
    Object.assign(this.look, { [slot]: id })
    return true
  }

  cycle(slot: Slot, step: 1 | -1) {
    const choices = this.options(slot)
    if (choices.length < 2) return false
    const index = choices.findIndex(({ id }) => id === this.look[slot])
    return this.equip(choices[(index + step + choices.length) % choices.length]!.id)
  }

  buy(id: ItemId, rescued: number) {
    const price = all.find((entry) => entry.id === id)?.source
    if (this.has(id) || typeof price !== 'number' || !(price <= this.balance(rescued))) return false
    this.owned.add(id)
    this.spent += price
    return this.equip(id)
  }

  collect(player: Player) {
    if (player.dungeon || player.hopping || player.lift || player.sitting) return
    for (const site of treasures) {
      if (this.has(site.id) || distance(player.focus, site) > 1.65) continue
      const { x, z } = player.focus
      if (Math.abs(ground(x, z) - ground(site.x, site.z)) > 1) continue
      this.owned.add(site.id)
      return all.find((entry) => entry.id === site.id)!
    }
  }
}
