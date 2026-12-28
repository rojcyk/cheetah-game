import { PhotoStore, type Photograph } from './photos.ts'
import { PageTurn } from './pageTurn.ts'

const el = (id: string) => document.getElementById(id)!
const button = (id: string) => document.querySelector<HTMLButtonElement>('#' + id)!
const date = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', year: 'numeric' })

export class Journal {
  onPageTurn?: () => void
  private readonly leaf = new PageTurn()
  private readonly panel = el('journal')
  private readonly image = document.querySelector<HTMLImageElement>('#print img')!
  private readonly download = document.querySelector<HTMLAnchorElement>('#download-photo')!
  private readonly confirmation = document.querySelector<HTMLDialogElement>('#delete-confirm')!
  private readonly store: PhotoStore
  private url?: string
  private revision = 0
  private keys: IDBValidKey[] = []
  private index = 0
  private deleting = false
  private readonly close: () => void

  constructor(store: PhotoStore, close: () => void, takePhoto: () => void) {
    this.store = store
    this.close = close
    el('close-journal').onclick = () => this.back()
    el('first-photo').onclick = takePhoto
    el('previous-photo').onclick = () => this.turn(-1)
    el('next-photo').onclick = () => this.turn(1)
    el('delete-photo').onclick = () => {
      this.leaf.finish()
      this.confirmation.showModal()
    }
    el('keep-photo').onclick = () => this.confirmation.close()
    el('confirm-delete').onclick = () => void this.remove()

    const book = el('book')
    let start: PointerEvent | undefined
    let swiped = false
    el('print').onclick = (e) => {
      if (e.detail && swiped) return
      this.enlarge(!this.panel.classList.contains('enlarged'))
    }
    book.addEventListener('pointerdown', (e) => {
      swiped = false
      if (e.pointerType === 'touch') start = e
    })
    book.addEventListener('pointerup', (e) => {
      if (e.pointerId !== start?.pointerId) return
      const dx = e.clientX - start.clientX
      const dy = e.clientY - start.clientY
      start = undefined
      if (Math.abs(dx) > Math.max(44, Math.abs(dy) * 1.5)) {
        // Only suppress a synthetic click from this same gesture.
        swiped = true
        this.turn(dx < 0 ? 1 : -1)
      }
    })
  }

  private enlarge(large: boolean) {
    this.leaf.finish()
    this.panel.classList.toggle('enlarged', large)
    const label = large ? 'Back to journal' : 'View full photo'
    el('print').setAttribute('aria-label', label)
    el('print').title = label
    el('close-journal').setAttribute('aria-label', large ? label : 'Close journal')
  }

  private back() {
    if (this.panel.classList.contains('enlarged')) this.enlarge(false)
    else this.close()
  }

  key(e: KeyboardEvent) {
    // Let the browser handle Escape and keyboard activation inside the dialog.
    if (this.confirmation.open) return
    if (e.code === 'Escape' || e.code === 'KeyJ') this.back()
    if (e.code === 'ArrowLeft') this.turn(-1)
    if (e.code === 'ArrowRight') this.turn(1)
  }

  private clearImage() {
    this.image.removeAttribute('src')
    this.download.removeAttribute('href')
    if (this.url) URL.revokeObjectURL(this.url)
    this.url = undefined
  }

  hide() {
    this.revision++
    this.panel.hidden = true
    this.confirmation.close()
    this.enlarge(false)
    this.clearImage()
    this.keys = []
  }

  async open(saving?: Promise<void>) {
    const revision = ++this.revision
    this.panel.hidden = false
    this.panel.classList.add('loading')
    el('journal-error').hidden = true
    try {
      await saving
      const keys = await this.store.list()
      if (this.revision !== revision) return
      this.keys = keys
      await this.page(0)
    } catch {
      if (revision === this.revision)
        this.error('The journal could not open. Check storage access on this device.')
    }
  }

  private error(message: string) {
    el('journal-error').textContent = message
    el('journal-error').hidden = false
  }

  private turn(direction: number) {
    const index = this.index + direction
    if (this.deleting || this.keys[index] === undefined) return
    // Start audio in the key or touch gesture, before the next print decodes.
    if (this.url && !this.panel.classList.contains('enlarged')) this.onPageTurn?.()
    void this.page(index, true)
  }

  private async page(index: number, turning = false) {
    this.leaf.finish()
    const revision = ++this.revision
    const key = this.keys[index]
    const total = this.keys.length
    const forward = index > this.index
    this.index = index
    this.panel.classList.toggle('empty', !total)
    this.panel.classList.remove('loading')
    el('empty-book').hidden = !!total
    el('journal-bar').hidden = !total
    el('journal-error').hidden = true
    button('previous-photo').disabled = index === 0
    button('next-photo').disabled = index >= total - 1
    button('delete-photo').disabled = true
    if (key === undefined) {
      this.clearImage()
      this.enlarge(false)
      return
    }
    let pendingUrl: string | undefined
    try {
      const photo = await this.store.get(key)
      if (revision !== this.revision) return
      if (!photo) {
        this.error('This photo is missing. Reopen the journal to refresh it.')
        return
      }
      // Wait for the next print to be ready before lifting the current one.
      // The old image must stay available until its sheet has landed.
      const next = new Image()
      next.src = pendingUrl = URL.createObjectURL(photo.image)
      await next.decode()
      if (revision !== this.revision) return
      const previous = this.url
      const reveal = () => this.display(photo, next.src)
      const release = () => {
        if (previous) URL.revokeObjectURL(previous)
      }
      if (
        turning &&
        previous &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches &&
        !this.panel.classList.contains('enlarged')
      ) {
        this.leaf.play(el('book'), forward, reveal, release)
      } else {
        reveal()
        release()
      }
      pendingUrl = undefined
    } catch {
      if (revision === this.revision) this.error('This photo could not be opened.')
    } finally {
      if (pendingUrl) URL.revokeObjectURL(pendingUrl)
    }
  }

  private display(photo: Photograph, url: string) {
    const { subjects, time, place, weather, period, zoom, taken } = photo
    this.url = url
    const title = subjects.length ? subjects.join(' · ') : period
    el('photo-subjects').textContent = title
    el('photo-subjects').classList.toggle('many', title.length > 40)
    el('photo-place').textContent = place
    el('photo-time').textContent = [time, subjects.length ? period : '', weather]
      .filter(Boolean)
      .join('  ·  ')
    el('photo-date').textContent = date.format(taken)
    el('page-number').textContent = this.index + 1 + ' / ' + this.keys.length
    el('plate').textContent =
      'No. ' +
      String(this.keys.length - this.index).padStart(2, '0') +
      '   ·   ' +
      Number(zoom.toFixed(1)) +
      '×'
    this.image.src = this.download.href = this.url
    this.image.alt = title + ', ' + place
    this.download.download = 'Acacia-' + taken + '.jpg'
    button('delete-photo').disabled = false
  }

  private async remove() {
    const key = this.keys[this.index]
    if (key === undefined || !this.confirmation.open || this.deleting) return
    this.confirmation.close()
    this.deleting = true
    const revision = this.revision
    try {
      await this.store.remove(key)
      if (this.revision !== revision) return
      this.keys.splice(this.index, 1)
      await this.page(Math.max(0, Math.min(this.index, this.keys.length - 1)))
    } catch {
      if (this.revision === revision) this.error('The photo could not be deleted.')
    } finally {
      this.deleting = false
    }
  }
}
