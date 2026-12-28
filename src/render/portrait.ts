import * as T from 'three'
import { Player } from '../game/player.ts'
import type { Look } from '../game/wardrobe.ts'
import { Cheetah } from '../models/cheetah.ts'
import { hat } from '../models/hats.ts'
import { merchantHead } from '../models/merchant.ts'
import { Rider } from '../models/rider.ts'
import { dress, limb } from '../models/riderBody.ts'

function studio() {
  const scene = new T.Scene()
  const key = new T.DirectionalLight(0xffeed9, 2.1)
  key.position.set(4, 5, -4)
  const rim = new T.DirectionalLight(0xffe6b5, 2.25)
  rim.position.set(-2, 3, 3)
  scene.add(key, rim, new T.HemisphereLight(0xfffaff, 0xffd0b1, 1.94))
  return scene
}

type Sample = Look['hat'] | Look['outfit'] | 'nia'

// Independent, lazily built fitting room. Never pose the actual player
// for a preview, even while dismounted, jumping or inside a tent.
export class Portrait {
  private scene = studio()
  private camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 30)
  private player = new Player()
  private rider: Rider
  private cat: Cheetah
  private renderer: T.WebGLRenderer
  private angle = 0.655
  private samples = new Map<Sample, string>()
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

  // Render each shop illustration once from its wearable geometry. The
  // same context is then resized back to the full character portrait.
  sample(id: Sample, kind: 'hat' | 'outfit') {
    const cached = this.samples.get(id)
    if (cached) return cached
    const scene = studio()
    const model = new T.Group()
    scene.add(model)
    let size = 0.36,
      y = 0.18
    if (id === 'nia') {
      merchantHead(model)
      size = 0.39
      y = 0.72
    } else if (kind === 'hat') {
      hat(id as Look['hat']).build(model)
      size = 0.48
      y = 0.26
    } else {
      const upper = new T.Group()
      model.add(upper)
      const arms = [-1, 1].map((s) => limb(model, upper, s))
      dress(upper, arms, id as Look['outfit'], false)
      for (const arm of arms) {
        arm.shoulder.rotation.z = arm.side * 0.41
        arm.hip.visible = false
        arm.elbow.visible = false
      }
    }
    const camera = new T.OrthographicCamera(-size, size, size, -size, 0.1, 20)
    camera.position.set(id === 'nia' ? -0.7 : 2, y + (kind === 'hat' && id !== 'nia' ? 2 : 0.65), -5)
    camera.lookAt(0, y, 0)
    this.renderer.setSize(160, 160, false)
    this.renderer.render(scene, camera)
    const image = this.renderer.domElement.toDataURL()
    model.traverse((o) => {
      if (o instanceof T.Mesh) o.geometry.dispose()
    })
    this.samples.set(id, image)
    this.dirty = true
    return image
  }

  draw() {
    if (!this.dirty) return
    const { camera, renderer, angle } = this
    const { clientWidth: w, clientHeight: h } = renderer.domElement
    if (!w || !h) return
    this.dirty = false
    const ratio = Math.min(2, Math.max(1.5, devicePixelRatio))
    const width = Math.round(w * ratio),
      height = Math.round(h * ratio)
    if (renderer.domElement.width !== width || renderer.domElement.height !== height)
      renderer.setSize(width, height, false)
    const extent = Math.max(2.74, ((2.05 + 1.24 * Math.abs(Math.sin(angle))) * h) / w)
    renderer.domElement.parentElement!.style.setProperty('--feet', 50 + 114 / extent + '%')
    camera.top = extent * 0.5
    camera.bottom = -camera.top
    camera.right = (camera.top * w) / h
    camera.left = -camera.right
    camera.position.set(Math.sin(angle) * 7, 2.11, -Math.cos(angle) * 7)
    camera.lookAt(0, 1.155, 0.07)
    camera.updateProjectionMatrix()
    // Hold an open-eyed pose with the tail clear of the legs.
    this.rider.update(this.player, this.cat.update(this.player, 5.25), 1.6)
    renderer.render(this.scene, camera)
  }
}
