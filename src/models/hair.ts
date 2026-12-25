import { Bone, type Group } from 'three'
import { clamp, smooth } from '../game/math.ts'
import { matte, type Forms } from './forms.ts'
import { rig, weights } from './sculpt.ts'

// Each lock has a pinned root, a flexible middle and a lighter tip. Split
// the motion across three bones so a gust bends it without stretching it.
export class Hair {
  private readonly bones = [new Bone()]
  private readonly locks: { start: number; index: number; length: number }[] = []
  private previous = 0
  private height = 0
  private back = 0
  private side = 0
  private backSpeed = 0
  private sideSpeed = 0

  lock(start: number, x: number, z: number, length: number) {
    const index = this.bones.length
    this.locks.push({ start, index, length })
    const root = new Bone(),
      middle = new Bone(),
      end = new Bone()
    root.position.set(x, -0.085, z + 0.052)
    middle.position.set(0, -0.154, 0.038)
    end.position.set(0, -length * 0.68 + 0.239, 0.061)
    this.bones[0]!.add(root)
    root.add(middle)
    middle.add(end)
    this.bones.push(root, middle, end)
  }
  bind(forms: Forms, parent: Group) {
    let lock = -1
    const g = weights(forms.geometry(), (i, y) => {
      if (i === this.locks[lock + 1]?.start) lock++
      if (lock < 0) return [0]
      const { index, length } = this.locks[lock]!
      const d = -y
      if (d < 0.16) return [0, index, smooth(0.018, 0.16, d)]
      if (d < 0.31) return [index, index + 1, smooth(0.16, 0.31, d)]
      return [index + 1, index + 2, smooth(0.31, length * 0.87, d)]
    })
    rig(parent, g, matte, this.bones)
  }

  update(
    t: number,
    yaw: number,
    speed: number,
    steering: number,
    height: number,
    wind: number,
    stride: number,
  ) {
    const dt = clamp(t - this.previous, 0, 0.1)
    if (!dt) return
    const vertical = this.previous ? clamp((height - this.height) / dt, -7, 7) : 0
    this.height = height
    this.previous = t
    // Wind travels along the same world direction as the rain and grass.
    const sideWind = wind * (7 * Math.cos(yaw) + 2 * Math.sin(yaw))
    const tailWind = wind * (7 * Math.sin(yaw) - 2 * Math.cos(yaw))
    const run = smooth(0, 16, speed)
    const lift = clamp(0.045 + Math.atan((speed + tailWind) * 0.073) - vertical * 0.043, 0, 1.08)
    const sway = clamp(sideWind * 0.095 - steering * run * 0.53, -0.87, 0.87)
    for (let left = dt; left > 0; left -= 1 / 120) {
      const step = Math.min(left, 1 / 120)
      this.backSpeed += ((lift - this.back) * 134 - 14 * this.backSpeed) * step
      this.sideSpeed += ((sway - this.side) * 103 - 12 * this.sideSpeed) * step
      this.back += this.backSpeed * step
      this.side += this.sideSpeed * step
    }
    const force = 0.02 + 0.082 * wind + 0.084 * run
    for (const [i, { index }] of this.locks.entries()) {
      for (let j = 0; j < 3; j++) {
        const bone = this.bones[index + j]!
        const phase = i * 0.58 - j * 0.94
        const weight = j === 0 ? 0.42 : j === 1 ? 0.35 : 0.23
        const flutter = force * (0.23 + 0.4 * j)
        const wave = Math.sin(t * (3.4 + wind * 3 + run * 5) + phase)
        const bounce = Math.sin(stride - 0.8 * j + 0.18 * i) * run * 0.07
        bone.rotation.x = -weight * (this.back - j * 0.027 * this.backSpeed) + flutter * wave + bounce
        bone.rotation.z =
          weight * (this.side - j * 0.032 * this.sideSpeed) + flutter * Math.sin(t * 5.7 + phase)
      }
    }
  }
}
