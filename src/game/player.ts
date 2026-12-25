import { clamp, damp, distance, mix, smooth, turn, type Point } from './math.ts'
import { pathClearance, pathHeading } from './navigation.ts'
import { ground, move } from './terrain.ts'

export interface Actor extends Point {
  readonly clearance: number
  yaw: number
  speed: number
  stride: number
}
export interface Input {
  forward: number
  right: number
  sprint: boolean
  mount: boolean
  jump: boolean
}
export interface Pose extends Point {
  y: number
  yaw: number
}
const actor = (clearance: number): Actor => ({ x: 0, z: 0, speed: 0, stride: 0, yaw: -0.98, clearance })
const HOP_TIME = 0.49

// At high speed, lengthen the stride and limit the cadence to about three cycles per second.
function catCadence(speed: number) {
  return Math.min(3.2 * speed, 13 + 0.33 * speed)
}

export class Player {
  readonly girl = actor(0.29)
  readonly cat = actor(0.86)
  mounted = true
  private transition = 0
  private verticalSpeed = 0
  private velocity = 0
  steering = 0
  private readonly trail: Point[] = []
  private flank = -1
  lift = 0

  get focus() {
    return this.mounted ? this.cat : this.girl
  }
  get hopping() {
    return this.transition > 0
  }
  get seat() {
    const t = smooth(0, HOP_TIME, this.transition)
    return this.mounted ? 1 - t : t
  }
  get canMount() {
    return !this.hopping && !this.lift && distance(this.girl, this.cat) < 3.3
  }

  private syncRider() {
    const { x, z, speed, stride, yaw } = this.cat
    Object.assign(this.girl, { x, z, speed, stride, yaw })
  }

  private toggleMount() {
    if (!this.canMount) return
    if (this.mounted) {
      // Prefer the near side, but try the opposite flank when next to a tree or lake.
      for (const side of [1, -1]) {
        this.syncRider()
        move(this.girl, Math.cos(this.cat.yaw) * side * 1.12, -Math.sin(this.cat.yaw) * side * 1.12, 0)
        this.flank = -side
        if (distance(this.girl, this.cat) > 0.85) break
      }
    }
    this.trail.length = 0
    this.velocity = this.steering = this.girl.speed = this.cat.speed = 0
    this.mounted = !this.mounted
    this.transition = HOP_TIME
  }

  update(dt: number, input: Input) {
    if (input.mount) this.toggleMount()
    if (this.hopping) {
      this.transition = Math.max(0, this.transition - dt)
      return
    }
    if (this.mounted && input.jump && !this.lift) this.verticalSpeed = 7.5
    this.verticalSpeed -= 19 * dt
    this.lift = Math.max(0, this.lift + this.verticalSpeed * dt)
    if (!this.lift) this.verticalSpeed = 0

    const a = this.focus
    const throttle = clamp(input.forward, -1, 1)
    const forwardSpeed = this.mounted ? (input.sprint ? 15 : 5.2) : input.sprint ? 5.2 : 2.45
    const reverseSpeed = this.mounted ? 2.4 : 1.65
    const target = throttle * (throttle < 0 ? reverseSpeed : forwardSpeed)
    this.velocity = damp(this.velocity, target, this.lift ? 2 : 10, dt)
    a.speed = Math.abs(this.velocity)

    // Steering belongs to the actor. Camera lag and free look cannot change the path.
    this.steering = damp(this.steering, clamp(input.right, -1, 1), 16, dt)
    const turnRate = mix(2.85, 1.65, smooth(2.45, 15, a.speed))
    const turnStep = -this.steering * turnRate * (this.lift ? 0.4 : 1) * dt
    const heading = a.yaw + turnStep / 2
    a.yaw += turnStep
    move(
      a,
      -Math.sin(heading) * this.velocity * dt,
      -Math.cos(heading) * this.velocity * dt,
      this.lift,
      a.clearance,
    )
    const cadence = this.mounted ? catCadence(a.speed) : a.speed * mix(5.1, 3.7, smooth(2, 5, a.speed))
    a.stride += dt * Math.sign(this.velocity) * cadence
    if (this.mounted) this.syncRider()
    else this.follow(dt)
  }

  private follow(dt: number) {
    const { girl, cat, trail } = this
    // Leave the central sightline clear for the chase camera. Offset each
    // breadcrumb before resolving collisions so turns still follow the trail.
    const beside = { x: girl.x, z: girl.z }
    move(
      beside,
      Math.cos(girl.yaw) * this.flank * 1.17,
      -Math.sin(girl.yaw) * this.flank * 1.17,
      0,
      pathClearance(cat),
    )
    const last = trail.at(-1)
    if (!last || distance(beside, last) > 0.36) trail.push(beside)
    while (trail.length > 1 && distance(cat, trail[0]!) < 0.52) trail.shift()
    const target = trail[0] ?? beside
    const gap = distance(cat, girl)
    const desired = clamp((gap - 1.45) * 5.2, 0, 9)
    cat.speed = damp(cat.speed, desired, 9, dt)
    if (cat.speed > 0.06) {
      const yaw = pathHeading(cat, target)
      cat.yaw = turn(cat.yaw, yaw, 10, dt)
      const step = Math.min(distance(cat, target), cat.speed * dt)
      move(cat, -Math.sin(yaw) * step, -Math.cos(yaw) * step, 0, cat.clearance)
    }
    cat.stride += dt * catCadence(cat.speed)
    if (gap < 1.1) {
      const angle = Math.atan2(cat.x - girl.x, cat.z - girl.z)
      move(cat, Math.sin(angle) * (1.1 - gap), Math.cos(angle) * (1.1 - gap), 0, cat.clearance)
    }
    if (gap < 1.55 || trail.length > 24) trail.length = 0
  }

  riderPose(saddle: Pose): Pose {
    const { girl, seat } = this
    return {
      x: mix(girl.x, saddle.x, seat),
      z: mix(girl.z, saddle.z, seat),
      y: mix(ground(girl.x, girl.z), saddle.y, seat) + 0.43 * Math.sin(seat * Math.PI),
      yaw: girl.yaw + Math.atan2(Math.sin(saddle.yaw - girl.yaw), Math.cos(saddle.yaw - girl.yaw)) * seat,
    }
  }
}
