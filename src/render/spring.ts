import { TAU } from '../game/math.ts'
import { Forms, matte, shade, type Vec } from '../models/forms.ts'
import { crag } from './caveMouth.ts'

// All the water in a spring shares one mesh. The pattern attribute stores
// a phase per falling strand, or a negative distance from a pool's centre.
export const springTime = { value: 0 }
export const springWater = matte.clone()
springWater.onBeforeCompile = (shader) => {
  shader.uniforms.springTime = springTime
  const varying = 'varying vec2 stream;\n'
  shader.vertexShader =
    varying +
    'attribute float pattern;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nstream=vec2(pattern, position.y);',
    )
  shader.fragmentShader =
    varying +
    'uniform float springTime;\n' +
    shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      float a = stream.x < 0. ? -stream.x*23. - springTime*5.
                               : stream.y*4. + springTime*9. + stream.x;
      float wave = sin(a) + 0.55*sin(a*1.67 + stream.x*4.);
      diffuseColor.rgb *= 0.94 + 0.12*wave;
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.78,1.,.98),.35*smoothstep(1.,1.54,wave));
    `,
    )
}

type At = (x: number, y: number, z: number) => Vec

// Water spills over two limestone terraces. Their rims are horizontal
// even on the downhill side of the junction.
export function spring(rock: Forms, at: At, rand: () => number) {
  const water = new Forms()
  const level = at(0, 0, 0)[1]
  const p: At = (x, y, z) => {
    const point = at(x, y, z)
    point[1] = level + y
    return point
  }
  crag(rock, rand, p(0, -0.5, -0.92), [2.28, 6.3, 1.15], 0x485364)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const x = side * (1.24 + 0.18 * i),
        z = 0.04 + rand() * 0.49
      const h = 5.32 - i * 0.89 + rand() * 0.55
      crag(rock, rand, p(x, -0.42, z), [0.64, h, 0.75], i % 2 ? 0x6a6770 : 0x736359)
      rock.oval(p(x, h - 0.55, z), [0.61, 0.34, 0.73], 0x456736, 1)
      // Stagger broken shelves around the lip, keeping the spillways clear.
      const ledge = p(x, h * 0.7 - 0.45, z + 0.47)
      rock.oval(ledge, [0.69, 0.42, 0.55], 0x777170, 0)
      rock.oval(p(x, h * 0.7 - 0.25, z + 0.58), [0.6, 0.28, 0.51], 0x617b39, 0)
    }
  }

  function pool(x: number, h: number, z: number, width: number, depth: number) {
    const ring = (i: number, radius: number, y: number) => {
      const a = (i * TAU) / 24
      const r = radius * (1 + 0.052 * Math.sin(3 * a) + 0.025 * Math.sin(7 * a))
      return p(x + width * Math.cos(a) * r, y, z + depth * Math.sin(a) * r)
    }
    for (let i = 0; i < 24; i++) {
      const a = ring(i, 1, h),
        b = ring(i + 1, 1, h)
      water.pattern = -0.001
      water.vertex(p(x, h, z), 0x196477)
      water.pattern = -1
      water.vertex(b, 0x62dacc)
      water.vertex(a, 0x62dacc)
      const rim = shade(0xd2c295, 0.76 + 0.28 * rand())
      const c = ring(i, 1.09, h - 0.09),
        d = ring(i + 1, 1.09, h - 0.09)
      const e = ring(i, 0.93, -0.27),
        g = ring(i + 1, 0.93, -0.27)
      rock.tri(a, b, c, rim)
      rock.tri(b, c, d, rim)
      rock.tri(c, d, e, 0x918574, 0x918574, 0x3e3a40)
      rock.tri(d, g, e, 0x918574, 0x3e3a40, 0x3e3a40)
    }
  }

  function cascade(x: number, width: number, top: number, end: number, from: number, to: number) {
    const strands = Math.ceil(width * 9)
    const edge = (i: number, t: number) => {
      const u = i / strands - 0.5
      return p(
        x + width * u * (1 - 0.23 * t),
        top - (top - end) * t * t * t,
        from + (to - from) * t + 0.037 * Math.sin(i * 2.4) - u * u * 0.28,
      )
    }
    for (let i = 0; i < strands; i++) {
      water.pattern = rand() * TAU
      const blue = shade(i % 4 ? 0x399ca5 : 0x91cfbd, 0.68 + rand() * 0.42)
      for (let j = 0; j < 5; j++) {
        const a = edge(i, j / 5),
          b = edge(i + 1, j / 5)
        const c = edge(i, (j + 1) / 5),
          d = edge(i + 1, (j + 1) / 5)
        const start = j ? blue : 0xb5e6db,
          finish = j === 4 ? 0xcaefec : blue
        water.tri(a, c, b, start, finish, start)
        water.tri(b, c, d, start, finish, finish)
      }
      const foam = 0.08 + rand() * 0.12
      water.oval(edge(i, 1), [foam, foam * 0.69, foam * 1.48], 0xc3ebee, 0)
    }
  }
  pool(-0.15, 4.65, -0.16, 1.16, 0.69)
  pool(-0.06, 1.77, 0.46, 1.56, 1.03)
  pool(0, 0.38, 1.11, 2.05, 1.25)
  cascade(-0.22, 1.18, 4.67, 1.77, 0.41, 1.12)
  cascade(0.59, 0.18, 4.67, 1.77, 0.32, 0.89)
  cascade(-0.73, 0.46, 1.79, 0.38, 1.35, 1.92)
  cascade(0.38, 0.97, 1.79, 0.38, 1.39, 2.02)
  return water
}
