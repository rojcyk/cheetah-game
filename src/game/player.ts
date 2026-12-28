import { clamp, damp, distance, mix, smooth, TAU, turn, type Point } from './math.ts'
import { strideLength } from './footsteps.ts'
import { animalStep, assistedStep, course, freeTravel, hasSpace, pathClearance } from './navigation.ts'
import type { Dungeon } from './dungeon.ts'
import { confineToPassage, floorY, passageStep, slope } from './passage.ts'
import { footing, ground, move, rockCover, trailDistance, trailWidth } from './terrain.ts'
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
const MOUNT_TIME = 0.55
const DISMOUNT_DISTANCE = 1.12
const JUMP_SPEED = 7.5
const GRAVITY = 19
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
  private mountTime = MOUNT_TIME
  private flight?: { y: number; speed: number; origin: number }
  private impact = 0
  get flightY() {
    return this.flight?.y
  }
  get jumpOffset() {
    return this.flight ? this.flight.y - this.flight.origin : 0
  }
  get jumpSlope() {
    return this.flight ? Math.max(-1, this.flight.speed / JUMP_SPEED) : 0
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
  // The cheetah follows on the opposite side to the rider’s dismount.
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
  get mountSide() {
    return -this.flank
  }
  // Sample the same motion in either direction, from standing (0) to seated (1).
  get mountPhase() {
    const t = this.transition / this.mountTime
    return this.mounted ? 1 - t : t
  }
  get seat() {
    return smooth(0, 1, this.mountPhase)
  }
  get mountRise() {
    return smooth(0.14, 0.55, this.mountPhase)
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
    this.flight = undefined
    this.lift = this.impact = 0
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

  // Measure contact at the same front and rear paw span used to pose the mount.
  catFooting() {
    return this.dungeon ? slope(this.cat) : footing(this.cat, this.cat.yaw, 0.68)
  }

  private advanceFlight(dt: number, ledge: number | undefined, travel: number) {
    const floor = this.catFooting().y
    if (!this.flight) {
      // Keep ordinary downhill strides planted, but carry momentum off steep faces.
      if (ledge === undefined || ledge - floor <= travel * 2) return
      this.flight = { y: ledge, speed: 0, origin: ledge }
      this.impact = 0
    }
    const flight = this.flight
    // Gravity acts in world space. Clearance is only for contact and animation.
    flight.y += (flight.speed - 0.5 * GRAVITY * dt) * dt
    flight.speed -= GRAVITY * dt
    this.lift = Math.max(0, flight.y - floor)
    if (!this.lift) {
      this.flight = undefined
      this.impact = 1
    }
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
        if (!this.dungeon) return freeTravel(this.girl, yaw, DISMOUNT_DISTANCE, animals) >= DISMOUNT_DISTANCE
        const p = {
          x: this.cat.x - Math.sin(yaw) * DISMOUNT_DISTANCE,
          z: this.cat.z - Math.cos(yaw) * DISMOUNT_DISTANCE,
        }
        confineToPassage(p, this.girl, this.dungeon)
        return (
          Math.abs(distance(p, this.cat) - DISMOUNT_DISTANCE) < 0.0001 &&
          p.z <= 0 &&
          hasSpace(this.girl, p, animals)
        )
      })
      if (!offset) return
      this.girl.x -= Math.sin(this.cat.yaw - offset * Math.PI) * DISMOUNT_DISTANCE
      this.girl.z -= Math.cos(this.cat.yaw - offset * Math.PI) * DISMOUNT_DISTANCE
    }
    // Freeze the actual flank before the girl and cat resynchronise. A
    // remount can start on either side, regardless of the previous exit.
    const dx = this.girl.x - this.cat.x,
      dz = this.girl.z - this.cat.z
    const c = Math.cos(this.cat.yaw),
      s = Math.sin(this.cat.yaw)
    const lateral = dx * c - dz * s
    this.flank = lateral < 0 ? 1 : -1
    // Allow time to stand up at camp or approach from further away.
    const approach = Math.hypot(Math.abs(lateral) - DISMOUNT_DISTANCE, dx * s + dz * c)
    this.mountTime =
      MOUNT_TIME + (this.mounted ? 0 : Math.min(0.38, Math.max(0.31 * this.sitPose, 0.15 * approach)))
    this.trail.length = 0
    this.velocity = this.steering = this.girl.speed = this.cat.speed = 0
    this.mounted = !this.mounted
    this.sitting = this.resting = false
    this.transition = this.mountTime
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
      this.transition -= dt
      if (this.transition < 1e-8) {
        this.transition = 0
        if (this.mounted) this.syncRider()
      }
      return
    }
    if (this.sitting && site) {
      const { girl } = this
      if (!this.inTent) girl.yaw = turn(girl.yaw, Math.atan2(girl.x - site.x, girl.z - site.z), 8, dt)
      this.settle(dt, site, animals)
      return
    }
    const a = this.focus
    if (this.mounted && input.jump && !this.flight) {
      const y = this.catFooting().y
      this.flight = { y, speed: JUMP_SPEED, origin: y }
      this.impact = 0
    }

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
    this.velocity = damp(this.velocity, target, this.flight ? 2 : 10, dt)
    a.speed = Math.abs(this.velocity)

    // Steering belongs to the actor. Camera lag and free look cannot change the path.
    this.steering = damp(this.steering, clamp(input.right, -1, 1), 16, dt)
    const turnRate = mix(2.85, 1.65, smooth(2.45, 15, a.speed))
    const turnStep = -this.steering * turnRate * (this.flight ? 0.4 : 1) * dt
    const heading = a.yaw + turnStep / 2 + (this.velocity < 0 ? Math.PI : 0)
    a.yaw += turnStep
    const step = a.speed * dt
    const ledge =
      this.mounted && !this.flight && !this.dungeon && step > 0 && rockCover(a.x, a.z)
        ? this.catFooting().y
        : undefined
    const travel = this.dungeon
      ? passageStep(a, heading, step, this.dungeon)
      : assistedStep(a, heading, step, this.steering, animals, !!this.flight)
    const cadence = this.mounted ? catCadence(a.speed) : (a.speed * TAU) / strideLength(a.speed)
    if (step > 0) a.stride += dt * Math.sign(this.velocity) * cadence * (travel / step)
    if (dt > 0) a.speed = travel / dt
    if (site && this.lift < 0.7 && distance(a, site) < 5) avoidCamp(a, site, this.mounted)
    if (this.flight || ledge !== undefined) this.advanceFlight(dt, ledge, travel)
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
    const { girl, mountPhase: phase } = this
    if (!this.hopping)
      return this.mounted
        ? saddle
        : { x: girl.x, y: this.elevation(girl.x, girl.z), z: girl.z, yaw: girl.yaw }
    // Approach the flank first, even if the cat was behind the girl. She
    // rises alongside the saddle before her weight crosses its centre.
    const align = this.mounted ? smooth(0, 0.39, phase) : smooth(0.14, 0.46, phase)
    const across = smooth(0.055, 0.762, phase)
    const offset = this.mountSide * DISMOUNT_DISTANCE
    const x = mix(girl.x, saddle.x + Math.cos(saddle.yaw) * offset, align)
    const z = mix(girl.z, saddle.z - Math.sin(saddle.yaw) * offset, align)
    // Pivot towards the saddle so that the bracing knee can come up
    // beside the other leg, then turn forward during the swing.
    const turnIn = this.mountSide * 1.13
    const delta = saddle.yaw + turnIn - girl.yaw
    return {
      x: mix(x, saddle.x, across),
      z: mix(z, saddle.z, across),
      y: mix(this.elevation(girl.x, girl.z), saddle.y, this.mountRise),
      yaw:
        girl.yaw +
        Math.atan2(Math.sin(delta), Math.cos(delta)) * smooth(0, 0.27, phase) -
        turnIn * smooth(0.25, 0.68, phase),
    }
  }
}
