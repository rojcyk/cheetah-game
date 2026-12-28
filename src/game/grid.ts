import { cellKey } from './terrain.ts'

// Each layer owns a finite, square window of cells. Cells shared between
// frames keep their geometry or simulation state. A long jump rebuilds it.
export class Grid<T> {
  private center = ''
  private readonly cells = new Map<string, T>()
  private pending: { x: number; z: number; key: string }[] = []
  private radius: number
  private readonly create: (ix: number, iz: number) => T
  private readonly release: (cell: T) => void

  constructor(radius: number, create: (ix: number, iz: number) => T, release: (cell: T) => void) {
    this.radius = radius
    this.create = create
    this.release = release
  }

  update(ix: number, iz: number, budget = Infinity, radius = this.radius) {
    const center = cellKey(ix, iz)
    if (center !== this.center || radius !== this.radius) {
      // A longer view can expose the new ring immediately, even while
      // the game is paused. Retain all cells shared by both windows.
      if (radius > this.radius) budget = Infinity
      this.radius = radius
      this.center = center
      const keep = new Set<string>()
      this.pending = []
      for (let x = ix - radius; x <= ix + radius; x++)
        for (let z = iz - radius; z <= iz + radius; z++) {
          const key = cellKey(x, z)
          keep.add(key)
          if (!this.cells.has(key)) this.pending.push({ x, z, key })
        }
      for (const [key, value] of this.cells) {
        if (keep.has(key)) continue
        this.release(value)
        this.cells.delete(key)
      }
      if (!this.cells.has(center)) budget = Infinity
      else this.pending.sort((a, b) => Math.hypot(a.x - ix, a.z - iz) - Math.hypot(b.x - ix, b.z - iz))
    }
    while (budget-- > 0 && this.pending.length) {
      const { x, z, key } = this.pending.shift()!
      this.cells.set(key, this.create(x, z))
    }
  }
  clear() {
    for (const cell of this.cells.values()) this.release(cell)
    this.cells.clear()
    this.pending = []
    this.center = ''
  }
  get(ix: number, iz: number) {
    return this.cells.get(cellKey(ix, iz))
  }
  get size() {
    return this.cells.size
  }
  values() {
    return this.cells.values()
  }
}
