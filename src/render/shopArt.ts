// Development only. Run shopArt() in the Vite browser to regenerate
// public/shop.webp from the same geometry the player wears.
import * as T from 'three'
import { shopStock, type Look } from '../game/wardrobe.ts'
import { hat } from '../models/hats.ts'
import { merchantHead } from '../models/merchant.ts'
import { dress, limb } from '../models/riderBody.ts'
import { studio } from './portrait.ts'

export function shopArt() {
  const sizePx = 176
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true })
  renderer.setSize(9 * sizePx, 2 * sizePx, false)
  renderer.autoClear = false
  renderer.setClearColor(0, 0)
  renderer.clear()
  function draw(id: Look['hat' | 'outfit'] | 'nia', kind: 'hat' | 'outfit', column: number) {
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
    renderer.setViewport(column * sizePx, kind === 'hat' ? sizePx : 0, sizePx, sizePx)
    renderer.render(scene, camera)
    model.traverse((o) => {
      if (o instanceof T.Mesh) o.geometry.dispose()
    })
  }
  for (const kind of ['hat', 'outfit'] as const) {
    shopStock(kind).forEach(({ id }, i) => draw(id, kind, i))
  }
  draw('nia', 'hat', 8)
  const data = renderer.domElement.toDataURL('image/webp', 0.96)
  renderer.dispose()
  return data
}
