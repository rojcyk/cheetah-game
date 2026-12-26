import { Color } from 'three'
import { mix } from '../game/math.ts'
import { stoneY, type Kopje, type RockStyle } from '../game/rocks.ts'
import { Forms, matte, shade, type Vec } from '../models/forms.ts'

// Patchy mineral staining at two different scales. Coordinates stay
// attached to the local rock even in distant regions of the world.
export function graniteMaterial() {
  const material = matte.clone()
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 stone;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n stone=position;')
    shader.fragmentShader =
      `
      varying vec3 stone;
      float rockGrain(vec2 p) {
        vec3 h=fract(p.xyx*vec3(.1031,.103,.0973));
        h+=dot(h,h.yzx+33.33);
        return fract((h.x+h.y)*h.z);
      }
      float mineral(vec2 p) {
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(rockGrain(i),rockGrain(i+vec2(1,0)),f.x),
          mix(rockGrain(i+vec2(0,1)),rockGrain(i+1.),f.x),f.y);
      }
    ` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      vec2 uvRock=stone.xz+stone.y*vec2(.51,-.89);
      float fleck=mineral(uvRock*19.);
      float patchiness=mineral(uvRock*2.9)*.57+mineral(uvRock*6.2)*.28+.15*fleck;
      float strata=mineral(vec2(stone.x+.56*stone.z,stone.y*10.+patchiness*2.));
      diffuseColor.rgb*=.72+.35*patchiness+.14*strata+.07*fleck;
      float lichen=smoothstep(.72,.79,patchiness);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.37,.304,.116),.39*lichen);
    `,
      )
  }
  return material
}

function between(a: Vec, b: Vec, t: number): Vec {
  return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]
}

const palettes: Record<RockStyle, [number, number, number]> = {
  granite: [0x877473, 0xb17b58, 0xddb68a],
  terraces: [0xa55137, 0xc37845, 0xf6c48a],
  ridge: [0x604e54, 0x806058, 0xcb9b79],
  domes: [0x827879, 0xad9890, 0xf7d6a8],
  tor: [0x925141, 0xa96a56, 0xd99966],
  mesa: [0xad442c, 0xcf6940, 0xffd697],
  spires: [0x574557, 0x855446, 0xffbb78],
}

// Exposed granite bleaches on top. Rust-coloured faces darken close to
// the earth and where the stone splits along the joint planes.
export function outcropMesh(k: Kopje, ox: number, oz: number, rand: () => number) {
  const mesh = new Forms()
  const [base, vein, bleached] = palettes[k.style]
  const granite = new Color(base).lerp(new Color(vein), rand())
  for (const stone of k.rocks) {
    const tint = shade(granite, 0.79 + rand() * 0.32)
    const cap = tint.clone().lerp(new Color(bleached), 0.38 + rand() * 0.18)
    const foot = tint.clone().lerp(new Color(0x493342), 0.67)
    const rings = stone.profile.map(([radius, h]) =>
      stone.rim.map((p): Vec => {
        const x = stone.x + p.x * radius,
          z = stone.z + p.z * radius
        return [x - ox, stoneY(stone, x, z, h), z - oz]
      }),
    )
    const colors =
      k.style === 'mesa'
        ? [
            cap,
            shade(cap, 0.94),
            shade(tint, 1.2),
            shade(tint, 0.65),
            shade(cap, 0.87),
            tint,
            shade(tint, 0.82),
            shade(tint, 0.66),
            shade(tint, 1.08),
            foot,
          ]
        : k.style === 'spires'
          ? [cap, shade(cap, 0.95), shade(tint, 1.29), tint, shade(tint, 0.67), shade(tint, 0.91), foot]
          : [cap, shade(cap, 0.93), tint, shade(tint, 0.78), foot]
    for (let i = 0; i < stone.rim.length; i++) {
      const j = (i + 1) % stone.rim.length
      const value = 0.91 + rand() * 0.16
      for (let l = 1; l < rings.length; l++) {
        const inner = rings[l - 1]!,
          outer = rings[l]!
        const a = inner[i]!,
          b = inner[j]!,
          c = outer[j]!,
          d = outer[i]!
        const light = shade(colors[l - 1]!, value)
        const dark = shade(colors[l]!, value)
        if (l > 1) mesh.tri(a, b, c, light, light, dark)
        mesh.tri(a, c, d, light, dark, dark)
        if (stone.bounds < 0.82) continue
        if (l === 3 && rand() < 0.48) {
          // A tapered mineral seam on this planar face.
          const height = 0.17 + rand() * 0.58
          const seam = [between(a, d, height), between(a, d, height + 0.065), between(b, c, height + 0.1)]
          for (const p of seam) p[1] += 0.007
          mesh.tri(seam[0]!, seam[2]!, seam[1]!, rand() < 0.45 ? shade(cap, 0.9) : shade(foot, 0.85))
        }
        if (l <= 2 && rand() < 0.26) {
          const split = [between(d, c, 0.41), between(d, c, 0.44), between(a, d, 0.19)]
          for (const p of split) p[1] += 0.006
          mesh.tri(split[2]!, split[1]!, split[0]!, shade(tint, 0.48))
        }
      }
    }
  }
  return mesh
}
