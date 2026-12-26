import * as T from 'three'
import { smooth } from '../game/math.ts'
import { lakeRadius, type Lake } from '../game/terrain.ts'

// A single, reusable batch of expanding wavelets at the real contact
// points of muzzles and trunks. No marks on dry ground or above the water.
export class SipRipples {
  private readonly rings = new T.InstancedMesh(
    new T.RingGeometry(0.955, 1, 36).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
    12,
  )
  private readonly matrix = new T.Matrix4()
  private readonly color = new T.Color()
  private count = 0

  add(point: T.Vector3, lake: Lake, phase: number) {
    const { x, y, z } = point
    const contact = smooth(0.125, 0.038, y - lake.level)
    if (!contact || lakeRadius(lake, x, z) > 1) return
    for (let i = 0; i < 2 && this.count < this.rings.instanceMatrix.count; i++) {
      const age = (phase * 0.68 + i * 0.5) % 1
      const r = 0.1 + age * 0.89
      const wave = contact * smooth(0, 0.17, age) * smooth(1, 0.34, age)
      this.rings.setMatrixAt(this.count, this.matrix.makeScale(r, 1, r).setPosition(x, lake.level + 0.013, z))
      this.rings.setColorAt(this.count++, this.color.setRGB(0.56 * wave, 0.84 * wave, wave))
    }
  }

  flush(scene: T.Scene) {
    if (!this.count) {
      this.rings.removeFromParent()
      return
    }
    const rings = this.rings
    if (!rings.parent) scene.add(rings)
    rings.count = this.count
    rings.frustumCulled = false
    rings.instanceMatrix.needsUpdate = true
    rings.instanceColor!.needsUpdate = true
    this.count = 0
  }
}
