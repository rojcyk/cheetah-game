// Treat a sheet as a series of connected strips. The tip leads the binding
// through the turn. Each strip keeps its length even at the tightest curl.
export function bendSheet(progress: number, width: number, count: number) {
  const phase = progress * Math.PI
  const lift = Math.sin(phase)
  const step = width / count
  const edges = [{ x: 0, y: 0, z: 0, shade: 0 }]
  let x = 0,
    z = 0
  for (let i = 0; i < count; i++) {
    const u = (i + 1) / count
    const angle = phase + 0.94 * lift * (2 * u - 1 - 1 / count)
    // Let the free edge arc up as it passes the spine.
    const y = -0.048 * width * lift * u * u
    const horizontal = Math.sqrt(step ** 2 - (y - edges[i]!.y) ** 2)
    x += horizontal * Math.cos(angle)
    z += horizontal * Math.sin(angle)
    const shade = lift * (0.08 + 0.26 * Math.sin(angle) ** 4)
    edges.push({ x, y, z, shade })
  }
  return edges
}

function div(name: string) {
  const node = document.createElement('div')
  node.className = name
  return node
}

// Keep the actual controls and accessible labels in the stationary book.
// Copies use the same layout, fonts and decoded image as the live page.
function copy(page: Element) {
  const clone = page.cloneNode(true) as HTMLElement
  clone.querySelector('#empty-book')?.remove()
  for (const child of clone.querySelectorAll('[id]')) child.removeAttribute('id')
  return clone
}

function slice(sheet: HTMLElement, face: HTMLElement, offset: number, width: number) {
  const strip = div('paper-strip')
  // A small bleed keeps adjacent edges joined on fractional device pixels.
  strip.style.width = width + 1 + 'px'
  const content = face.cloneNode(true) as HTMLElement
  content.style.left = -offset + 'px'
  const shade = div('page-shade')
  strip.append(content, shade)
  sheet.append(strip)
  return { strip, shade }
}

export class PageTurn {
  private cleanup?: () => void

  finish() {
    this.cleanup?.()
    this.cleanup = undefined
  }

  play(book: HTMLElement, forward: boolean, reveal: () => void, release: () => void) {
    this.finish()
    const notes = book.querySelector('.notes')!
    const print = book.querySelector('.print')!
    const left = notes.getBoundingClientRect()
    const right = print.getBoundingClientRect()
    const single = right.left < left.right - 1
    const width = left.width
    const layer = div('page-turn')
    layer.inert = true
    layer.setAttribute('aria-hidden', 'true')
    layer.style.setProperty('--leaf', width + 'px')

    const front = div('paper-face')
    const reverse = div('paper-face')
    // A spread has four visible surfaces during a turn. In portrait the
    // left page is offscreen and the print and notes occupy one sheet.
    const takeFront = () => {
      if (single) front.append(copy(notes))
      front.append(copy(print))
    }
    if (forward) takeFront()
    else if (!single) reverse.append(copy(notes))
    if (!single) {
      const base = div(forward ? 'under-page' : 'under-page right')
      base.append(copy(forward ? notes : print))
      layer.append(base)
    }
    reveal()
    if (!forward) takeFront()
    else if (!single) reverse.append(copy(notes))

    const sheet = div('turning-sheet')
    const shadow = div('cast-shadow')
    sheet.append(shadow)
    const count = 16
    const step = width / count
    const strips = Array.from({ length: count }, (_, i) => ({
      front: slice(sheet, front, i * step, step),
      reverse: slice(sheet, reverse, width - (i + 1) * step, step),
    }))
    layer.append(sheet)
    book.append(layer)

    const draw = (t: number) => {
      // In portrait, stop when the last part of the curl clears the left edge.
      const progress = single ? t * 0.74 : t
      const edges = bendSheet(progress, width, count)
      for (const [i, pair] of strips.entries()) {
        const a = edges[i]!,
          b = edges[i + 1]!
        // Each face starts at its own left edge. CSS perspective and
        // backface culling select the visible side of the curved sheet.
        const dx = (b.x - a.x) / step,
          dy = (b.y - a.y) / step,
          dz = (b.z - a.z) / step
        pair.front.strip.style.transform = `matrix3d(${dx},${dy},${dz},0,0,1,0,0,${-dz},0,${dx},0,${a.x},${a.y},${a.z},1)`
        pair.reverse.strip.style.transform = `matrix3d(${-dx},${-dy},${-dz},0,0,1,0,0,${dz},0,${-dx},0,${b.x},${b.y},${b.z},1)`
        const shade = `rgba(65,32,8,${a.shade}),rgba(65,32,8,${b.shade})`
        pair.front.shade.style.backgroundImage = `linear-gradient(to right,${shade})`
        pair.reverse.shade.style.backgroundImage = `linear-gradient(to left,${shade})`
      }
      const tip = edges[count]!
      const extent = tip.x + tip.z * 0.14
      shadow.style.left = Math.min(0, extent) - 0.12 * tip.z + 'px'
      shadow.style.width = Math.abs(extent) + 0.24 * tip.z + 'px'
      shadow.style.opacity = String(0.35 * Math.sin(t * Math.PI) ** 0.65)
    }
    let frame = 0
    let start: number | undefined
    const tick = (now: number) => {
      start ??= now
      const t = Math.min(1, (now - start) / (single ? 520 : 690))
      if (t === 1) return this.finish()
      const eased = t * t * (3 - 2 * t)
      draw(forward ? eased : 1 - eased)
      frame = requestAnimationFrame(tick)
    }
    const resize = () => this.finish()
    this.cleanup = () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      layer.remove()
      release()
    }
    window.addEventListener('resize', resize)
    draw(forward ? 0 : 1)
    frame = requestAnimationFrame(tick)
  }
}
