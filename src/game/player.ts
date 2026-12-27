import { clamp, damp, distance, mix, smooth, TAU, turn, type Point } from './math.ts'
import { strideLength } from './footsteps.ts'
import { animalStep, assistedStep, course, freeTravel, hasSpace, pathClearance } from './navigation.ts'
import type { Dungeon } from './dungeon.ts'
import { confineToPassage, floorY, passageStep } from './passage.ts'
import { ground, move, trailDistance, trailWidth } from './terrain.ts'
import { avoidCamp, campDetour, pitchCamp, tentSeat, withinCamp, type CampSite } from './camp.ts'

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
  camp?: boolean
  tent?: boolean
}
export interface Pose extends Point {
  y: number
  yaw: number
}
const actor = (clearance: number): Actor => ({ x: 0, z: 0, speed: 0, stride: 0, yaw: -1.11, clearance })
const HOP_TIME = 0.49
const JUMP_SPEED = 7.5
// Four breaths in the cheetah's 10.8 second recording.
export const sleepBreath = 2.7

// At high speed, lengthen the stride and limit the cadence to about three cycles per second.
function catCadence(speed: number) {
  return Math.min(3.2 * speed, 13 + 0.33 * speed)
}

export class Player {
  readonly girl = actor(0.36)
  readonly cat = actor(1.02)
  mounted = true
  dungeon?: Dungeon
  camp?: CampSite
  sitting = false
  sitPose = 0
  sleepPose = 0
  sleepTime = 0
  private resting = false
  private noRoom = 0
  private fireSeat?: Point & { yaw: number }

  get inTent() {
    return !!this.fireSeat
  }

  get tentAction() {
    if (!this.sitting || !this.camp || this.dungeon) return
    return this.inTent ? 'Back to fire' : 'Enter tent'
  }

  private toggleTent(site: CampSite) {
    const { girl } = this
    if (this.fireSeat) {
      Object.assign(girl, this.fireSeat)
      this.fireSeat = undefined
    } else {
      this.fireSeat = { x: girl.x, z: girl.z, yaw: girl.yaw }
      Object.assign(girl, tentSeat(site))
    }
  }

  get campAction() {
    if (this.dungeon || this.mounted || this.hopping || this.inTent) return
    if (this.sitting) return 'Stand up'
    if (this.camp && withinCamp(this.girl, this.camp)) return 'Sit by fire'
    return this.noRoom > 0 ? 'Find open ground' : 'Set up camp'
  }

  private useCamp(animals: readonly Actor[]) {
    if (this.mounted || this.dungeon || this.hopping) return
    if (this.camp && withinCamp(this.girl, this.camp)) {
      this.sitting = !this.sitting
    } else {
      const site = pitchCamp(this.girl, this.cat, animals)
      if (!site) {
        this.noRoom = 2
        return
      }
      this.camp = site
      this.noRoom = 0
    }
    this.velocity = this.girl.speed = this.steering = 0
    this.trail.length = 0
  }
  private transition = 0
  private verticalSpeed = 0
  private impact = 0
  get jumpSlope() {
    return this.lift > 0 ? this.verticalSpeed / JUMP_SPEED : 0
  }
  get landingProgress() {
    return 1 - this.impact
  }
  get landing() {
    return Math.sin(Math.PI * this.impact)
  }
  private velocity = 0
  steering = 0
  private trailBonus = 0
  private sprinting = false
  private readonly trail: Point[] = []
  private flank = -1
  lift = 0

  get focus() {
    return this.mounted ? this.cat : this.girl
  }
  get trailEffect() {
    return this.mounted && this.sprinting
      ? smooth(0.02, 0.19, this.trailBonus) * smooth(8, 15, this.cat.speed)
      : 0
  }
  get hopping() {
    return this.transition > 0
  }
  get seat() {
    const t = smooth(0, HOP_TIME, this.transition)
    return this.mounted ? 1 - t : t
  }
  get canMount() {
    return !this.inTent && !this.hopping && !this.lift && distance(this.girl, this.cat) < 3.3
  }

  relocate(p: Point, yaw: number, dungeon?: Dungeon) {
    this.dungeon = dungeon
    this.fireSeat = undefined
    this.resting = this.sitting = false
    this.sleepTime = this.sleepPose = this.sitPose = this.noRoom = 0
    this.transition = this.velocity = this.steering = this.trailBonus = 0
    this.verticalSpeed = this.lift = this.impact = 0
    this.trail.length = 0
    Object.assign(this.cat, p, { yaw, speed: 0 })
    this.syncRider()
    if (!this.mounted) {
      this.cat.x += 1.3 * Math.cos(yaw)
      this.cat.z -= 1.3 * Math.sin(yaw)
    }
  }

  elevation(x: number, z: number) {
    return this.dungeon ? floorY(z) : ground(x, z)
  }

  private syncRider() {
    const { x, z, speed, stride, yaw } = this.cat
    Object.assign(this.girl, { x, z, speed, stride, yaw })
  }

  private toggleMount(animals: readonly Actor[]) {
    if (!this.canMount) return
    if (this.mounted) {
      // Prefer the near side, but try the opposite flank when the way is blocked.
      this.syncRider()
      const offset = [0.5, -0.5, 0.75, -0.75, 0.25, -0.25].find((s) => {
        const yaw = this.cat.yaw - s * Math.PI
        if (!this.dungeon) return freeTravel(this.girl, yaw, 1.12, animals) >= 1.12
        const p = { x: this.cat.x - Math.sin(yaw) * 1.12, z: this.cat.z - Math.cos(yaw) * 1.12 }
        confineToPassage(p, this.girl, this.dungeon)
        return Math.abs(distance(p, this.cat) - 1.12) < 0.0001 && p.z <= 0 && hasSpace(this.girl, p, animals)
      })
      if (!offset) return
      this.girl.x -= Math.sin(this.cat.yaw - offset * Math.PI) * 1.12
      this.girl.z -= Math.cos(this.cat.yaw - offset * Math.PI) * 1.12
      this.flank = -Math.sign(offset)
    }
    this.trail.length = 0
    this.velocity = this.steering = this.girl.speed = this.cat.speed = 0
    this.mounted = !this.mounted
    this.sitting = this.resting = false
    this.transition = HOP_TIME
  }

  update(dt: number, input: Input, animals: readonly Actor[] = []) {
    this.impact = Math.max(0, this.impact - dt / 0.23)
    this.sprinting = input.sprint && input.forward > 0
    this.noRoom = Math.max(0, this.noRoom - dt)
    if (this.camp && this.sitting && (input.tent || (this.inTent && input.camp))) this.toggleTent(this.camp)
    else if (!this.inTent) {
      if (input.mount) this.toggleMount(animals)
      else if (input.camp) this.useCamp(animals)
      else if (input.forward || input.right || input.jump) this.sitting = false
    }
    const site = !this.dungeon ? this.camp : undefined
    const rest = !this.mounted && site && withinCamp(this.girl, site, this.resting)
    this.resting = !!rest
    this.sitPose = clamp(this.sitPose + dt * (this.sitting ? 1.8 : -4), 0, 1)
    if (!rest) this.wake(dt)
    if (this.hopping) {
      this.transition = Math.max(0, this.transition - dt)
      return
    }
    if (this.sitting && site) {
      const { girl } = this
      if (!this.inTent) girl.yaw = turn(girl.yaw, Math.atan2(girl.x - site.x, girl.z - site.z), 8, dt)
      this.settle(dt, site, animals)
      return
    }
    const airborne = this.lift > 0
    if (this.mounted && input.jump && !airborne) {
      this.impact = 0
      this.verticalSpeed = JUMP_SPEED
    }
    this.verticalSpeed -= 19 * dt
    this.lift = Math.max(0, this.lift + this.verticalSpeed * dt)
    if (!this.lift) {
      this.verticalSpeed = 0
      if (airborne) this.impact = 1
    }

    const a = this.focus
    const throttle = clamp(input.forward, -1, 1)
    const lane = trailDistance(a.x, a.z) - trailWidth(a.x, a.z)
    const onTrail = !this.dungeon && this.mounted && throttle > 0 ? smooth(0.35, -0.25, lane) : 0
    this.trailBonus = damp(this.trailBonus, onTrail * 0.2, onTrail ? 3.2 : 5, dt)
    const forwardSpeed = this.mounted
      ? (input.sprint ? 15 : 5.2) * (1 + this.trailBonus)
      : input.sprint
        ? 5.2
        : 2.45
    const reverseSpeed = this.mounted ? 2.4 : 1.65
    const target = throttle * (throttle < 0 ? reverseSpeed : forwardSpeed)
    this.velocity = damp(this.velocity, target, this.lift ? 2 : 10, dt)
    a.speed = Math.abs(this.velocity)

    // Steering belongs to the actor. Camera lag and free look cannot change the path.
    this.steering = damp(this.steering, clamp(input.right, -1, 1), 16, dt)
    const turnRate = mix(2.85, 1.65, smooth(2.45, 15, a.speed))
    const turnStep = -this.steering * turnRate * (this.lift ? 0.4 : 1) * dt
    const heading = a.yaw + turnStep / 2 + (this.velocity < 0 ? Math.PI : 0)
    a.yaw += turnStep
    const step = a.speed * dt
    const travel = this.dungeon
      ? passageStep(a, heading, step, this.dungeon)
      : assistedStep(a, heading, step, this.steering, animals)
    const cadence = this.mounted ? catCadence(a.speed) : (a.speed * TAU) / strideLength(a.speed)
    if (step > 0) a.stride += dt * Math.sign(this.velocity) * cadence * (travel / step)
    if (dt > 0) a.speed = travel / dt
    if (site && this.lift < 0.7 && distance(a, site) < 5) avoidCamp(a, site, this.mounted)
    if (this.mounted) this.syncRider()
    else if (this.dungeon) this.followInCave(dt, this.dungeon)
    else if (site && rest) this.settle(dt, site, animals)
    else {
      this.follow(dt, animals)
      if (site && distance(this.cat, site) < 5) avoidCamp(this.cat, site, true)
    }
  }

  private wake(dt: number) {
    this.sleepPose = Math.max(0, this.sleepPose - dt * 3)
    this.sleepTime = 0
  }

  private settle(dt: number, site: CampSite, animals: readonly Actor[]) {
    const { cat } = this
    this.trail.length = 0
    const gap = distance(cat, site.bed)
    if (gap < 0.055) {
      cat.speed = 0
      cat.yaw = turn(cat.yaw, site.bed.yaw, 6, dt)
      if (Math.cos(cat.yaw - site.bed.yaw) > 0.985) this.sleepPose = Math.min(1, this.sleepPose + dt * 0.78)
      if (this.sleepPose === 1) this.sleepTime += dt
      return
    }
    this.wake(dt)
    const target = campDetour(cat, site, site.bed)
    const { heading, pace } = course(cat, target, animals)
    cat.yaw = turn(cat.yaw, heading, 10, dt)
    const speed = damp(cat.speed, Math.min(2.35, gap * 5), 9, dt)
    const travel = animalStep(cat, heading, Math.min(distance(cat, target), speed * dt * pace), animals, 0)
    avoidCamp(cat, site, true)
    cat.speed = travel / dt
    cat.stride += dt * catCadence(cat.speed)
  }

  private followInCave(dt: number, room: Dungeon) {
    const { cat, girl } = this
    const target = {
      x: girl.x + this.flank * 1.35 * Math.cos(girl.yaw),
      z: girl.z - this.flank * 1.35 * Math.sin(girl.yaw),
    }
    confineToPassage(target, cat, room)
    const gap = distance(cat, girl)
    const yaw = Math.atan2(cat.x - target.x, cat.z - target.z)
    const speed = damp(cat.speed, clamp((gap - 1.42) * 5, 0, 9), 9, dt)
    if (speed > 0.1) cat.yaw = turn(cat.yaw, yaw, 9, dt)
    const move =
      gap < 1.04
        ? passageStep(cat, Math.atan2(girl.x - cat.x, girl.z - cat.z), 1.04 - gap, room)
        : passageStep(cat, yaw, Math.min(distance(cat, target), speed * dt), room)
    cat.speed = move / dt
    cat.stride += dt * catCadence(cat.speed)
  }

  private follow(dt: number, animals: readonly Actor[]) {
    const { girl, cat, trail } = this
    // Leave the central sightline clear for the chase camera. Offset each
    // breadcrumb before resolving collisions so turns still follow the trail.
    const beside = { x: girl.x, z: girl.z }
    move(
      beside,
      Math.cos(girl.yaw) * this.flank * 1.17,
      -Math.sin(girl.yaw) * this.flank * 1.17,
      pathClearance(cat),
      0,
    )
    const last = trail.at(-1)
    if (!last || distance(beside, last) > 0.36) trail.push(beside)
    while (trail.length > 1 && (distance(cat, trail[0]!) < 0.52 || !hasSpace(cat, trail[0]!, animals)))
      trail.shift()
    const destination = trail[0] ?? beside
    const target =
      this.camp && distance(cat, this.camp) < 6 ? campDetour(cat, this.camp, destination) : destination
    const gap = distance(cat, girl)
    const desired = clamp((gap - 1.45) * 5.2, 0, 9)
    cat.speed = damp(cat.speed, desired, 9, dt)
    if (cat.speed > 0.06) {
      const { heading, pace } = course(cat, target, animals)
      cat.yaw = turn(cat.yaw, heading, 10, dt)
      const step = Math.min(distance(cat, target), cat.speed * dt * pace)
      const travelled = animalStep(cat, heading, step, animals, 0)
      cat.speed = travelled / dt
    }
    cat.stride += dt * catCadence(cat.speed)
    if (gap < 1.1) {
      const angle = Math.atan2(girl.x - cat.x, girl.z - cat.z)
      animalStep(cat, angle, 1.1 - gap, animals, 0)
    }
    if (gap < 1.55 || trail.length > 24) trail.length = 0
  }

  riderPose(saddle: Pose): Pose {
    const { girl, seat } = this
    return {
      x: mix(girl.x, saddle.x, seat),
      z: mix(girl.z, saddle.z, seat),
      y: mix(this.elevation(girl.x, girl.z), saddle.y, seat) + 0.43 * Math.sin(seat * Math.PI),
      yaw: girl.yaw + Math.atan2(Math.sin(saddle.yaw - girl.yaw), Math.cos(saddle.yaw - girl.yaw)) * seat,
    }
  }
}
