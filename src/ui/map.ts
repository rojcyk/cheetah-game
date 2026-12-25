import {
  REGION,
  cell,
  cellKey,
  lakeDistance,
  moisture,
  region,
  seedAt,
  trailX,
  trailZ,
  TRAIL_X,
  TRAIL_Z,
} from '../game/terrain.ts'
import { distance, randomSeed, TAU, type Point } from '../game/math.ts'
import type { Player } from '../game/player.ts'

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
  if (area.kopje) {
    const k = area.kopje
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
  private goal?: Point
  constructor() {
    this.compass.width = 680
    this.compass.height = 116
    document.getElementById('recenter')!.onclick = () => {
      this.center = undefined
      this.wet = false
    }
    let drag: { id: number; x: number; y: number; origin: Point; moved: boolean } | undefined
    this.chart.onpointerdown = (e) => {
      if (!this.center || drag || e.button !== 0) return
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
      this.wet = !this.goal && lakeDistance(p.x, p.z) < 1
      this.goal = this.goal || this.wet ? undefined : p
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
  update(player: Player, yaw: number, large: boolean) {
    const focus = player.focus
    if (this.goal && distance(focus, this.goal) < 2) this.goal = undefined
    if (!large) {
      this.center = undefined
      this.wet = false
      if (this.hud.hidden) return
      if (!this.compass.hidden) this.drawCompass(focus, yaw)
      if (this.mini.hidden) return
    }
    const ctx = (large ? this.chart : this.radar).getContext('2d')!
    const scale = large ? 180 / radius : 180 / 32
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
    const center = large ? (this.center ??= { x: focus.x, z: focus.z }) : focus
    ctx.translate(-center.x * scale, -center.z * scale)
    this.paint(ctx, center, large ? radius : 32, scale)
    if (this.goal) {
      // Pin distant waypoints to the edge of the radar on narrow screens.
      const factor = large ? 1 : Math.min(1, 134 / (scale * distance(focus, this.goal)))
      marker(
        ctx,
        (focus.x + (this.goal.x - focus.x) * factor) * scale,
        (focus.z + (this.goal.z - focus.z) * factor) * scale,
      )
    }
    if (!player.mounted) {
      ctx.save()
      ctx.translate(player.cat.x * scale, player.cat.z * scale)
      disc(ctx, large ? 2 : 9, '#ffb934', ink, 2)
      ctx.restore()
    }
    ctx.translate(focus.x * scale, focus.z * scale)
    ctx.rotate(-focus.yaw)
    if (large) ctx.scale(0.42, 0.42)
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
      ctx.fillStyle = ink
      ctx.font = 'bold 11px Georgia'
      ctx.textAlign = 'center'
      ctx.fillText('N', 155, -143)
      ctx.beginPath()
      ctx.moveTo(155, -173)
      ctx.lineTo(149, -158)
      ctx.lineTo(155, -161)
      ctx.lineTo(161, -158)
      ctx.fill()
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
    if (this.goal) {
      const delta = Math.atan2(this.goal.x - focus.x, focus.z - this.goal.z) + yaw
      marker(ctx, Math.max(-158, Math.min(158, Math.atan2(Math.sin(delta), Math.cos(delta)) * 183)), 26)
    }
    ctx.restore()
  }
}
