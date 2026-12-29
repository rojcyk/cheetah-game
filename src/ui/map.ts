import {
  REGION,
  cell,
  cellKey,
  lakeDistance,
  moisture,
  oldBaobab,
  region,
  seedAt,
  trailX,
  trailZ,
  TRAIL_X,
  TRAIL_Z,
} from '../game/terrain.ts'
import { distance, randomSeed, smooth, TAU, type Point } from '../game/math.ts'
import type { Caves, Dungeon } from '../game/dungeon.ts'
import type { CavePlan } from '../game/passage.ts'
import type { Merchant } from '../game/merchant.ts'
import type { Player } from '../game/player.ts'
import type { Wildlife } from '../game/wildlife.ts'

const radius = 158
const chartScale = 180 / radius
const chartResolution = 3
const radarRadius = 158
const radarScale = 180 / 32
const chartPinRadius = 10
const compassPinRadius = 9
const caveExit = { x: 0, z: 0 }

type Waypoint = Point & { patient?: boolean; camp?: boolean; merchant?: boolean }

// Visiting a cave temporarily replaces the destination on all three views.
// Keep the outdoor selection intact until the rider returns.
export function activeWaypoint(goal?: Waypoint, room?: Dungeon): Waypoint | undefined {
  if (!room) return goal
  return room.freed ? caveExit : room.animals[0]
}

// Work in radar pixels before the camera rotation, with the rider at (0, 0).
export function radarWaypoint(focus: Point, goal: Point, scale = radarScale): Point {
  const x = (goal.x - focus.x) * scale
  const z = (goal.z - focus.z) * scale
  const factor = radarRadius / Math.max(radarRadius, Math.hypot(x, z))
  return { x: x * factor, z: z * factor }
}

// On a panned page, follow the same bearing out to the rectangular edge.
export function chartWaypoint(center: Point, goal: Point, scale: number, frame: Point): Point {
  const x = (goal.x - center.x) * scale
  const z = (goal.z - center.z) * scale
  const pad = chartPinRadius + 2
  const factor = Math.max(
    1,
    Math.abs(x) / Math.max(1, frame.x - pad),
    Math.abs(z) / Math.max(1, frame.z - pad),
  )
  return { x: x / factor, z: z / factor }
}

export function compassWaypoint(focus: Point, goal: Point, yaw: number, half: number, spacing: number) {
  const delta = Math.atan2(goal.x - focus.x, focus.z - goal.z) + yaw
  const bearing = (Math.atan2(Math.sin(delta), Math.cos(delta)) * 360) / TAU
  const limit = Math.max(0, half - compassPinRadius - 2)
  return Math.max(-limit, Math.min(limit, bearing * spacing))
}

// Keep the same scale on both axes. Extend the long edge to reveal more
// terrain, capped at two diameters so the cache fits a whole view.
export function chartFrame(width: number, height: number) {
  const side = Math.max(Math.min(width, height), Math.max(width, height) / 2)
  const x = Math.round((180 * width) / side)
  const z = Math.round((180 * height) / side)
  return { x, z }
}

// A half-tile margin lets us prepare the next strip before it comes into
// view. Even the widest chart fits in 11 × 7 tiles including that margin.
export const tileLimit = 80
type Tile = { ix: number; iz: number; key: string; gap: number }
export function mapTiles(center: Point, span: Point, large: boolean) {
  const margin = large ? REGION / 2 : 0
  const tiles: Tile[] = []
  for (let ix = cell(center.x - span.x - margin); ix <= cell(center.x + span.x + margin); ix++) {
    const dx = Math.abs(ix * REGION - center.x) - span.x
    for (let iz = cell(center.z - span.z - margin); iz <= cell(center.z + span.z + margin); iz++) {
      const dz = Math.abs(iz * REGION - center.z) - span.z
      const key = (large ? 'paper:' : 'radar:') + cellKey(ix, iz)
      tiles.push({ ix, iz, key, gap: Math.max(dx, dz) - REGION / 2 })
    }
  }
  return tiles
}

// Fit all branches, including the stretch of tunnel past the exit.
export function caveView(plan: CavePlan, frame: Point) {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity
  for (const segment of plan.segments) {
    left = Math.min(left, segment.left)
    right = Math.max(right, segment.right)
    top = Math.min(top, segment.top)
    bottom = Math.max(bottom, segment.bottom)
  }
  return {
    center: { x: (left + right) / 2, z: (top + bottom) / 2 },
    scale: Math.min((2 * frame.x - 24) / (right - left), (2 * frame.z - 24) / (bottom - top)),
  }
}

const ink = '#4d371f'
const tileSize = REGION * 3
const radarPalette = [
  [44, 117, 129],
  [76, 149, 150],
  [240, 205, 136],
  [171, 156, 88],
  [201, 162, 94],
] as const
const paperPalette = [
  [112, 165, 163],
  [62, 108, 108],
  [255, 236, 190],
  [201, 188, 130],
  [235, 211, 165],
] as const

// Use the same ink as the ordinary map terrain. These are small drawings
// on the paper, so they rotate and zoom with the rest of the landscape.
function landmark(ctx: CanvasRenderingContext2D, p: Point, kind: 'baobab' | 'mesa' | 'spires') {
  ctx.save()
  ctx.translate(p.x, p.z)
  const fill = (path: string, tint: string) => {
    ctx.fillStyle = tint
    ctx.fill(new Path2D(path))
  }
  if (kind === 'baobab') {
    fill(
      'M-3 6 Q-1 5 -1.6 0 L-6 -4 L-4 -4 L-1 -2 L-1 -5 L1 -5 L1 -2 L4 -4 L6 -4 L1.6 0 Q1 5 3 6 Z',
      '#714225',
    )
    fill('M-8 -3 Q-8 -7 -3 -6 Q0 -10 4 -6 Q8 -7 8 -3 Q5 -1 2 -3 Q0 -2 -2 -3 Q-6 -1 -8 -3', '#575d2c')
    fill('M-7 -4 Q-5 -7 -3 -5 Q0 -9 3 -5 Q6 -6 7 -4 L2 -4 L0 -5 Z', '#89923b')
  } else if (kind === 'spires') {
    fill('M-10 6 L-7 0 L-5 -5 L-3 -5 L-1 1 L2 -8 L4 -9 L7 0 L10 6 Z', '#73432e')
    fill('M-10 6 L-5 -5 L-4 0 L-6 6 Z M-3 6 L2 -8 L4 -9 L2 0 L1 6 Z', '#ba7341')
  } else {
    fill('M-11 5 L-8 0 L-7 -6 L2 -6 L4 -3 L7 -3 L8 1 L11 5 Z', '#8f4429')
    fill('M-11 5 L-8 0 L-7 -6 L-1 -6 L-2 0 L-5 5 Z M1 5 L4 -3 L6 -3 L5 5 Z', '#c16b39')
    fill('M-7 -6 L2 -6 L3 -4 L-7 -4 Z M-8 0 L-2 0 L-3 1 L-9 1 Z', '#e3a766')
  }
  ctx.restore()
}

function paper(ix: number, iz: number, map: HTMLCanvasElement, image: ImageData, large: boolean) {
  const area = region(ix, iz)
  const s = tileSize
  const ctx = map.getContext('2d')!
  ctx.resetTransform()
  const rand = randomSeed(seedAt(ix, iz, 918))
  const px = s / REGION
  const palette = large ? paperPalette : radarPalette
  // The wash changes slowly. Sample it once per metre, keeping the grain
  // and lake contours at the full printed resolution.
  const data = image.data
  for (let row = 0; row < REGION; row++) {
    const z = area.z + row + 0.5 - REGION / 2
    for (let col = 0; col < REGION; col++) {
      const x = area.x + col + 0.5 - REGION / 2
      const d = lakeDistance(x, z)
      const v =
        Math.sin(x * 0.31) * Math.sin(z * 0.29) +
        0.5 * Math.sin(0.53 * x + z * 0.44) +
        Math.sin(0.19 * x - 0.14 * z)
      const wash = v * (large ? 2 : 5) - 9
      const wet = moisture(x, z)
      for (let j = 0; j < px; j++) {
        const pz = z + (j + 0.5) / px - 0.5
        const ripple = large && d < 1.1 && Math.sin(pz * 2.6 + v * 0.3) > 0.85
        let i = ((row * px + j) * s + col * px) * 4
        for (let k = 0; k < px; k++) {
          const depth = d < 1.5 ? lakeDistance(x + (k + 0.5) / px - 0.5, pz) : d
          const tint = rand() * 17 + wash + (ripple && depth < 0.9 ? 30 : 0)
          const moistureTint = depth > 1.23 ? wet : 0
          const color =
            palette[depth < 0.97 ? 0 : depth < 1.014 ? 1 : depth < 1.071 ? 2 : depth < 1.23 ? 3 : 4]
          data[i++] = color[0] + tint - moistureTint * 18
          data[i++] = color[1] + tint + 4 * moistureTint
          data[i++] = color[2] + tint
          data[i++] = 255
        }
      }
    }
  }
  ctx.putImageData(image, 0, 0)
  ctx.translate(s / 2, s / 2)
  ctx.scale(px, px)
  ctx.translate(-area.x, -area.z)
  ctx.lineCap = 'round'
  for (const rotated of [false, true]) {
    ctx.beginPath()
    const along = rotated ? area.x : area.z
    const cross = rotated ? area.z - 38 : area.x
    const spacing = rotated ? TRAIL_Z : TRAIL_X
    for (let lane = cell(cross - REGION / 2, spacing); lane <= cell(cross + REGION / 2, spacing); lane++) {
      let down = false
      for (let i = along - REGION / 2 - 2; i <= along + REGION / 2 + 2; i += 0.5) {
        const x = rotated ? i : trailX(i, lane),
          z = rotated ? trailZ(i, lane) : i
        const dry = lakeDistance(x, z) > 1.07
        if (down && dry) ctx.lineTo(x, z)
        else ctx.moveTo(x, z)
        down = dry
      }
    }
    ctx.lineWidth = large ? 2.3 : 1.48
    ctx.strokeStyle = large ? '#fff1cb' : '#976631'
    ctx.stroke()
    ctx.save()
    ctx.lineWidth = 1.04
    ctx.strokeStyle = large ? '#98603a' : '#ffdc8a'
    if (large) ctx.setLineDash([2.4, 2.1])
    ctx.stroke()
    ctx.restore()
  }
  const k = area.kopje
  if (k && (k.style === 'mesa' || k.style === 'spires')) landmark(ctx, k, k.style)
  else if (k) {
    for (let i = 0; i < 9; i++) {
      const x = k.x + (rand() - 0.5) * k.r * 1.6,
        z = k.z + (rand() - 0.5) * k.r * 1.6
      ctx.fillStyle = '#885135'
      ctx.beginPath()
      ctx.moveTo(x - 2, z + 2)
      ctx.lineTo(x, z - 2)
      ctx.lineTo(x + 2, z + 2)
      ctx.fill()
      ctx.fillStyle = '#af7851'
      ctx.beginPath()
      ctx.moveTo(x - 2, z + 2)
      ctx.lineTo(x, z - 2)
      ctx.lineTo(x, z + 2)
      ctx.fill()
    }
  }
  // The wide, flat canopy echoes the acacias in the journal woodcut.
  const acacia = new Path2D(
    'M-.6 2.5 L-.4 0 -2 -1 H-3.5 Q-3 -2.6 -1.5 -2.3 Q1 -3.4 3.5 -1.5 L2 -1 .4 0 .6 2.5Z',
  )
  for (const tree of area.trees) {
    if (oldBaobab(tree)) {
      landmark(ctx, tree, 'baobab')
      continue
    }
    if (large) {
      ctx.save()
      ctx.translate(tree.x, tree.z)
      ctx.scale(tree.size, tree.size)
      ctx.fillStyle = '#73713c'
      ctx.fill(acacia)
      ctx.restore()
      continue
    }
    for (let i = 0; i < 6; i++) {
      const x = tree.x + (rand() - 0.5) * 3,
        z = tree.z + (rand() - 0.5) * 3
      ctx.fillStyle = i < 2 ? '#76612f' : '#808136'
      ctx.beginPath()
      ctx.arc(x, z, tree.size * (0.74 + 0.61 * rand()), 0, TAU)
      ctx.fill()
    }
  }
}
function disc(ctx: CanvasRenderingContext2D, r: number, fill: string, stroke: string, width = 1) {
  ctx.fillStyle = fill
  ctx.strokeStyle = stroke
  ctx.lineWidth = width
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, TAU)
  ctx.fill()
  ctx.stroke()
}
function waypointDot(ctx: CanvasRenderingContext2D, goal: Waypoint, radius: number, liftCamp = false) {
  ctx.save()
  ctx.scale(radius / 20, radius / 20)
  if (goal.merchant) {
    ctx.shadowColor = '#73e787'
    ctx.shadowBlur = 8
    disc(ctx, 18, '#fff6d8', '#225e54', 3)
    ctx.shadowBlur = 0
    ctx.scale(1.6, 1.6)
    merchantBadge(ctx)
    ctx.restore()
    return
  }
  ctx.shadowColor = '#ffc62d'
  ctx.shadowBlur = 10
  disc(ctx, 18, '#fffce1', '#5a2812', 4)
  ctx.shadowBlur = 0
  disc(ctx, 11, '#ffdc33', '#ff9018', 3)
  if (goal.patient) patientIcon(ctx, 0, 0, 15, 0)
  if (goal.camp) {
    ctx.scale(1.6, 1.6)
    tentBadge(ctx, liftCamp)
  }
  ctx.restore()
}

function merchantBadge(ctx: CanvasRenderingContext2D) {
  disc(ctx, 10, '#225e54', '#fff2bc', 1.15)
  ctx.strokeStyle = '#ffdc86'
  ctx.lineWidth = 1.5
  ctx.stroke(new Path2D('M-3 -1V-4a3 3 0 0 1 6 0v3'))
  ctx.fillStyle = '#ffcc64'
  ctx.fill(new Path2D('M-5 -3H5L6 5H-6Z'))
  ctx.fillStyle = '#83432b'
  ctx.fill(new Path2D('M0 -2L2 1L0 4L-2 1Z'))
}

function campIcon(
  ctx: CanvasRenderingContext2D,
  focus: Point,
  camp: Point,
  scale: number,
  large: boolean,
  heading: number,
) {
  const d = distance(focus, camp)
  const r = large ? 10 : 24
  const factor = large ? scale : Math.min(scale, 119 / Math.max(0.01, d))
  const x = focus.x * scale + (camp.x - focus.x) * factor
  const z = focus.z * scale + (camp.z - focus.z) * factor
  ctx.save()
  ctx.translate(x, z)
  ctx.rotate(-heading)
  ctx.scale(r / 10, r / 10)
  const lift = d * scale < r * 2.35
  tentBadge(ctx, lift)
  ctx.restore()
  return { x: x / scale, z: (z - (lift ? 2.4 * r : 0)) / scale }
}

function tentBadge(ctx: CanvasRenderingContext2D, lift: boolean) {
  // Lift the badge above the player arrow at camp. The pin still touches
  // the true location and a distant camp stays on the rim of the radar.
  if (lift) {
    ctx.fillStyle = '#542b19'
    ctx.fill(new Path2D('M0 0 L6 -22 H-6Z'))
    ctx.translate(0, -24)
  }
  disc(ctx, 10, '#542b19', '#ffe2a2', 1.45)
  ctx.strokeStyle = '#ffdc96'
  ctx.lineWidth = 1.3
  ctx.lineJoin = 'round'
  ctx.fillStyle = '#ee8537'
  const tent = new Path2D('M-7 5 L0 -6 7 5Z M-1.6 -8 L0 -6 1.6 -8')
  ctx.fill(tent)
  ctx.stroke(tent)
  ctx.fillStyle = '#542b19'
  ctx.fill(new Path2D('M-2.7 5 L0 0 2.7 5Z'))
}

function patientIcon(ctx: CanvasRenderingContext2D, x: number, z: number, r: number, heading: number) {
  ctx.save()
  ctx.translate(x, z)
  ctx.rotate(-heading)
  ctx.scale(r / 12, r / 12)
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(0, -6)
  ctx.bezierCurveTo(-8, -16, -18, -5, -9, 3)
  ctx.lineTo(0, 11)
  ctx.lineTo(9, 3)
  ctx.bezierCurveTo(18, -5, 8, -16, 0, -6)
  ctx.closePath()
  ctx.lineWidth = 2.5
  ctx.strokeStyle = '#57263a'
  ctx.fillStyle = '#ff78ad'
  ctx.fill()
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(0, -6)
  ctx.lineTo(-2, -1)
  ctx.lineTo(2, 0)
  ctx.lineTo(-1, 6)
  ctx.lineWidth = 2.1
  ctx.stroke()
  ctx.restore()
}

function caveIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  z: number,
  r: number,
  cleared: boolean,
  heading = 0,
) {
  ctx.save()
  ctx.translate(x, z)
  ctx.rotate(-heading)
  ctx.scale(r / 12, r / 12)
  ctx.lineJoin = 'round'
  ctx.lineWidth = 1.6
  ctx.fillStyle = cleared ? '#23564b' : '#442537'
  ctx.strokeStyle = cleared ? '#9cfed0' : '#ffce74'
  ctx.beginPath()
  ctx.moveTo(0, -13)
  ctx.lineTo(12, 0)
  ctx.lineTo(0, 13)
  ctx.lineTo(-12, 0)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = ctx.strokeStyle
  ctx.beginPath()
  if (cleared) {
    ctx.lineWidth = 2.4
    ctx.moveTo(-5, 0)
    ctx.lineTo(-1, 4)
    ctx.lineTo(5, -4)
    ctx.stroke()
  } else {
    ctx.moveTo(-7, 4)
    ctx.lineTo(-4, -3)
    ctx.lineTo(0, -6)
    ctx.lineTo(4, -4)
    ctx.lineTo(7, 4)
    ctx.lineTo(3, 4)
    ctx.lineTo(2, 0)
    ctx.lineTo(0, -2)
    ctx.lineTo(-2, 0)
    ctx.lineTo(-3, 4)
    ctx.fill()
  }
  ctx.restore()
}

function scaleAndCompass(
  ctx: CanvasRenderingContext2D,
  frame: Point,
  center: Point,
  scale: number,
  metres: number,
) {
  ctx.save()
  ctx.translate(center.x * scale, center.z * scale)
  ctx.font = 'bold 11px Georgia'
  ctx.textAlign = 'center'
  ctx.fillStyle = ink
  ctx.strokeStyle = '#fff1d2'
  ctx.lineWidth = 2.5
  const width = metres * scale
  const label = metres + ' m'
  ctx.save()
  ctx.translate(15 - frame.x, frame.z - 18)
  ctx.strokeText(label, width / 2, -4)
  ctx.fillText(label, width / 2, -4)
  ctx.strokeRect(0, 0, width, 3)
  ctx.fillRect(0, 0, width, 3)
  ctx.fillStyle = '#fff1d2'
  for (let i = 1; i < 5; i += 2) ctx.fillRect((i * width) / 5, 0.6, width / 5, 1.8)
  ctx.restore()

  // Draw the rose under the pins so it can't obscure a destination.
  ctx.translate(frame.x - 30, 39 - frame.z)
  ctx.fillStyle = ink
  ctx.strokeText('N', 0, -21)
  ctx.fillText('N', 0, -21)
  disc(ctx, 15, '#fff1d2df', ink, 0.8)
  ctx.lineJoin = 'round'
  ctx.stroke(new Path2D('M-10.5 -10.5 L10.5 10.5 M-10.5 10.5 L10.5 -10.5'))
  const point = new Path2D('M-3.5 -3.5 L0 -19 3.5 -3.5 0 0Z')
  const half = new Path2D('M-3.5 -3.5 L0 -19 0 0Z')
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = '#fff1d2'
    ctx.fill(point)
    ctx.stroke(point)
    ctx.fillStyle = i === 0 ? '#b44a2b' : ink
    ctx.fill(half)
    ctx.rotate(Math.PI / 2)
  }
  disc(ctx, 2.2, '#fff1d2', ink)
  ctx.restore()
}

// Join the same pairs of tangent circles used by the collision model.
// All contours wind in the same direction, so the fill merges them.
const outlines = new WeakMap<CavePlan, Path2D>()
function outline(plan: CavePlan) {
  const cached = outlines.get(plan)
  if (cached) return cached
  const path = new Path2D()
  for (const { a, b, ux, uz, slope } of plan.segments) {
    const heading = Math.atan2(uz, ux),
      side = Math.acos(-slope)
    const start = heading + side,
      end = heading - side
    path.moveTo(a.x + a.radius * Math.cos(start), a.z + a.radius * Math.sin(start))
    path.arc(a.x, a.z, a.radius, start, end)
    path.arc(b.x, b.z, b.radius, end, start)
    path.closePath()
  }
  outlines.set(plan, path)
  return path
}

function cavernPlan(
  ctx: CanvasRenderingContext2D,
  room: Dungeon,
  scale: number,
  large: boolean,
  center: Point,
  heading: number,
  frame: Point,
) {
  ctx.fillStyle = large ? '#ebd3a5' : '#211b27'
  ctx.fillRect(center.x * scale - frame.x, center.z * scale - frame.z, 2 * frame.x, 2 * frame.z)
  ctx.save()
  ctx.scale(scale, scale)
  ctx.lineJoin = ctx.lineCap = 'round'
  const { x: gateX, z: gateZ } = room.plan.gate
  const earth = ctx.createLinearGradient(0, gateZ, 0, 0)
  const shape = outline(room.plan)
  function layer(outset: number, color: string) {
    ctx.strokeStyle = color
    ctx.lineWidth = outset / scale
    ctx.stroke(shape)
  }
  if (large) {
    earth.addColorStop(0, '#774433')
    earth.addColorStop(0.5, '#9a5c3a')
    earth.addColorStop(1, '#bb7848')
    layer(21, '#c29c6c')
    layer(19, '#ebd3a5')
    layer(11, '#ac784a')
    layer(9, '#ffeac2')
    layer(3, ink)
  } else {
    earth.addColorStop(0, '#805875')
    earth.addColorStop(0.5, '#85513c')
    earth.addColorStop(1, '#ac7651')
    layer(50, '#352837')
    layer(47, '#291e2b')
    layer(26, '#473040')
    layer(23, '#312332')
    layer(6, '#cb9163')
  }
  ctx.fillStyle = earth
  ctx.fill(shape)
  ctx.fillStyle = large ? ink : '#322532'
  for (const { x, z, radius } of room.plan.obstacles) {
    ctx.beginPath()
    ctx.arc(x, z, radius, 0, TAU)
    ctx.fill()
  }
  ctx.restore()
  if (large) scaleAndCompass(ctx, frame, center, scale, 20)
  else {
    for (const fire of room.plan.torchSites) {
      if (Math.abs(fire.x - center.x) > 45 || Math.abs(fire.z - center.z) > 45) continue
      ctx.save()
      ctx.translate(fire.x * scale, fire.z * scale)
      ctx.shadowColor = '#ff921b'
      ctx.shadowBlur = 8
      disc(ctx, 3.64, '#ffd77c', '#e47727', 0.85)
      ctx.restore()
    }
  }
  if (!room.freed) {
    ctx.fillStyle = '#ffe2a3'
    ctx.fillRect((gateX - 5.65) * scale, gateZ * scale - 1, 11.3 * scale, 2)
  }
  // Only secondary landmarks go here. The active objective is drawn above
  // the rim with the same waypoint as the savanna.
  function pin(p: Point) {
    const k = large ? 1 : Math.min(1, 108 / (scale * distance(center, p)))
    return { x: (center.x + (p.x - center.x) * k) * scale, z: (center.z + (p.z - center.z) * k) * scale }
  }
  if (!room.freed) {
    const exit = pin(caveExit)
    caveIcon(ctx, exit.x, exit.z, large ? 8 : 17, false, heading)
  } else if (room.rescuedAnimal) {
    const dot = pin(room.rescuedAnimal)
    ctx.save()
    ctx.translate(dot.x, dot.z)
    disc(ctx, large ? 6 : 11, '#85ffbd', ink, 2)
    ctx.restore()
  }
  if (large) {
    ctx.fillStyle = ink
    ctx.font = 'bold 11px Georgia'
    // Both labels face inward, away from the paper edges on narrow screens.
    const side = Math.sign(gateX)
    ctx.textAlign = side > 0 ? 'left' : 'right'
    ctx.fillText('Exit', side * (6 * scale + 15), 4)
    ctx.textAlign = side > 0 ? 'right' : 'left'
    ctx.fillText(
      room.freed ? 'Rescued' : 'Rescue',
      gateX * scale - side * (6 * scale + 15),
      (gateZ - 2) * scale + 4,
    )
    ctx.textAlign = 'start'
  }
}

export class Atlas {
  private tiles = new Map<string, HTMLCanvasElement>()
  private pending: Tile[] = []
  private pixels = new ImageData(tileSize, tileSize)
  private center?: Point
  private chartDirty = true
  private wet = false
  private radar = document.querySelector<HTMLCanvasElement>('#radar')!
  private chart = document.querySelector<HTMLCanvasElement>('#chart')!
  private compass = document.querySelector<HTMLCanvasElement>('#compass')!
  private hud = document.getElementById('hud')!
  private mini = document.getElementById('mini')!
  private hint = document.querySelector<HTMLElement>('#waypoint')!
  private goal?: Waypoint
  private camp?: Point
  private campPin?: Point
  private merchant?: Merchant
  private merchantPin?: Point
  private readonly patients: Point[] = []
  private readonly caves: Caves
  private indoor = false
  constructor(caves: Caves) {
    this.caves = caves
    this.compass.height = 116
    // Match the canvas to the strip so extra width reveals more bearings
    // without stretching the lettering or waypoint.
    new ResizeObserver(([entry]) => {
      if (!entry) return
      const { width, height } = entry.contentRect
      if (width && height) this.compass.width = Math.round((width * this.compass.height) / height)
    }).observe(this.compass)
    document.getElementById('recenter')!.onclick = () => this.recenter()
    new ResizeObserver(() => {
      this.chartDirty = true
    }).observe(this.chart)
    let drag: { id: number; x: number; y: number; origin: Point; units: Point; moved: boolean } | undefined
    this.chart.onpointerdown = (e) => {
      if (this.indoor || !this.center || drag || e.button !== 0) return
      this.chart.setPointerCapture(e.pointerId)
      const rect = this.chart.getBoundingClientRect()
      const span = this.chartSpan()
      const units = { x: (2 * span.x) / rect.width, z: (2 * span.z) / rect.height }
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, origin: this.center, units, moved: false }
    }
    this.chart.onpointermove = (e) => {
      if (drag?.id !== e.pointerId) return
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y
      if (!drag.moved && Math.hypot(dx, dy) < 5) return
      this.center = {
        x: drag.origin.x - dx * drag.units.x,
        z: drag.origin.z - dy * drag.units.z,
      }
      drag.moved = true
      this.wet = false
      this.chartDirty = true
    }
    this.chart.onlostpointercapture = () => {
      drag = undefined
    }
    this.chart.onpointerup = (e) => {
      if (drag?.id !== e.pointerId || drag.moved) return
      const rect = this.chart.getBoundingClientRect()
      const span = this.chartSpan()
      const p = {
        x: drag.origin.x + ((e.clientX - rect.left) / rect.width - 0.5) * 2 * span.x,
        z: drag.origin.z + ((e.clientY - rect.top) / rect.height - 0.5) * 2 * span.z,
      }
      const site = region(cell(p.x), cell(p.z)).cave
      const caveDistance = site ? distance(site.mouth, p) : Infinity
      const patient = this.patients.find((a) => distance(a, p) < Math.min(caveDistance, 9))
      const camp = this.camp && this.campPin && distance(this.campPin, p) < 10 ? this.camp : undefined
      if (this.merchantPin && distance(this.merchantPin, p) < 11) {
        if (this.goal) this.goal = undefined
        else this.trackMerchant()
        this.chartDirty = true
        return
      }
      if (camp) {
        p.x = camp.x
        p.z = camp.z
      } else if (patient) {
        p.x = patient.x
        p.z = patient.z
      } else if (site && caveDistance < 9) Object.assign(p, site.mouth)
      this.wet = !this.goal && lakeDistance(p.x, p.z) < 1
      this.goal = this.goal || this.wet ? undefined : { ...p, patient: !camp && !!patient, camp: !!camp }
      this.chartDirty = true
    }
  }

  setMerchant(merchant?: Merchant) {
    this.merchant = merchant
    this.merchantPin = undefined
    if (this.goal?.merchant) this.goal = undefined
    this.chartDirty = true
  }

  get hasMerchant() {
    return !!this.merchant
  }

  trackMerchant() {
    if (!this.merchant) return
    const { x, z } = this.merchant
    this.goal = { x, z, merchant: true }
    this.wet = false
    this.chartDirty = true
  }

  recenter() {
    this.center = undefined
    this.pending.length = 0
    this.wet = false
    this.chartDirty = true
  }

  private chartSpan() {
    const units = 2 * chartResolution * chartScale
    return { x: this.chart.width / units, z: this.chart.height / units }
  }

  private makeTile({ ix, iz, key }: Tile, large: boolean) {
    let tile: HTMLCanvasElement
    if (this.tiles.size >= tileLimit) {
      const oldest = this.tiles.keys().next().value!
      tile = this.tiles.get(oldest)!
      this.tiles.delete(oldest)
    } else {
      tile = document.createElement('canvas')
      tile.width = tile.height = tileSize
    }
    paper(ix, iz, tile, this.pixels, large)
    this.tiles.set(key, tile)
    return tile
  }

  private prepareTiles(deadline: number) {
    while (this.pending.length && performance.now() < deadline) this.makeTile(this.pending.pop()!, true)
  }

  private paint(ctx: CanvasRenderingContext2D, center: Point, large: boolean, scale: number, span: Point) {
    const size = REGION * scale
    this.pending.length = 0
    const view = mapTiles(center, span, large)
    // Protect the whole window before recycling any canvas, even on a big jump.
    for (const { key } of view) {
      const tile = this.tiles.get(key)
      if (!tile) continue
      this.tiles.delete(key)
      this.tiles.set(key, tile)
    }
    for (const entry of view) {
      const { ix, iz, key, gap } = entry
      const cached = this.tiles.get(key)
      if (gap > 0) {
        if (!cached) this.pending.push(entry)
        continue
      }
      const tile = cached ?? this.makeTile(entry, large)
      // A fraction of overlap keeps rotated edges opaque on the radar.
      ctx.drawImage(tile, (ix - 0.5) * size - 0.4, (iz - 0.5) * size - 0.4, size + 0.8, size + 0.8)
    }
    // Pop the nearest missing tiles first, even if the drag reverses.
    this.pending.sort((a, b) => b.gap - a.gap)
  }

  update(player: Player, yaw: number, large: boolean, wildlife: Wildlife) {
    // The world is paused while the map is open. Spend at most a few
    // milliseconds starting nearby tiles, always after visible work.
    const deadline = large ? performance.now() + 3 : 0
    if (large && !this.chartDirty) {
      this.prepareTiles(deadline)
      return
    }
    const focus = player.focus
    const room = player.dungeon
    if (this.camp !== player.camp) {
      if (this.goal?.camp) this.goal = undefined
      this.camp = player.camp
      this.campPin = undefined
    }
    if (!!room !== this.indoor) {
      this.indoor = !!room
      this.center = undefined
      this.chart.classList.toggle('indoor', this.indoor)
      this.chart.setAttribute('aria-describedby', room ? 'waypoint' : 'map-instructions waypoint')
      document.getElementById('map-title')!.textContent = room ? 'Torchlight Hollow' : 'Savanna Map'
      document.getElementById('recenter')!.hidden = this.indoor
    }
    if (
      !room &&
      this.goal &&
      (distance(focus, this.goal) < 2 ||
        (this.goal.patient && !wildlife.patientAt(cell(this.goal.x), cell(this.goal.z))))
    )
      this.goal = undefined
    if (this.goal?.merchant && this.merchant) {
      this.goal.x = this.merchant.x
      this.goal.z = this.merchant.z
      if (this.merchant.waiting) this.goal = undefined
    }
    const goal = activeWaypoint(this.goal, room)
    if (!large) {
      if (this.hud.hidden) return
      if (!this.compass.hidden) this.drawCompass(focus, yaw, goal)
      if (this.mini.hidden) return
    }
    let frame = { x: 180, z: 180 }
    if (large) {
      const { width, height } = this.chart.getBoundingClientRect()
      if (!width || !height) return
      this.chartDirty = false
      frame = chartFrame(width, height)
      const w = 2 * frame.x * chartResolution
      const h = 2 * frame.z * chartResolution
      if (this.chart.width !== w) this.chart.width = w
      if (this.chart.height !== h) this.chart.height = h
    }
    const ctx = (large ? this.chart : this.radar).getContext('2d')!
    const cave = room && large ? caveView(room.plan, frame) : undefined
    const scale = cave?.scale ?? (room ? 4.1 : large ? chartScale : radarScale)
    const heading = large ? 0 : yaw
    ctx.save()
    if (large) ctx.scale(chartResolution, chartResolution)
    ctx.translate(frame.x, frame.z)
    ctx.clearRect(-frame.x, -frame.z, 2 * frame.x, 2 * frame.z)
    ctx.save()
    if (!large) {
      disc(ctx, 169, '#332a1ad9', '#f9d791', 3)
      disc(ctx, radarRadius, ink, '#efc485', 2)
      ctx.clip()
    }
    ctx.rotate(heading)
    const center = !large ? focus : (cave?.center ?? (this.center ??= { x: focus.x, z: focus.z }))
    ctx.translate(-center.x * scale, -center.z * scale)
    if (room) cavernPlan(ctx, room, scale, large, center, heading, frame)
    else {
      const span = large ? this.chartSpan() : { x: 32, z: 32 }
      this.paint(ctx, center, large, scale, span)
      if (large) scaleAndCompass(ctx, frame, center, scale, 50)
      const reach = large ? span : { x: 84, z: 84 }
      this.patients.length = 0
      for (let i = cell(center.x - reach.x); i <= cell(center.x + reach.x); i++)
        for (let j = cell(center.z - reach.z); j <= cell(center.z + reach.z); j++) {
          const patient = wildlife.patientAt(i, j)
          if (patient && (large || distance(center, patient) <= 55)) this.patients.push(patient)
          const cave = region(i, j).cave
          if (!cave) continue
          if (goal && goal.x === cave.mouth.x && goal.z === cave.mouth.z) continue
          const d = distance(center, cave.mouth)
          if (!large && d > reach.x) continue
          const rim = cave.mouth.z < center.z && Math.abs(cave.mouth.x - center.x) < d * 0.22 ? 101 : 131
          const factor = large ? 1 : Math.min(1, rim / (scale * d))
          caveIcon(
            ctx,
            (center.x + (cave.mouth.x - center.x) * factor) * scale,
            (center.z + (cave.mouth.z - center.z) * factor) * scale,
            large ? 9 : 22,
            this.caves.cleared.has(cave.id),
            heading,
          )
        }
      for (const p of this.patients) {
        if (goal?.patient && goal.x === p.x && goal.z === p.z) continue
        const dx = p.x - center.x,
          dz = p.z - center.z
        const d = Math.hypot(dx, dz)
        const rim = dz < 0 && Math.abs(dx) < d * 0.26 ? 99 : 126
        const factor = large ? 1 : Math.min(1, rim / (scale * d))
        patientIcon(
          ctx,
          (center.x + dx * factor) * scale,
          (center.z + dz * factor) * scale,
          large ? 8 : 22,
          heading,
        )
      }
    }
    if (!room && this.camp && !goal?.camp) {
      const pin = campIcon(ctx, focus, this.camp, scale, large, heading)
      if (large) this.campPin = pin
    }
    if (!room && this.merchant && !goal?.merchant) {
      const d = distance(focus, this.merchant)
      const north = this.merchant.z < focus.z && Math.abs(this.merchant.x - focus.x) < 0.31 * d
      const factor = large ? scale : Math.min(scale, (north ? 99 : 121) / Math.max(0.01, d))
      const x = focus.x * scale + (this.merchant.x - focus.x) * factor
      const z = focus.z * scale + (this.merchant.z - focus.z) * factor
      const r = large ? 10 : 22
      const lift = d * scale < 2.2 * r
      ctx.save()
      ctx.translate(x, z)
      ctx.rotate(-heading)
      ctx.scale(r / 10, r / 10)
      if (lift) {
        ctx.fillStyle = '#225e54'
        ctx.fill(new Path2D('M0 0L-5 -21H5Z'))
        ctx.translate(0, -24)
      }
      merchantBadge(ctx)
      if (large) {
        this.merchantPin = { x: x / scale, z: (z - (lift ? 24 : 0)) / scale }
        ctx.font = 'bold 11px Georgia'
        ctx.textAlign = 'center'
        ctx.strokeStyle = '#fff4d6'
        ctx.lineWidth = 2.8
        ctx.strokeText('Nia', 0, -13)
        ctx.fillStyle = '#174844'
        ctx.fillText('Nia', 0, -13)
      }
      ctx.restore()
    }
    if (!player.mounted) {
      ctx.save()
      ctx.translate(player.cat.x * scale, player.cat.z * scale)
      disc(ctx, large ? 2 : 9, '#ffb934', ink, 2)
      ctx.restore()
    }
    ctx.restore()
    if (large) {
      if (goal) {
        const pin = chartWaypoint(center, goal, scale, frame)
        ctx.save()
        ctx.translate(pin.x, pin.z)
        const lift = goal.camp && pin.z - 30 > -frame.z && distance(focus, goal) * scale < 23
        waypointDot(ctx, goal, chartPinRadius, lift)
        ctx.restore()
      }
      ctx.translate((focus.x - center.x) * scale, (focus.z - center.z) * scale)
    } else {
      this.drawRadarRim(ctx, focus, heading, scale, goal)
      ctx.rotate(heading)
    }
    ctx.rotate(-focus.yaw)
    if (large) {
      const size = room ? 0.33 : 0.42
      ctx.scale(size, size)
    } else if (room) ctx.scale(0.7, 0.7)
    ctx.shadowColor = '#210d0abc'
    ctx.shadowBlur = 6
    ctx.shadowOffsetY = 3
    ctx.fillStyle = '#fff9d8'
    ctx.strokeStyle = ink
    ctx.lineWidth = 3.5
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(0, -25)
    ctx.lineTo(17, 19)
    ctx.lineTo(0, 10)
    ctx.lineTo(-17, 19)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    if (large) {
      const hint = room
        ? room.freed
          ? 'Animal freed · Return to the entrance'
          : 'Reach the gate to free the ' + room.animals[0]!.herd.species
        : this.wet
          ? 'Choose a spot on dry land'
          : goal?.merchant
            ? 'Following Nia, the travelling merchant'
            : ''
      if (this.hint.textContent !== hint) this.hint.textContent = hint
    }
    ctx.restore()
    if (large) this.prepareTiles(deadline)
  }

  private drawRadarRim(
    ctx: CanvasRenderingContext2D,
    focus: Point,
    heading: number,
    scale: number,
    goal?: Waypoint,
  ) {
    ctx.save()
    // Draw the selected mark over the vignette and rim, but under the rider.
    const pin = goal && radarWaypoint(focus, goal, scale)
    this.mini.classList.toggle('has-waypoint', !!pin)
    const vignette = ctx.createRadialGradient(0, 0, 75, 0, 0, radarRadius)
    vignette.addColorStop(0, '#2d170700')
    vignette.addColorStop(1, '#2d170786')
    ctx.fillStyle = vignette
    ctx.beginPath()
    ctx.arc(0, 0, radarRadius - 1, 0, TAU)
    ctx.fill()
    ctx.rotate(heading)
    for (let i = 0; i < 32; i++) {
      ctx.fillStyle = '#f6deab'
      ctx.fillRect(-1, -166, 2, i % 8 === 0 ? 13 : 5)
      ctx.rotate(TAU / 32)
    }
    ctx.save()
    // Keep north on its bearing and slide it inward for a waypoint on the rim.
    const north = -149 + (pin ? 42 * smooth(72, 20, Math.hypot(pin.x, pin.z + radarRadius)) : 0)
    if (pin) ctx.globalAlpha = smooth(26, 44, Math.hypot(pin.x, pin.z - north))
    ctx.translate(0, north)
    ctx.rotate(-heading)
    disc(ctx, 22, '#352219', '#ffe3aa', 2.5)
    ctx.font = 'bold 25px Georgia'
    ctx.textAlign = 'center'
    ctx.fillStyle = '#fff0c1'
    ctx.fillText('N', 0, 9)
    ctx.restore()
    if (pin && goal) {
      ctx.save()
      ctx.translate(pin.x, pin.z)
      ctx.rotate(-heading)
      waypointDot(ctx, goal, 20, goal.camp && Math.hypot(pin.x, pin.z) < 46)
      ctx.restore()
    }
    ctx.restore()
  }

  private drawCompass(focus: Point, yaw: number, goal?: Waypoint) {
    const ctx = this.compass.getContext('2d')!
    const half = this.compass.width / 4
    // Show at most 120 degrees on either side, even in wide landscape views.
    const spacing = Math.max(3.2, half / 120)
    const range = half / spacing
    ctx.save()
    ctx.scale(2, 2)
    ctx.translate(half, 0)
    ctx.clearRect(-half, 0, 2 * half, 58)
    const degrees = ((((-yaw * 360) / TAU) % 360) + 360) % 360
    const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
    ctx.fillStyle = '#fff9dc'
    ctx.textAlign = 'center'
    for (let i = Math.ceil((degrees - range) / 5) * 5; i <= degrees + range; i += 5) {
      const dx = (i - degrees) * spacing
      ctx.globalAlpha = Math.min(1, (half - Math.abs(dx)) / 56)
      if (i % 45 === 0) {
        ctx.font = i % 90 === 0 ? 'bold 16px Georgia' : '12px Georgia'
        ctx.fillText(directions[(i / 45 + 8) % 8]!, dx, 17)
      }
      ctx.fillRect(dx - 0.6, 26, 1.2, i % 15 === 0 ? 8 : 4)
    }
    ctx.globalAlpha = 1
    ctx.fillStyle = '#ffcf73'
    ctx.beginPath()
    ctx.moveTo(-4, 45)
    ctx.lineTo(0, 39)
    ctx.lineTo(4, 45)
    ctx.lineTo(0, 51)
    ctx.fill()
    if (goal) {
      ctx.translate(compassWaypoint(focus, goal, yaw, half, spacing), 27)
      waypointDot(ctx, goal, compassPinRadius)
    }
    ctx.restore()
  }
}
