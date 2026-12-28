import { catalogue, slots, treasures, type Item, type Slot } from '../game/wardrobe.ts'
import { Portrait } from '../render/portrait.ts'
import type { RescueCounter } from './rescues.ts'

const el = (id: string) => document.getElementById(id)!
const button = (id: string) => document.querySelector<HTMLButtonElement>('#' + id)!
const labels = { hat: 'Hat', outfit: 'Outfit', skin: 'Cheetah' }
const heart = '<svg viewBox="0 0 100 100" aria-hidden="true"><use href="#i-heart"/></svg>'
const welcome = 'Try something on! Every animal you rescue earns you a heart.'
type Stock = (typeof catalogue)['hat' | 'outfit'][number]

export class FittingRoom {
  private rescues: RescueCounter
  private portrait?: Portrait
  private notice?: number
  private category: 'hat' | 'outfit' = 'hat'
  private selected: Stock = catalogue.hat[1]!
  private rows = slots.map((slot) => {
    const row = document.createElement('div')
    row.className = 'selector ' + slot
    row.setAttribute('role', 'group')
    row.setAttribute('aria-label', labels[slot])
    const name = document.createElement('div')
    el('equipped').append(name)
    const arrows = ([-1, 1] as const).map((step) => {
      const arrow = document.createElement('button')
      arrow.title = (step < 0 ? 'Previous ' : 'Next ') + labels[slot].toLowerCase()
      arrow.setAttribute('aria-label', arrow.title)
      arrow.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>'
      arrow.onclick = () => this.cycle(slot, step)
      row.append(arrow)
      return arrow
    })
    el('selectors').append(row)
    return { slot, name, arrows }
  })

  constructor(rescues: RescueCounter, open: () => void, close: () => void, track: () => void) {
    this.rescues = rescues
    el('character-button').onclick = el('found').onclick = open
    el('close-wardrobe').onclick = close
    el('find-nia').onclick = track
    el('shop-hat').onclick = () => this.browse('hat')
    el('shop-outfit').onclick = () => this.browse('outfit')
    el('buy').onclick = () => {
      const { id, name } = this.selected
      const { wardrobe } = rescues
      if (wardrobe.has(id)) {
        wardrobe.equip(id)
        rescues.saveWardrobe()
      } else if (!rescues.buy(id)) return
      this.refresh()
      el('greeting').textContent = name + ' suits you! You can change it anytime in your wardrobe.'
    }
  }

  found(item: Item) {
    this.rescues.saveWardrobe()
    el('found').querySelector('span')!.textContent = item.name + ' added to your wardrobe'
    el('found').hidden = false
    clearTimeout(this.notice)
    this.notice = window.setTimeout(() => {
      el('found').hidden = true
    }, 4800)
  }

  show(shop: boolean, inCave: boolean) {
    el('found').hidden = true
    el('wardrobe').classList.toggle('shopping', shop)
    el('wardrobe-title').textContent = shop ? 'Nia’s shop' : 'Wardrobe'
    el('close-wardrobe').setAttribute('aria-label', shop ? 'Close shop' : 'Close wardrobe')
    el('shop').hidden = !shop
    el('selectors').hidden = el('equipped').hidden = el('wardrobe-notes').hidden = shop
    el('find-nia').hidden = inCave
    const { wardrobe } = this.rescues
    this.portrait ??= new Portrait(document.querySelector<HTMLCanvasElement>('#portrait')!, wardrobe.look)
    this.portrait.wear(wardrobe.look, true)
    if (shop) {
      document.querySelector<HTMLImageElement>('#nia')!.src = this.portrait.sample('nia', 'hat')
      this.browse('hat')
    } else this.refresh()
  }

  draw() {
    this.portrait?.draw()
  }

  private cycle(slot: Slot, step: 1 | -1) {
    if (!this.rescues.wardrobe.cycle(slot, step)) return
    this.rescues.saveWardrobe()
    this.refresh()
  }

  private refresh() {
    const { wardrobe, hearts } = this.rescues
    el('balance').textContent = String(hearts)
    el('balance').setAttribute('aria-label', hearts + ' hearts')
    if (!el('shop').hidden) return this.preview(this.selected)
    for (const { slot, name, arrows } of this.rows) {
      const options = wardrobe.options(slot)
      const current = options.find(({ id }) => id === wardrobe.look[slot])!
      name.innerHTML =
        '<strong>' +
        labels[slot] +
        ' <b>' +
        options.length +
        ' / ' +
        catalogue[slot].length +
        '</b></strong><span>' +
        current.name +
        '</span>'
      for (const arrow of arrows) arrow.disabled = options.length < 2
    }
    const clue = treasures.find((site) => !wardrobe.has(site.id))
    el('find-clue').textContent = clue?.hint ?? 'You found all four hidden pieces!'
    this.portrait!.wear(wardrobe.look)
  }

  private browse(category: 'hat' | 'outfit') {
    this.category = category
    for (const slot of ['hat', 'outfit'])
      el('shop-' + slot).setAttribute('aria-pressed', String(category === slot))
    const stock = catalogue[category].filter(
      (item) => item.source === 'starter' || typeof item.source === 'number',
    )
    const grid = el('stock')
    grid.replaceChildren()
    const { wardrobe } = this.rescues
    for (const item of stock) {
      const tile = document.createElement('button')
      tile.dataset.id = item.id
      const art = new Image()
      art.alt = ''
      art.src = this.portrait!.sample(item.id, category)
      const name = document.createElement('span')
      name.textContent = item.name
      const price = document.createElement('b')
      tile.append(art, name, price)
      tile.onclick = () => this.preview(item)
      grid.append(tile)
    }
    this.selected = stock.find(({ id }) => !wardrobe.has(id)) ?? stock[0]!
    this.refresh()
  }

  private preview(item: Stock) {
    const { wardrobe, hearts } = this.rescues
    this.selected = item
    const slot = this.category
    this.portrait!.wear({ ...wardrobe.look, [slot]: item.id })
    el('greeting').textContent = welcome
    const tiles = el('stock').querySelectorAll('button')
    for (const tile of tiles) {
      const entry = catalogue[slot].find(({ id }) => id === tile.dataset.id)!
      tile.setAttribute('aria-pressed', String(item.id === entry.id))
      const price = tile.querySelector('b')!
      const state = entry.id === wardrobe.look[slot] ? 'Wearing' : wardrobe.has(entry.id) ? 'Owned' : ''
      price.innerHTML = state || heart + entry.source
      tile.setAttribute('aria-label', entry.name + ', ' + (state || entry.source + ' hearts'))
    }
    el('selected-item').textContent = item.name
    const buy = button('buy')
    const owned = wardrobe.has(item.id)
    const wearing = wardrobe.look[slot] === item.id
    const cost = typeof item.source === 'number' ? item.source : 0
    const short = cost - hearts
    buy.disabled = wearing || (!owned && short > 0)
    buy.innerHTML = wearing
      ? 'Wearing'
      : owned
        ? 'Wear'
        : short > 0
          ? 'Need ' + short + ' more ' + heart
          : 'Buy &amp; wear ' + heart + cost
    buy.setAttribute(
      'aria-label',
      wearing
        ? 'Wearing'
        : owned
          ? 'Wear ' + item.name
          : short > 0
            ? 'Need ' + short + ' more hearts'
            : 'Buy and wear ' + item.name + ' for ' + cost + ' hearts',
    )
  }
}
