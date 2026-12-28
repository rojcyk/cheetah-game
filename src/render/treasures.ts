import * as T from 'three'
import { distance, type Point } from '../game/math.ts'
import { ground } from '../game/terrain.ts'
import { treasures, type Wardrobe } from '../game/wardrobe.ts'
import { hat } from '../models/hats.ts'
import { jacket } from '../models/riderBody.ts'
import { Sculpt } from '../models/sculpt.ts'

// A rolled blanket marks the spot even in long grass. The find above it
// uses the very same pattern that will be worn in the saddle.
export function makeTreasures(scene: T.Scene, wardrobe: Wardrobe) {
  const shine = new T.MeshBasicMaterial({ color: 0xffe682, side: T.DoubleSide })
  const sites = treasures
    .filter((site) => !wardrobe.has(site.id))
    .map((site) => {
      const { x, z, id } = site
      const root = new T.Group()
      root.position.set(x, ground(x, z), z)
      scene.add(root)
      const pile = new Sculpt()
      pile.profile(
        [
          [0, -0.055, 0, 0.44, 0.33, 0x4d2540],
          [0, 0.07, 0, 0.46, 0.336, 0x943452],
          [0, 0.091, 0, 0.47, 0.334, 0xffbe40],
          [0, 0.116, 0, 0.452, 0.329, 0x713259],
          [0, 0.169, 0, 0.416, 0.297, 0x10ae96],
        ],
        8,
        true,
      )
      pile.build(root)
      const isHat = id === 'bloom' || id === 'lynx'
      const piece = (isHat ? hat(id) : jacket(id)).build(root)
      piece.scale.setScalar(isHat ? 1.38 : 1.55)
      const stars = new Sculpt()
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4
        const x = 0.6 * Math.sin(a),
          z = 0.6 * Math.cos(a),
          y = 0.36 + i * 0.16
        const size = i % 2 ? 0.054 : 0.109
        for (const s of [-1, 1]) {
          stars.tri([x, y + s * size, z], [x - size * 0.33, y, z], [x + size * 0.33, y, z], 0xffffff)
          stars.tri([x, y + s * size, z], [x, y, z - size * 0.33], [x, y, z + size * 0.33], 0xffffff)
        }
      }
      const glow = stars.build(root, shine, false)
      return { root, site, piece, glow, isHat }
    })
  return (focus: Point, time: number) => {
    for (const { root, site, piece, glow, isHat } of sites) {
      root.visible = !wardrobe.has(site.id) && distance(focus, site) < 58
      if (!root.visible) continue
      piece.position.y = (isHat ? 0.31 : 0.49) + 0.068 * Math.sin(time * 2.3)
      piece.rotation.y = 2.65 + time * 0.9
      glow.rotation.y = -time * 0.76
      glow.position.y = 0.081 * Math.cos(time * 2.6)
    }
  }
}
