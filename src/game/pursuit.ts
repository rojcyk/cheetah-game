import { distance, smooth, type Point } from './math.ts'
import type { Animal } from './wildlife.ts'

const safeGap = 6

export function pursuing(a: Animal) {
  return a.action === 'stalk' || a.action === 'chase'
}

function canChase(a: Animal, follower?: Animal) {
  if (a === follower || a.action === 'sick' || a.action === 'recover') return false
  const species = a.herd.species
  return species === 'gazelle' || species === 'zebra' || species === 'ostrich'
}

// One hunter per pride or clan. Finish the approach before accelerating,
// then give the whole group a break so the herd has time to settle.
export function tryPursuit(
  hunter: Animal,
  group: readonly Animal[],
  animals: readonly Animal[],
  follower: Animal | undefined,
  night: boolean,
  rand: () => number,
) {
  if (group.some((a) => a !== hunter && pursuing(a))) return false
  const stalking = hunter.action === 'stalk'
  let prey: Animal | undefined
  let nearest = 39
  for (const other of animals) {
    if (!canChase(other, follower)) continue
    if (stalking && other !== hunter.target) continue
    const gap = distance(hunter, other)
    if (gap < nearest) {
      prey = other
      nearest = gap
    }
  }
  if (!prey || nearest < 10) return false
  hunter.target = prey
  if (stalking && nearest <= 30) {
    hunter.action = 'chase'
    hunter.timer = 3 + rand() * 1.2
    hunter.herd.huntCooldown = (night ? 31 : 52) + rand() * 24
  } else {
    hunter.action = 'stalk'
    hunter.timer = nearest > 30 ? 4 : 1.3 + rand() * 0.8
  }
  return true
}

// End the run well before contact, including when a bank, tree or another
// animal blocks the way. Drop the live target and watch the herd escape.
export function updatePursuit(a: Animal, focus: Point) {
  const gap = distance(a, a.target)
  if (gap > 8 && gap < 42 && distance(a.target, focus) < 110 && (a.action !== 'chase' || a.timer > 0)) return
  a.action = 'alert'
  // Limit residual momentum even if the prey stops abruptly. Wildlife
  // decelerates at a damping rate of 4/s after the chase ends.
  a.speed = Math.min(a.speed, Math.max(0, gap - safeGap) * 3)
  a.timer = 4
  a.target = a.herd
  a.herd.huntCooldown = Math.max(a.herd.huntCooldown ?? 0, 15)
}

export function pursuitSpeed(a: Animal) {
  const pace = a.action === 'stalk' ? 2.15 : a.herd.species === 'lion' ? 10.4 : 9.5
  // Ease off while there is still room to coast to a stop.
  return pace * smooth(safeGap, 14, distance(a, a.target)) * (1 - a.lying)
}

export function gallop(a: Animal) {
  return a.predator ? smooth(2.4, 7, a.speed) : 0
}
