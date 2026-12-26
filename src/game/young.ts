import { clamp, damp, distance, smooth, TAU, turn, type Point } from './math.ts'
import { animalStep, course, hasSpace, offRocks, pathClearance } from './navigation.ts'
import { clearTrunks, ground, lakeDistance, soil } from './terrain.ts'
import { strideRate } from './herds.ts'
import type { Actor } from './player.ts'
import type { Animal, Species } from './wildlife.ts'

const sizes: Record<Species, number> = {
  elephant: 0.46,
  rhino: 0.49,
  buffalo: 0.52,
  giraffe: 0.55,
  zebra: 0.59,
  gazelle: 0.54,
  lion: 0.46,
  hyena: 0.48,
  ostrich: 0.38,
}

// A youngster belongs to the same streamed group as its guardian. Search
// around the adult's flanks, leaving space for its next step.
export function placeYoung(guardian: Animal, neighbours: readonly Animal[]): Animal | undefined {
  const { herd, predator } = guardian
  const scale = sizes[herd.species]
  const clearance = (guardian.clearance * scale) / guardian.scale
  const young: Animal = {
    ...guardian,
    guardian,
    scale,
    clearance,
    male: false,
    target: guardian,
    timer: 2 + guardian.timer * 0.4,
    phase: guardian.phase + 1.7,
    action: predator ? 'rest' : 'graze',
  }
  const gap = guardian.clearance + clearance + 0.77
  const level = predator ? ground(guardian.x, guardian.z) : 0
  let ledge: Point | undefined
  let rise = Infinity
  for (let i = 0; i < 16; i++) {
    const yaw = guardian.yaw + 1.2 + (i * TAU * 7) / 16
    young.x = guardian.x + Math.sin(yaw) * gap
    young.z = guardian.z + Math.cos(yaw) * gap
    clearTrunks(young, pathClearance(young))
    if (lakeDistance(young.x, young.z) < 1.02 || !offRocks(young, young)) continue
    if (distance(young, guardian) > gap + 0.45 || !hasSpace(young, young, neighbours, 0.28)) continue
    if (!predator) return young
    // Two neighbouring slabs can be several metres apart vertically.
    const height = ground(young.x, young.z)
    if (distance(young, herd) > herd.range * 0.67 || height < soil(young.x, young.z) + 0.5) continue
    if (Math.abs(height - level) < rise) {
      rise = Math.abs(height - level)
      if (rise < 0.5) return young
      ledge = { x: young.x, z: young.z }
    }
  }
  if (ledge) return Object.assign(young, ledge)
}

// A moving point a few strides ahead, on a short arc around the parent.
export interface Play extends Point {
  direction: number
  reversed: boolean
}

function doubleBack(play: Play) {
  if (play.reversed) return false
  play.direction *= -1
  play.reversed = true
  return true
}

function playSpace(a: Animal, adult: Animal, p: Point) {
  if (!a.predator) return lakeDistance(p.x, p.z) > 1.015 && offRocks(a, p)
  const height = ground(p.x, p.z)
  return (
    distance(p, a.herd) < a.herd.range * 0.76 &&
    height > soil(p.x, p.z) + 0.45 &&
    Math.abs(height - ground(adult.x, adult.z)) < 1.05
  )
}

function playTarget(
  a: Animal,
  adult: Animal,
  group: readonly Animal[] | undefined,
  neighbours: readonly Actor[],
  rand: () => number,
) {
  if (!a.play && a.timer > 0) return
  const calm =
    group?.includes(adult) &&
    !a.herd.regroup &&
    !a.herd.huntCooldown &&
    group.every(
      (b) =>
        !b.follow &&
        b.speed < 0.25 &&
        (b.action === 'rest' || b.action === 'graze' || b.action === 'browse' || b.action === 'drink'),
    )
  const space = a.clearance + adult.clearance
  if (!a.play) {
    if (!calm || distance(a, adult) > space + 1.35 || !playSpace(a, adult, a)) {
      a.timer = 1 + rand() * 2
      return
    }
    a.play = { x: a.x, z: a.z, direction: rand() < 0.5 ? -1 : 1, reversed: false }
    a.timer = 3.2 + rand() * 2.2
  }
  const play = a.play
  if (calm && a.timer > 0) {
    const angle = Math.atan2(a.x - adult.x, a.z - adult.z)
    const radius = Math.min(4.5, space + (a.predator ? 0.73 : 1.52) + 0.25 * Math.sin(a.phase * 1.4))
    // Double back once at a bank, a ledge or another animal, then settle.
    do {
      const ahead = angle + play.direction * 0.58
      play.x = adult.x + Math.sin(ahead) * radius
      play.z = adult.z + Math.cos(ahead) * radius
      if (playSpace(a, adult, play) && hasSpace(a, play, neighbours, 0.15)) return play
    } while (doubleBack(play))
  }
  a.play = undefined
  a.timer = 17 + rand() * 19
}

// Follow the actual adult, including when a herd splits. A little slack in
// the stopping distance prevents a calf from shuffling as the parent grazes.
export function followAdult(
  a: Animal,
  neighbours: readonly Actor[],
  group: readonly Animal[] | undefined,
  dt: number,
  rand: () => number,
) {
  const adult = a.guardian
  if (!adult) return
  a.timer -= dt
  const play = playTarget(a, adult, group, neighbours, rand)
  const gap = distance(a, adult) - a.clearance - adult.clearance
  const running = adult.action === 'flee'
  const moving = gap > (a.action === 'walk' || a.action === 'flee' || a.action === 'play' ? 0.75 : 1.35)
  let pace = 0
  if (play || moving) {
    a.action = play ? 'play' : running ? 'flee' : 'walk'
    const { heading, pace: traffic } = course(a, play ?? adult, neighbours)
    a.yaw = turn(a.yaw, heading, 9, dt)
    const alignment = smooth(-0.2, 0.75, Math.cos(heading - a.yaw))
    if (play) {
      const dash = a.predator ? 2.8 : adult.clearance > 1.4 ? 3.5 : 4.5
      pace = dash * (0.86 + 0.22 * Math.sin(a.phase * 2.6)) * (1 - a.lying) * smooth(0, 0.6, a.timer)
    } else pace = clamp(adult.speed + (gap - 0.7) * 2.4, 0, running || gap > 5 ? 11 : 5)
    pace *= traffic * alignment
  } else {
    const feeding = adult.action === 'browse' || adult.action === 'graze' || adult.action === 'drink'
    // Cubs occasionally stand up and look around while the adult dozes.
    const curious = adult.action === 'rest' && Math.sin(a.phase * 0.21) > 0.77
    a.action = feeding ? 'graze' : adult.action === 'rest' && !curious ? 'rest' : 'alert'
    a.yaw = turn(a.yaw, adult.yaw + (curious ? 0.65 * Math.sin(a.phase) : 0), 1.7, dt)
  }
  a.speed = damp(a.speed, pace, 8, dt)
  if (a.speed > 0.02) {
    const { x, z } = a
    const step = play ? a.speed * dt : Math.min(a.speed * dt, Math.max(0, gap - 0.42))
    let travel = animalStep(a, a.yaw, step, neighbours, 0.978)
    // Navigation can detour around trunks, so check the actual step too.
    if (
      play &&
      (!playSpace(a, adult, a) || distance(a, adult) > Math.min(4.8, adult.clearance + a.clearance + 2.2))
    ) {
      a.x = x
      a.z = z
      travel = 0
      if (!doubleBack(play)) a.timer = 0
    }
    a.speed = travel / dt
    // Short, quick steps lengthen into bounds when keeping up at a sprint.
    const steps = (travel * strideRate(a)) / Math.max(0.7, a.scale)
    a.stride += Math.min(steps, dt * (16 + 0.63 * a.speed))
  }
  a.phase += dt * 1.65
  a.headDown = damp(a.headDown, a.action === 'graze' ? smooth(-0.85, 0, Math.sin(a.phase)) : 0, 5, dt)
  a.lying = damp(a.lying, a.action === 'rest' ? 1 : 0, 4, dt)
}
