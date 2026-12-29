import { catalogue, shopStock, slots, treasures, type Item, type Look, type Slot } from '../game/wardrobe.ts'
import { Portrait } from '../render/portrait.ts'
import type { RescueCounter } from './rescues.ts'

const el = (id: string) => document.getElementById(id)!
const button = (id: string) => document.querySelector<HTMLButtonElement>('#' + id)!
const labels = { hat: 'Hat', outfit: 'Outfit', skin: 'Cheetah' }
const heart = '<svg viewBox="0 0 100 100" aria-hidden="true"><use href="#i-heart"/></svg>'
const welcome = 'Try something on! Every animal you rescue earns you a heart.'

export class FittingRoom {
  groundItemsEnabled = true
  private rescues: RescueCounter
  private portrait?: Portrait
  private notice?: number
  private category: 'hat' | 'outfit' = 'hat'
  private previewLook!: Look
  private get selected() {
    const slot = this.category
    // Savanna finds can be worn even though they have no tile in Nia's shop.
    return catalogue[slot].find(({ id }) => id === this.previewLook[slot])!
  }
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

  private getPortrait() {
    this.portrait ??= new Portrait(
      document.querySelector<HTMLCanvasElement>('#portrait')!,
      this.rescues.wardrobe.look,
    )
    return this.portrait
  }

  prepareShop() {
    if (this.portrait) return
    const stock = new Image()
    stock.src = './shop.webp'
    void stock.decode().catch(() => {}) // The CSS background can retry on first use.
    try {
      return this.getPortrait().prepare()
    } catch (error) {
      // A phone can refuse a second WebGL context. Let gameplay start and retry on demand.
      console.warn('Could not prepare the fitting room during loading.', error)
    }
  }

  show(shop: boolean, canFindNia: boolean) {
    el('found').hidden = true
    el('wardrobe').classList.toggle('shopping', shop)
    el('wardrobe-title').textContent = shop ? 'Nia’s shop' : 'Wardrobe'
    el('close-wardrobe').setAttribute('aria-label', shop ? 'Close shop' : 'Close wardrobe')
    el('shop').hidden = !shop
    el('selectors').hidden = el('equipped').hidden = el('wardrobe-notes').hidden = shop
    el('find-nia').hidden = !canFindNia
    const { wardrobe } = this.rescues
    this.getPortrait().wear(wardrobe.look, true)
    if (shop) {
      // Keep both try-ons together for this visit. Only Wear or Buy changes the wardrobe.
      this.previewLook = { ...wardrobe.look }
      this.browse('hat')
    } else this.refresh()
  }

  hide() {
    this.portrait?.hide()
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
    if (!el('shop').hidden) return this.refreshShop()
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
    el('find-clue').textContent =
      clue && !this.groundItemsEnabled
        ? 'Ground items are disabled in Debug.'
        : (clue?.hint ?? `You found all ${treasures.length} hidden pieces!`)
    this.portrait!.wear(wardrobe.look)
  }

  private browse(category: 'hat' | 'outfit') {
    this.category = category
    for (const slot of ['hat', 'outfit'])
      el('shop-' + slot).setAttribute('aria-pressed', String(category === slot))
    const stock = shopStock(category)
    const grid = el('stock')
    grid.replaceChildren()
    for (const [index, item] of stock.entries()) {
      const tile = document.createElement('button')
      tile.dataset.id = item.id
      const art = document.createElement('span')
      art.className = 'stock-art'
      art.style.setProperty('--sample', `${index * 12.5}% ${category === 'hat' ? '0%' : '100%'}`)
      const name = document.createElement('span')
      name.textContent = item.name
      const price = document.createElement('b')
      tile.append(art, name, price)
      tile.onclick = () => {
        if (this.previewLook[category] === item.id) return
        this.previewLook = { ...this.previewLook, [category]: item.id }
        this.portrait!.wear(this.previewLook)
        this.refresh()
      }
      grid.append(tile)
    }
    this.refresh()
  }

  private refreshShop() {
    const { wardrobe, hearts } = this.rescues
    const item = this.selected
    const slot = this.category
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
