import type { DayClock } from '../game/clock.ts'
import type { Player } from '../game/player.ts'
import { FieldCamera } from '../render/lens.ts'
import type { Subject } from '../render/subjects.ts'
import { Journal } from './journal.ts'
import { fieldNotes, PhotoStore } from './photos.ts'

const el = (id: string) => document.getElementById(id)!

function snapshot(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Cannot encode photo'))),
      'image/jpeg',
      0.94,
    )
  })
}

export class Photography {
  readonly lens = new FieldCamera()
  readonly journal: Journal
  private readonly store = new PhotoStore()
  private readonly pointers = new Map<number, PointerEvent>()
  private readonly shutter = document.querySelector<HTMLButtonElement>('#shutter')!
  private saving?: Promise<void>
  private queued = false
  get requested() {
    return this.queued
  }
  private hideNotice?: number
  private preview?: string
  private hudHidden = false
  private closeAfterShot = false

  constructor(showJournal: (open: boolean) => void) {
    this.journal = new Journal(
      this.store,
      () => showJournal(false),
      () => {
        showJournal(false)
        if (!this.lens.active) this.toggle()
      },
    )
    el('camera-button').onclick = el('close-camera').onclick = () => this.toggle()
    el('journal-button').onclick = () => showJournal(true)
    this.shutter.onclick = () => this.shoot()
    el('zoom-in').onclick = () => this.zoom(Math.SQRT2)
    el('zoom-out').onclick = () => this.zoom(1 / Math.SQRT2)
    el('centre-camera').onclick = () => this.lens.centre()
    el('viewfinder').addEventListener('click', (event) => {
      // Return Enter to the shutter after a pointer click on a zoom control.
      if (event.detail && this.lens.active && !el('hud').inert) el('world').focus()
    })
    this.gestures(el('aim'))
  }

  toggle() {
    if (this.queued) {
      this.closeAfterShot = true
      return
    }
    const active = (this.lens.active = !this.lens.active)
    const hud = el('hud')
    if (active) this.hudHidden = hud.hidden
    hud.hidden = !active && this.hudHidden
    hud.classList.toggle('photographing', active)
    el('viewfinder').hidden = !active
    this.pointers.clear()
    this.lens.centre()
    this.zoom(1 / this.lens.camera.zoom)
    el('world').focus()
  }

  private zoom(factor: number) {
    this.lens.magnify(factor)
    el('zoom-level').textContent = Number(this.lens.camera.zoom.toFixed(1)) + '×'
  }

  private gestures(aim: HTMLElement) {
    const points = this.pointers
    let start: PointerEvent | undefined
    const span = () => {
      const [a, b] = points.values()
      return Math.max(12, Math.hypot(a!.clientX - b!.clientX, a!.clientY - b!.clientY))
    }
    aim.onpointerdown = (e) => {
      aim.setPointerCapture(e.pointerId)
      points.set(e.pointerId, e)
      start = points.size === 1 && e.pointerType === 'mouse' && e.button === 0 ? e : undefined
      el('world').focus()
    }
    aim.onpointermove = (e) => {
      const prev = points.get(e.pointerId)
      if (!prev) return
      const old = points.size === 2 ? span() : 0
      points.set(e.pointerId, e)
      if (points.size === 2) this.zoom(span() / old)
      else if (points.size === 1) {
        if (start && Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) > 4) start = undefined
        this.lens.pan(e.clientX - prev.clientX, e.clientY - prev.clientY, aim.clientHeight)
      }
    }
    aim.onpointerup = (e) => {
      if (start?.pointerId === e.pointerId && points.size === 1) this.shoot()
      start = undefined
      points.delete(e.pointerId)
    }
    aim.onlostpointercapture = (e) => points.delete(e.pointerId)
    aim.onwheel = (e) => {
      e.preventDefault()
      this.zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.09 : 0.0025)))
    }
    aim.oncontextmenu = (e) => e.preventDefault()
  }

  key(e: KeyboardEvent) {
    if (e.key === 'Enter') {
      if (!(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        this.shoot()
      }
      return true
    } else if (e.key === '+' || e.key === '=') this.zoom(Math.SQRT2)
    else if (e.key === '-') this.zoom(1 / Math.SQRT2)
    else if (e.code === 'Space') return e.target instanceof HTMLButtonElement
    else return ['KeyH', 'KeyM', 'KeyZ', 'KeyC', 'KeyF'].includes(e.code)
    return true
  }

  private shoot() {
    if (this.lens.active && !this.saving) this.queued = true
  }

  showJournal() {
    void this.journal.open(this.saving)
  }

  private notice(message: string, image?: Blob) {
    const status = el('photo-status')
    const thumb = status.querySelector('img')!
    window.clearTimeout(this.hideNotice)
    thumb.hidden = !image
    if (this.preview) URL.revokeObjectURL(this.preview)
    if (image) thumb.src = this.preview = URL.createObjectURL(image)
    status.querySelector('span')!.textContent = message
    status.hidden = false
    this.hideNotice = window.setTimeout(
      () => {
        status.hidden = true
        thumb.removeAttribute('src')
        if (this.preview) URL.revokeObjectURL(this.preview)
        this.preview = undefined
      },
      image ? 1800 : 4800,
    )
  }

  // Snapshot synchronously after the frame is drawn, before the browser
  // discards the WebGL back buffer. Encoding and saving may finish later.
  expose(canvas: HTMLCanvasElement, player: Player, clock: DayClock, weather: string, subjects: Subject[]) {
    if (!this.queued) return
    this.queued = false
    this.shutter.disabled = true
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      el('shutter-blink').animate([{ opacity: 0.68 }, { opacity: 0 }], { duration: 168 })
    const notes = fieldNotes(player, clock, weather)
    const zoom = this.lens.camera.zoom
    this.saving = snapshot(canvas)
      .then(async (image) => {
        await this.store.save({ ...notes, zoom, subjects, image })
        this.notice('Saved to journal', image)
      })
      .catch(() => this.notice('Photo not saved. Check free space and storage access.'))
      .finally(() => {
        this.shutter.disabled = false
        this.saving = undefined
      })
    if (this.closeAfterShot) {
      this.closeAfterShot = false
      this.toggle()
    }
  }
}
