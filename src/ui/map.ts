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
import { distance, randomSeed, TAU, type Point } from '../game/math.ts'
import type { Caves, Dungeon } from '../game/dungeon.ts'
import type { CavePlan } from '../game/passage.ts'
import type { Player } from '../game/player.ts'
import type { Wildlife } from '../game/wildlife.ts'

const radius = 158
const ink = '#4d371f'
const tileSize = REGION * 3
const palette = [
  [44, 117, 129],
  [76, 149, 150],
  [240, 205, 136],
  [171, 156, 88],
  [201, 162, 94],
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

function paper(ix: number, iz: number, map: HTMLCanvasElement, image: ImageData) {
  const area = region(ix, iz)
  const s = tileSize
  const ctx = map.getContext('2d')!
  ctx.resetTransform()
  const rand = randomSeed(seedAt(ix, iz, 918))
  const px = s / REGION
  for (let i = 0; i < s * s; i++) {
    const x = area.x + ((i % s) + 0.5 - s / 2) / px,
      z = area.z + (Math.floor(i / s) + 0.5 - s / 2) / px
    const d = lakeDistance(x, z)
    const v =
      Math.sin(x * 0.31) * Math.sin(z * 0.29) +
      0.5 * Math.sin(0.53 * x + z * 0.44) +
      Math.sin(0.19 * x - 0.14 * z)
    const tint = rand() * 17 - 9 + v * 5
    const [r, g, b] = palette[d < 0.97 ? 0 : d < 1.014 ? 1 : d < 1.071 ? 2 : d < 1.23 ? 3 : 4]
    const wet = d > 1.23 ? moisture(x, z) : 0
    image.data[4 * i] = r + tint - wet * 18
    image.data[4 * i + 1] = g + tint + 4 * wet
    image.data[4 * i + 2] = b + tint
    image.data[4 * i + 3] = 255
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
    ctx.lineWidth = 1.48
    ctx.strokeStyle = '#976631'
    ctx.stroke()
    ctx.lineWidth = 1.04
    ctx.strokeStyle = '#ffdc8a'
    ctx.stroke()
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
  for (const tree of area.trees) {
    if (oldBaobab(tree)) {
      landmark(ctx, tree, 'baobab')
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
function marker(ctx: CanvasRenderingContext2D, x: number, z: number) {
  ctx.save()
  ctx.translate(x, z)
  ctx.rotate(Math.PI / 4)
  ctx.fillStyle = '#fff0a8'
  ctx.fillRect(-6, -6, 12, 12)
  ctx.fillStyle = '#ae481d'
  ctx.fillRect(-4, -4, 8, 8)
  ctx.restore()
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
  // Lift the badge above the player arrow at camp. The pin still touches
  // the true location and a distant camp stays on the rim of the radar.
  if (d * scale < r * 2.35) {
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
  ctx.restore()
  return { x: x / scale, z: (z - (d * scale < r * 2.35 ? 2.4 * r : 0)) / scale }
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
) {
  ctx.fillStyle = '#211b27'
  ctx.fillRect(center.x * scale - 180, center.z * scale - 180, 360, 360)
  ctx.save()
  ctx.scale(scale, scale)
  ctx.lineJoin = ctx.lineCap = 'round'
  const { x: gateX, z: gateZ } = room.plan.gate
  const earth = ctx.createLinearGradient(0, gateZ, 0, 0)
  earth.addColorStop(0, '#805875')
  earth.addColorStop(0.5, '#85513c')
  earth.addColorStop(1, '#ac7651')
  const shape = outline(room.plan)
  function layer(outset: number, color: string) {
    ctx.strokeStyle = color
    ctx.lineWidth = outset / scale
    ctx.stroke(shape)
  }
  layer(large ? 21 : 50, '#352837')
  layer(large ? 19 : 47, '#291e2b')
  layer(large ? 11 : 26, '#473040')
  layer(large ? 9 : 23, '#312332')
  layer(large ? 3 : 6, '#cb9163')
  ctx.fillStyle = earth
  ctx.fill(shape)
  ctx.fillStyle = '#322532'
  for (const { x, z, radius } of room.plan.obstacles) {
    ctx.beginPath()
    ctx.arc(x, z, radius, 0, TAU)
    ctx.fill()
  }
  ctx.restore()
  if (!large)
    for (const fire of room.plan.torchSites) {
      if (Math.abs(fire.x - center.x) > 45 || Math.abs(fire.z - center.z) > 45) continue
      ctx.save()
      ctx.translate(fire.x * scale, fire.z * scale)
      ctx.shadowColor = '#ff921b'
      ctx.shadowBlur = 8
      disc(ctx, 3.64, '#ffd77c', '#e47727', 0.85)
      ctx.restore()
    }
  if (!room.freed) {
    ctx.fillStyle = '#ffe2a3'
    ctx.fillRect((gateX - 5.65) * scale, gateZ * scale - 1, 11.3 * scale, 2)
  }
  // Pin distant objectives just inside the compass ring.
  function pin(p: Point) {
    const k = large ? 1 : Math.min(1, 108 / (scale * distance(center, p)))
    return { x: (center.x + (p.x - center.x) * k) * scale, z: (center.z + (p.z - center.z) * k) * scale }
  }
  const animal = room.animals[0]
  if (animal) {
    const dot = pin(animal)
    ctx.save()
    ctx.translate(dot.x, dot.z)
    disc(ctx, large ? 6 : 11, room.freed ? '#85ffbd' : '#ffab3a', ink, 2)
    ctx.restore()
  }
  const exit = pin({ x: 0, z: 0 })
  caveIcon(ctx, exit.x, exit.z, large ? 8 : 17, false, heading)
  if (large) {
    ctx.fillStyle = '#ffeab7'
    ctx.font = 'bold 11px Georgia'
    ctx.fillText('Exit', 18, 4)
    ctx.fillText(room.freed ? 'Rescued' : 'Rescue', gateX * scale + 18, (gateZ - 2) * scale + 4)
    ctx.save()
    ctx.translate(center.x * scale, center.z * scale)
    ctx.fillRect(-157, 150, 20 * scale, 1)
    ctx.fillRect(-157, 147, 1, 6)
    ctx.fillRect(-157 + 20 * scale, 147, 1, 6)
    ctx.textAlign = 'center'
    ctx.fillText('20 m', -157 + 10 * scale, 144)
    ctx.restore()
  }
}

export class Atlas {
  private tiles = new Map<string, HTMLCanvasElement>()
  private pixels = new ImageData(tileSize, tileSize)
  private center?: Point
  private wet = false
  private radar = document.querySelector<HTMLCanvasElement>('#radar')!
  private chart = document.querySelector<HTMLCanvasElement>('#chart')!
  private compass = document.querySelector<HTMLCanvasElement>('#compass')!
  private hud = document.getElementById('hud')!
  private mini = document.getElementById('mini')!
  private hint = document.querySelector<HTMLElement>('#waypoint')!
  private goal?: Point & { patient?: boolean; camp?: boolean }
  private camp?: Point
  private campPin?: Point
  private readonly patients: Point[] = []
  private readonly caves: Caves
  private indoor = false
  constructor(caves: Caves) {
    this.caves = caves
    this.compass.width = 680
    this.compass.height = 116
    document.getElementById('recenter')!.onclick = () => {
      this.center = undefined
      this.wet = false
    }
    let drag: { id: number; x: number; y: number; origin: Point; moved: boolean } | undefined
    this.chart.onpointerdown = (e) => {
      if (this.indoor || !this.center || drag || e.button !== 0) return
      this.chart.setPointerCapture(e.pointerId)
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, origin: this.center, moved: false }
    }
    this.chart.onpointermove = (e) => {
      if (drag?.id !== e.pointerId) return
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y
      if (!drag.moved && Math.hypot(dx, dy) < 5) return
      const ratio = (2 * radius) / this.chart.getBoundingClientRect().width
      this.center = { x: drag.origin.x - dx * ratio, z: drag.origin.z - dy * ratio }
      drag.moved = true
      this.wet = false
    }
    this.chart.onlostpointercapture = () => {
      drag = undefined
    }
    this.chart.onpointerup = (e) => {
      if (drag?.id !== e.pointerId || drag.moved) return
      const rect = this.chart.getBoundingClientRect()
      const p = {
        x: drag.origin.x + ((e.clientX - rect.left) / rect.width - 0.5) * 2 * radius,
        z: drag.origin.z + ((e.clientY - rect.top) / rect.height - 0.5) * 2 * radius,
      }
      const site = region(cell(p.x), cell(p.z)).cave
      const caveDistance = site ? distance(site.mouth, p) : Infinity
      const patient = this.patients.find((a) => distance(a, p) < Math.min(caveDistance, 9))
      const camp = this.camp && this.campPin && distance(this.campPin, p) < 10 ? this.camp : undefined
      if (camp) {
        p.x = camp.x
        p.z = camp.z
      } else if (patient) {
        p.x = patient.x
        p.z = patient.z
      } else if (site && caveDistance < 9) Object.assign(p, site.mouth)
      this.wet = !this.goal && lakeDistance(p.x, p.z) < 1
      this.goal = this.goal || this.wet ? undefined : { ...p, patient: !camp && !!patient, camp: !!camp }
    }
  }

  private paint(ctx: CanvasRenderingContext2D, center: Point, span: number, scale: number) {
    for (let ix = cell(center.x - span); ix <= cell(center.x + span); ix++) {
      for (let iz = cell(center.z - span); iz <= cell(center.z + span); iz++) {
        const key = cellKey(ix, iz)
        let tile = this.tiles.get(key)
        if (!tile) {
          // Repaint the oldest canvas in place once the atlas is full.
          if (this.tiles.size >= 64) {
            const oldest = this.tiles.keys().next().value!
            tile = this.tiles.get(oldest)!
            this.tiles.delete(oldest)
          } else {
            tile = document.createElement('canvas')
            tile.width = tile.height = tileSize
          }
          paper(ix, iz, tile, this.pixels)
          this.tiles.set(key, tile)
        }
        const size = REGION * scale
        // A fraction of overlap keeps rotated edges opaque on the radar.
        ctx.drawImage(tile, (ix - 0.5) * size - 0.4, (iz - 0.5) * size - 0.4, size + 0.8, size + 0.8)
      }
    }
  }
  update(player: Player, yaw: number, large: boolean, wildlife: Wildlife) {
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
      document.getElementById('map-title')!.textContent = room ? 'Torchlight Hollow' : 'Acacia'
      document.getElementById('recenter')!.hidden = this.indoor
      document.getElementById('cave-legend')!.hidden = this.indoor
    }
    if (
      !room &&
      this.goal &&
      (distance(focus, this.goal) < 2 ||
        (this.goal.patient && !wildlife.patientAt(cell(this.goal.x), cell(this.goal.z))))
    )
      this.goal = undefined
    if (!large) {
      this.center = undefined
      this.wet = false
      if (this.hud.hidden) return
      if (!this.compass.hidden) this.drawCompass(focus, yaw)
      if (this.mini.hidden) return
    }
    const ctx = (large ? this.chart : this.radar).getContext('2d')!
    const scale = room ? (large ? 296 / -room.plan.backZ : 4.1) : large ? 180 / radius : 180 / 32
    const heading = large ? 0 : yaw
    ctx.save()
    ctx.scale(large ? 3 : 1, large ? 3 : 1)
    ctx.translate(180, 180)
    ctx.clearRect(-180, -180, 360, 360)
    ctx.save()
    if (!large) {
      disc(ctx, 169, '#332a1ad9', '#f9d791', 3)
      disc(ctx, 158, ink, '#efc485', 2)
      ctx.clip()
    }
    ctx.rotate(heading)
    const center = !large
      ? focus
      : room
        ? { x: room.plan.gate.x / 2, z: room.plan.backZ / 2 }
        : (this.center ??= { x: focus.x, z: focus.z })
    ctx.translate(-center.x * scale, -center.z * scale)
    if (room) cavernPlan(ctx, room, scale, large, center, heading)
    else {
      this.paint(ctx, center, large ? radius : 32, scale)
      const reach = large ? radius : 84
      this.patients.length = 0
      for (let i = cell(center.x - reach); i <= cell(center.x + reach); i++)
        for (let j = cell(center.z - reach); j <= cell(center.z + reach); j++) {
          const patient = wildlife.patientAt(i, j)
          if (patient && (large || distance(center, patient) <= 55)) this.patients.push(patient)
          const cave = region(i, j).cave
          if (!cave) continue
          const d = distance(center, cave.mouth)
          if (!large && d > reach) continue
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
        if (this.goal?.patient && this.goal.x === p.x && this.goal.z === p.z) continue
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
    if (!room && this.camp) {
      const pin = campIcon(ctx, focus, this.camp, scale, large, heading)
      if (large) this.campPin = pin
    }
    if (!room && this.goal && !this.goal.camp) {
      // Pin distant waypoints to the edge of the radar on narrow screens.
      const factor = large ? 1 : Math.min(1, 134 / (scale * distance(focus, this.goal)))
      const x = (focus.x + (this.goal.x - focus.x) * factor) * scale
      const z = (focus.z + (this.goal.z - focus.z) * factor) * scale
      if (this.goal.patient) {
        ctx.save()
        ctx.translate(x, z)
        const r = large ? 11 : 25
        disc(ctx, r, '#562735', '#ffefac', large ? 1.6 : 3)
        patientIcon(ctx, 0, 0, r * 0.78, heading)
        ctx.restore()
      } else marker(ctx, x, z)
    }
    if (!player.mounted) {
      ctx.save()
      ctx.translate(player.cat.x * scale, player.cat.z * scale)
      disc(ctx, large ? 2 : 9, '#ffb934', ink, 2)
      ctx.restore()
    }
    ctx.translate(focus.x * scale, focus.z * scale)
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
    ctx.restore()
    if (!large) {
      const vignette = ctx.createRadialGradient(0, 0, 75, 0, 0, 158)
      vignette.addColorStop(0, '#2d170700')
      vignette.addColorStop(1, '#2d170786')
      ctx.fillStyle = vignette
      ctx.beginPath()
      ctx.arc(0, 0, 157, 0, TAU)
      ctx.fill()
      ctx.rotate(heading)
      for (let i = 0; i < 32; i++) {
        ctx.fillStyle = '#f6deab'
        ctx.fillRect(-1, -166, 2, i % 8 === 0 ? 13 : 5)
        ctx.rotate(TAU / 32)
      }
      ctx.translate(0, -149)
      ctx.rotate(-heading)
      disc(ctx, 22, '#352219', '#ffe3aa', 2.5)
      ctx.font = 'bold 25px Georgia'
      ctx.textAlign = 'center'
      ctx.fillStyle = '#fff0c1'
      ctx.fillText('N', 0, 9)
    } else {
      ctx.fillStyle = room ? '#ffdfa0' : ink
      ctx.font = 'bold 11px Georgia'
      ctx.textAlign = 'center'
      ctx.fillText('N', 155, -143)
      ctx.beginPath()
      ctx.moveTo(155, -173)
      ctx.lineTo(149, -158)
      ctx.lineTo(155, -161)
      ctx.lineTo(161, -158)
      ctx.fill()
      if (room) {
        this.hint.textContent = room.freed
          ? 'Animal freed · Return to the entrance'
          : 'Reach the gate to free the ' + room.animals[0]!.herd.species
        ctx.restore()
        return
      }
      ctx.fillRect(-163, 162, 50 * scale, 1.2)
      ctx.fillRect(-163, 159, 1.2, 4)
      ctx.fillRect(-163 + 50 * scale, 159, 1.2, 4)
      ctx.fillText('50 m', -163 + 25 * scale, 157)
      this.hint.textContent = this.goal
        ? Math.round(distance(focus, this.goal)) + ' m away · Select again to clear'
        : this.wet
          ? 'Choose a spot on dry land'
          : 'Drag to explore · Select to mark a waypoint'
    }
    ctx.restore()
  }

  private drawCompass(focus: Point, yaw: number) {
    const ctx = this.compass.getContext('2d')!
    ctx.save()
    ctx.scale(2, 2)
    ctx.translate(170, 0)
    ctx.clearRect(-170, 0, 340, 58)
    const degrees = ((((-yaw * 360) / TAU) % 360) + 360) % 360
    const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
    ctx.fillStyle = '#fff9dc'
    ctx.textAlign = 'center'
    for (let i = -50; i < 411; i += 5) {
      const dx = (i - degrees) * 3.2
      if (Math.abs(dx) > 166) continue
      ctx.globalAlpha = Math.min(1, (166 - Math.abs(dx)) / 56)
      if (i % 45 === 0) {
        ctx.font = i % 90 === 0 ? 'bold 16px Georgia' : '12px Georgia'
        ctx.fillText(directions[(i / 45 + 8) % 8]!, dx, 17)
      }
      ctx.fillRect(dx - 0.6, 26, 1.2, i % 15 === 0 ? 8 : 4)
    }
    ctx.globalAlpha = 1
    ctx.fillStyle = '#ffcf73'
    ctx.beginPath()
    ctx.moveTo(-4, 41)
    ctx.lineTo(0, 35)
    ctx.lineTo(4, 41)
    ctx.lineTo(0, 47)
    ctx.fill()
    if (!this.indoor && this.goal) {
      const delta = Math.atan2(this.goal.x - focus.x, focus.z - this.goal.z) + yaw
      marker(ctx, Math.max(-158, Math.min(158, Math.atan2(Math.sin(delta), Math.cos(delta)) * 183)), 26)
    }
    ctx.restore()
  }
}
