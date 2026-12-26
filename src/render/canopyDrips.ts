import * as T from 'three'
import { smooth, type Point } from '../game/math.ts'
import { ground, waterDepth, seedAt } from '../game/terrain.ts'
import type { Weather } from '../game/weather.ts'

interface Tip extends Point {
  y: number
  phase: number
  period: number
  floor?: number
}

// Each streamed tile owns its tips. Only sample the landing surface for
// droplets close enough to be seen, once per tip while the tile is loaded.
export class Canopy {
  readonly tips: Tip[] = []
  add(x: number, y: number, z: number) {
    const seed = seedAt(Math.floor(x * 100), Math.floor(z * 100), 938) / 4294967296
    this.tips.push({ x, y, z, phase: seed * 11, period: 1.75 + 2.6 * seed })
  }
}

export class CanopyDrips {
  private readonly drops = new T.InstancedMesh(
    new T.SphereGeometry(1, 6, 4),
    new T.MeshBasicMaterial({ transparent: true, opacity: 0.83, depthWrite: false }),
    256,
  )
  private readonly matrix = new T.Matrix4()

  constructor(scene: T.Scene) {
    // Narrow the trailing end and leave a bright glint on the lower bead.
    const p = this.drops.geometry.getAttribute('position')
    const tint = []
    for (let i = 0; i < p.count; i++) {
      const v = p.getY(i)
      const r = 1 - 0.63 * Math.max(0, v)
      p.setXYZ(i, p.getX(i) * r, v, p.getZ(i) * r)
      const highlight = v < -0.4 ? 1.55 : 0.78
      tint.push(0.85 * highlight, highlight, highlight)
    }
    this.drops.geometry.setAttribute('color', new T.Float32BufferAttribute(tint, 3))
    this.drops.material.vertexColors = true
    this.drops.name = 'Canopy drips'
    this.drops.frustumCulled = this.drops.visible = false
    this.drops.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(this.drops)
  }

  update(
    tiles: Iterable<{ canopy: Canopy }>,
    x: number,
    z: number,
    t: number,
    day: number,
    weather: Weather,
  ) {
    const { drops, matrix } = this
    const amount = smooth(0.018, 0.73, weather.wet) * smooth(0.28, 0.012, weather.rain)
    drops.count = 0
    drops.visible = false
    if (!amount) return
    drops.material.color.setRGB(0.73, 0.95, 1.28).multiplyScalar(0.23 + 0.77 * day)
    for (const { canopy } of tiles) {
      for (const tip of canopy.tips) {
        const dx = tip.x - x,
          dz = tip.z - z
        const d2 = dx * dx + dz * dz
        if (d2 > 24 * 24 || drops.count >= drops.instanceMatrix.count - 2) continue
        // A bead gathers under the leaf, accelerates and breaks on impact.
        tip.floor ??= ground(tip.x, tip.z) + waterDepth(tip.x, tip.z)
        const height = tip.y - tip.floor
        if (height < 0.4) continue
        const flight = Math.sqrt(height / 4.91)
        const age = (t + tip.phase) % Math.max(tip.period, flight + 0.5)
        const fall = Math.max(0, age - 0.32)
        const impact = fall - flight
        if (impact > 0.18) continue
        const size =
          0.035 *
          smooth(576, 144, d2) *
          smooth(0, 0.27, age) *
          smooth(0, 0.48, amount - (0.5 * (tip.period - 1.75)) / 2.6)
        if (size < 0.002) continue
        const drift = 0.27 * weather.wind * fall * fall
        if (impact < 0) {
          matrix.makeScale(size, size * (1.13 + Math.min(2.6, fall * 3.85)), size)
          drops.setMatrixAt(
            drops.count++,
            matrix.setPosition(tip.x + drift, tip.y - 4.91 * fall * fall, tip.z - 0.28 * drift),
          )
        } else {
          const r = size * 0.81 * (1 - impact / 0.18)
          matrix.makeScale(r, 1.25 * r, r)
          for (let side = -1; side <= 1; side += 2)
            drops.setMatrixAt(
              drops.count++,
              matrix.setPosition(
                tip.x + drift + side * impact,
                tip.floor + 0.02 + impact * (1.75 - 9.5 * impact),
                tip.z - 0.28 * drift + impact * 0.3,
              ),
            )
        }
      }
    }
    drops.visible = drops.count > 0
    if (drops.visible) drops.instanceMatrix.needsUpdate = true
  }
}
