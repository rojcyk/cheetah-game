import * as T from 'three'
import { Player } from '../game/player.ts'
import type { Look } from '../game/wardrobe.ts'
import { Cheetah } from '../models/cheetah.ts'
import { Rider } from '../models/rider.ts'

export function studio() {
  const scene = new T.Scene()
  const key = new T.DirectionalLight(0xffeed9, 2.1)
  key.position.set(4, 5, -4)
  const rim = new T.DirectionalLight(0xffe6b5, 2.25)
  rim.position.set(-2, 3, 3)
  scene.add(key, rim, new T.HemisphereLight(0xfffaff, 0xffd0b1, 1.94))
  return scene
}

// Independent fitting room. Never pose the actual player
// for a preview, even while dismounted, jumping or inside a tent.
export class Portrait {
  private scene = studio()
  private camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 30)
  private player = new Player()
  private rider: Rider
  private cat: Cheetah
  private renderer: T.WebGLRenderer
  private angle = 0.655
  private dirty = true

  constructor(canvas: HTMLCanvasElement, look: Look) {
    this.renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true })
    this.player.relocate({ x: 0, z: 0 }, 0)
    this.rider = new Rider(look)
    this.cat = new Cheetah(look.skin)
    this.scene.add(this.cat.root, this.rider.root)
    let drag: { id: number; x: number; angle: number } | undefined
    canvas.onpointerdown = (e) => {
      if (drag || e.button !== 0) return
      canvas.setPointerCapture(e.pointerId)
      drag = { id: e.pointerId, x: e.clientX, angle: this.angle }
    }
    canvas.onpointermove = (e) => {
      if (drag?.id !== e.pointerId) return
      this.angle = drag.angle + ((e.clientX - drag.x) * 5) / canvas.clientWidth
      this.dirty = true
    }
    canvas.onlostpointercapture = () => {
      drag = undefined
    }
    new ResizeObserver(() => {
      this.dirty = true
    }).observe(canvas)
  }

  wear(look: Look, reset = false) {
    this.cat = this.cat.withSkin(look.skin)
    this.rider.wear(look)
    if (reset) this.angle = 0.655
    this.dirty = true
  }

  hide() {
    // Drop the multisampled backing store while the game is running.
    // Retain the compiled programs so reopening doesn't stall on shaders.
    this.renderer.setSize(1, 1, false)
  }

  prepare() {
    // Queue the four shader variants while the world is loading. WebKit also
    // does work on the first real draw, so finish on a one-pixel canvas.
    this.hide()
    this.renderer.compile(this.scene, this.camera)
    return () => this.render(1)
  }

  draw() {
    if (!this.dirty) return
    const { renderer } = this
    const { clientWidth: w, clientHeight: h } = renderer.domElement
    if (!w || !h) return
    this.dirty = false
    const ratio = Math.min(2, Math.max(1.5, devicePixelRatio), Math.sqrt(500000 / (w * h)))
    const width = Math.round(w * ratio),
      height = Math.round(h * ratio)
    if (renderer.domElement.width !== width || renderer.domElement.height !== height)
      renderer.setSize(width, height, false)
    const extent = this.render(w / h)
    renderer.domElement.parentElement!.style.setProperty('--feet', 50 + 114 / extent + '%')
  }

  private render(aspect: number) {
    const { camera, renderer, angle } = this
    const extent = Math.max(2.74, (2.05 + 1.24 * Math.abs(Math.sin(angle))) / aspect)
    camera.top = extent * 0.5
    camera.bottom = -camera.top
    camera.right = camera.top * aspect
    camera.left = -camera.right
    camera.position.set(Math.sin(angle) * 7, 2.11, -Math.cos(angle) * 7)
    camera.lookAt(0, 1.155, 0.07)
    camera.updateProjectionMatrix()
    // Hold an open-eyed pose with the tail clear of the legs.
    this.rider.update(this.player, this.cat.update(this.player, 5.25), 1.6)
    renderer.render(this.scene, camera)
    return extent
  }
}
