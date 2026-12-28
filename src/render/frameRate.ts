import { minimumScale } from './graphics.ts'

// Measure intervals between rendered frames, independent of simulation substeps.
// Respond to sustained pressure, never to a single slow region load. Recover
// detail more slowly so alternating light and heavy views don't keep resizing.
const scales = [1, 0.85, minimumScale] as const

export class FrameRate {
  private start?: number
  private frames = 0
  private slow = 0
  private fast = 0
  private level = 0
  private adaptive = true

  get scale() {
    return scales[this.level]!
  }

  setAdaptive(enabled: boolean) {
    if (this.adaptive === enabled) return
    this.adaptive = enabled
    this.level = 0
    this.reset()
  }

  reset() {
    this.start = undefined
    this.frames = this.slow = this.fast = 0
  }

  record(now: number): number | undefined {
    if (this.start === undefined) {
      this.start = now
      return
    }
    this.frames++
    const elapsed = now - this.start
    if (elapsed < 750) return
    const fps = (1000 * this.frames) / elapsed
    this.start = now
    this.frames = 0
    if (!this.adaptive) return Math.round(fps)
    this.slow = fps < 56 ? this.slow + 1 : 0
    this.fast = fps > 59 ? this.fast + 1 : 0
    if (this.slow >= 3 && this.level < scales.length - 1) {
      this.level++
      this.slow = 0
    } else if (this.fast >= 16 && this.level > 0) {
      this.level--
      this.fast = 0
    }
    return Math.round(fps)
  }
}
