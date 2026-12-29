import { distance } from './math.ts'
import type { Player } from './player.ts'
import { ground } from './terrain.ts'

export const slots = ['hat', 'outfit', 'skin'] as const
export type Slot = (typeof slots)[number]

type Source = 'starter' | 'savanna' | 'achievement' | number
function item<const Id extends string>(id: Id, name: string, source: Source) {
  return { id, name, source }
}

// One hat per unoccupied monument near home. The order also sets the route
// suggested by the wardrobe, but every summit is open from the start.
export const summitHats = [
  {
    id: 'lion',
    name: 'Lion cub',
    x: 83.1,
    z: -7.6,
    hint: 'Ride east from the starting clearing. Climb the taller of the twin spires.',
  },
  {
    id: 'elephant',
    name: 'Elephant',
    x: -71.6,
    z: -70.2,
    hint: 'Climb the striped mesa just northwest of the first lake.',
  },
  {
    id: 'giraffe',
    name: 'Giraffe',
    x: -67,
    z: -158.1,
    hint: 'Look west of the second lake on the north trail. Climb the taller spire.',
  },
  {
    id: 'zebra',
    name: 'Zebra',
    x: -72,
    z: -216.7,
    hint: 'From the spires west of the second lake, ride north to the striped mesa.',
  },
  {
    id: 'rhino',
    name: 'Rhino',
    x: 78,
    z: -232,
    hint: 'Between the second and third lakes north, climb the mesa east of the trail.',
  },
  {
    id: 'cheetah',
    name: 'Cheetah cub',
    x: -66,
    z: 200,
    hint: 'Ride south to the giant baobab, then climb the mesa to the southwest.',
  },
] as const
export type SummitHat = (typeof summitHats)[number]['id']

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
    item('stargazer', 'Stargazer', 'savanna'),
    item('gazelle', 'Gazelle', 'savanna'),
    item('lily', 'Water lily', 'savanna'),
    ...summitHats.map(({ id, name }) => item(id, name, 'savanna')),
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

export function shopStock(category: 'hat' | 'outfit') {
  return catalogue[category].filter((item) => item.source === 'starter' || typeof item.source === 'number')
}

export const treasures = [
  ...summitHats,
  {
    id: 'lynx',
    x: 17.2,
    z: -210.4,
    hint: 'Climb the rocks just north of the second lake on the north trail.',
  },
  { id: 'clay', x: 71.2, z: 217, hint: 'Climb the striped mesa southeast of the southern baobab.' },
  {
    id: 'bloom',
    x: 25,
    z: 292,
    hint: 'Ride south past the mesas. Look by the palms on the lake’s northeast shore.',
  },
  {
    id: 'canopy',
    x: -221,
    z: 150,
    hint: 'Find the giant baobab between the two lakes southwest of the clearing.',
  },
  {
    id: 'lily',
    x: 302,
    z: -115,
    hint: 'From the second lake on the north trail, ride two lakes east. Search the far bank.',
  },
  { id: 'gazelle', x: -364, z: -3, hint: 'Ride west past two more lakes. Look under the giant baobab.' },
  {
    id: 'stargazer',
    x: 68.9,
    z: -357.4,
    hint: 'Beyond the third lake north, climb the taller of the twin spires to the east.',
  },
] as const satisfies readonly { id: Look['hat' | 'outfit']; x: number; z: number; hint: string }[]

export class Wardrobe {
  private owned = new Set<ItemId>(Object.values(starter))
  readonly look = { ...starter }
  private spent = 0
  private bonus = 0

  constructor(record?: string | null) {
    if (!record) return
    try {
      const data = JSON.parse(record)
      if (!Array.isArray(data?.owned)) return
      if (Number.isSafeInteger(data.spent) && data.spent > 0) this.spent = data.spent
      if (Number.isSafeInteger(data.bonus) && data.bonus > 0) this.bonus = data.bonus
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
    return JSON.stringify({ owned: [...this.owned], look: this.look, spent: this.spent, bonus: this.bonus })
  }

  balance(rescued: number) {
    return Math.max(0, rescued + this.bonus - this.spent)
  }

  addHearts() {
    this.bonus += 50
  }

  resetHearts(rescued: number) {
    this.bonus = 0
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
    const { x, z } = player.focus
    for (const site of treasures) {
      if (Math.abs(x - site.x) > 1.65 || Math.abs(z - site.z) > 1.65) continue
      if (this.has(site.id) || distance(player.focus, site) > 1.65) continue
      if (Math.abs(ground(x, z) - ground(site.x, site.z)) > 1) continue
      this.owned.add(site.id)
      return all.find((entry) => entry.id === site.id)!
    }
  }
}
