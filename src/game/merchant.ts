import { strideLength } from './footsteps.ts'
import { distance, TAU, turn, type Point } from './math.ts'
import type { Actor, Player } from './player.ts'
import { trailX, trailZ } from './terrain.ts'

// Follow the dry stretch of the lake trail to its southern crossroads,
// then take the east road to the next waterhole and retrace the route.
const route: Point[] = []
for (let z = -100; z < 62; z++) route.push({ x: trailX(z, 0), z })
for (let x = -17; x <= 65; x++) route.push({ x, z: trailZ(x, 0) })

export class Merchant implements Actor {
  private index = 0
  private direction = 1
  x = route[this.index]!.x
  z = route[this.index]!.z
  yaw = Math.PI
  stride = 0
  speed = 0
  readonly clearance = 0.42
  waiting = false

  canTalk(player: Player) {
    return this.waiting && !player.dungeon && !player.sitting && !player.hopping && !player.lift
  }

  update(dt: number, player: Player) {
    const focus = player.focus
    this.waiting = !player.dungeon && distance(this, focus) <= (this.waiting ? 5.5 : 4.8)
    if (this.waiting) {
      this.speed = 0
      this.yaw = turn(this.yaw, Math.atan2(this.x - focus.x, this.z - focus.z), 7, dt)
      return
    }
    const target = route[this.index + this.direction]!
    const gap = distance(this, target)
    const step = Math.min(1.22 * dt, gap)
    this.speed = 1.22
    this.yaw = turn(this.yaw, Math.atan2(this.x - target.x, this.z - target.z), 9, dt)
    this.x += ((target.x - this.x) * step) / gap
    this.z += ((target.z - this.z) * step) / gap
    this.stride = (this.stride + (TAU * step) / strideLength(this.speed)) % TAU
    if (step === gap) {
      this.index += this.direction
      if (this.index === 0 || this.index === route.length - 1) this.direction *= -1
    }
  }
}
