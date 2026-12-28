import * as T from 'three'
import { clamp, randomSeed, smooth, TAU } from '../game/math.ts'
import { range } from './fade.ts'

const flames = 60
const sparks = 6
const perTorch = flames + sparks + 1 // last instance is the glow around the flame
const capacity = 64
const step = 1 / 60

// Hot gas and airborne embers have separate dynamics. Integrate in local
// space so a world origin far from the player doesn't affect the plume.
class Plume {
  readonly particles = Array.from({ length: flames + sparks }, (_, i) => ({
    ember: i >= flames,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    heat: 0,
    cooling: 0,
  }))
  private random: () => number
  private draftX = 0
  private draftZ = 0
  brightness = 1

  constructor(seed: number) {
    this.random = randomSeed(seed)
  }

  ignite(wind: number) {
    for (const p of this.particles) p.heat = 0
    this.draftX = this.draftZ = 0
    // Stagger births on first visibility, including when a cell is streamed in.
    for (let i = 0; i < 32; i++) this.advance(wind)
  }

  advance(wind: number) {
    const rand = this.random
    this.draftX = this.draftX * 0.88 + (rand() - 0.5) * 0.46
    this.draftZ = this.draftZ * 0.88 + (rand() - 0.5) * 0.46
    let heat = 0
    for (const p of this.particles) {
      p.heat -= p.cooling * step
      if (p.heat <= 0) {
        const angle = rand() * TAU
        const radius = Math.sqrt(rand()) * 0.168
        p.x = Math.cos(angle) * radius
        p.z = Math.sin(angle) * radius
        p.y = -0.055 + rand() * 0.06
        p.vx = (rand() - 0.5) * (p.ember ? 1.7 : 0.65)
        p.vz = (rand() - 0.5) * (p.ember ? 1.7 : 0.65)
        p.vy = p.ember ? 2.4 + rand() * 1.7 : 0.62 + rand() * 0.5
        p.heat = 0.85 + rand() * 0.15
        p.cooling = p.ember ? 0.75 + rand() * 0.5 : 1.77 + rand() * 0.87
      }
      if (p.ember) {
        p.vy -= (3.55 + 0.65 * p.vy) * step
        p.vx += (wind - p.vx) * step
      } else {
        // Buoyancy lifts hot particles. Drag entrains them into the
        // rising column, with gusts moving neighbouring parcels together.
        p.vy += (12 * p.heat - 2.45 * p.vy) * step
        p.vx += ((this.draftX + wind * 1.35 - p.vx) * 7 - 12 * p.x) * step
        p.vz += ((this.draftZ - p.vz) * 7 - 12 * p.z) * step
        heat += p.heat * p.heat
      }
      p.x += p.vx * step
      p.y += p.vy * step
      p.z += p.vz * step
    }
    this.brightness = clamp(heat / (flames * 0.29), 0.66, 1.42)
  }
}

interface Burner {
  x: number
  y: number
  z: number
  power: number
  distance: number
  plume?: Plume
}

// Render all gas, embers and halos in one additive draw. The shader only
// shades each particle's heat and soft footprint, never a fixed silhouette.
function fireMaterial() {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      attribute vec3 center;
      attribute vec4 state;
      varying vec2 offset;
      varying vec2 emission;
      void main(){
        vec4 p=modelViewMatrix*vec4(center,1.);
        p.xy+=position.xy*state.xy;
        gl_Position=projectionMatrix*p;
        offset=position.xy*2.;
        emission=vec2(state.z,state.w*smoothstep(.35,1.35,-p.z));
      }`,
    fragmentShader: `
      varying vec2 offset;
      varying vec2 emission;
      void main(){
        float r=dot(offset,offset);
        if(r>=1.) discard;
        float heat=emission.x;
        vec3 light;
        if(heat<0.) {
          light=vec3(.69,.125,.012)*pow(1.-sqrt(r),3.);
        } else {
          vec3 hot=mix(vec3(1.75,.12,.005),vec3(2.,1.16,.19),heat*heat);
          light=hot*heat*(1.-r)*(1.-r);
        }
        gl_FragColor=vec4(light*emission.y,1.);
      }`,
  })
}

export class TorchFire {
  private burners = new Set<Burner>()
  private active: Burner[] = []
  private spare: Plume[] = []
  private lights: T.PointLight[]
  private geometry = new T.InstancedBufferGeometry()
  private centers = new T.InstancedBufferAttribute(new Float32Array(capacity * perTorch * 3), 3).setUsage(
    T.DynamicDrawUsage,
  )
  private states = new T.InstancedBufferAttribute(new Float32Array(capacity * perTorch * 4), 4).setUsage(
    T.DynamicDrawUsage,
  )
  private last = 0
  private accumulated = 0
  private reach: number

  constructor(scene: T.Scene, underground: boolean) {
    this.reach = underground ? 39 : 95
    const quad = new T.PlaneGeometry()
    this.geometry.setIndex(quad.index)
    this.geometry.setAttribute('position', quad.getAttribute('position'))
    this.geometry.setAttribute('center', this.centers)
    this.geometry.setAttribute('state', this.states)
    this.geometry.instanceCount = 0
    const fire = new T.Mesh(this.geometry, fireMaterial())
    fire.frustumCulled = false
    scene.add(fire)
    this.lights = Array.from({ length: underground ? 8 : 2 }, () => {
      const light = new T.PointLight(0xff8a38, 0, 11, 2)
      scene.add(light)
      return light
    })
  }

  add(x: number, y: number, z: number, power: number) {
    const burner: Burner = { x, y, z, power, distance: Infinity }
    this.burners.add(burner)
    return burner
  }

  remove(burner: Burner) {
    if (this.burners.delete(burner) && burner.plume) {
      this.spare.push(burner.plume)
      burner.plume = undefined
    }
  }

  clear() {
    for (const burner of this.burners) this.remove(burner)
    this.active.length = 0
    this.geometry.instanceCount = 0
    for (const light of this.lights) light.intensity = 0
  }

  update(x: number, z: number, t: number, wind = 0) {
    this.accumulated += clamp(t - this.last, 0, 0.1)
    this.last = t
    const steps = Math.floor(this.accumulated / step)
    this.accumulated -= steps * step
    const active = this.active
    active.length = 0
    const reach = Math.min(this.reach, range.landscape.y)
    for (const b of this.burners) {
      b.distance = Math.hypot(x - b.x, z - b.z)
      if (b.distance < reach) active.push(b)
      else if (b.plume) {
        this.spare.push(b.plume)
        b.plume = undefined
      }
    }
    active.sort((a, b) => a.distance - b.distance)
    let count = 0
    for (let i = 0; i < Math.min(capacity, active.length); i++) {
      const b = active[i]!
      if (!b.plume) {
        b.plume = this.spare.pop() ?? new Plume(923 + Math.floor(b.x * 117 + b.z * 233))
        b.plume.ignite(wind)
      }
      const plume = b.plume
      for (let j = 0; j < steps; j++) plume.advance(wind)
      const fade = smooth(reach, reach * 0.52, b.distance)
      for (const p of plume.particles) {
        this.centers.setXYZ(count, b.x + p.x, b.y + p.y, b.z + p.z)
        const w = p.ember ? 0.026 : 0.062 + 0.19 * p.heat
        this.states.setXYZW(count++, w, w * (p.ember ? 2.3 : 1.55), p.heat, fade * (p.ember ? 3.5 : 0.92))
      }
      this.centers.setXYZ(count, b.x, b.y + 0.27, b.z)
      this.states.setXYZW(count++, 3.3, 3.3, -1, plume.brightness * fade)
    }
    this.geometry.instanceCount = count
    if (count) {
      for (const attr of [this.centers, this.states]) {
        attr.clearUpdateRanges()
        attr.addUpdateRange(0, count * attr.itemSize)
        attr.needsUpdate = true
      }
    }
    // Fade down to zero before a nearer torch takes over a light slot.
    const cutoff = Math.min(21, active[this.lights.length]?.distance ?? Infinity)
    this.lights.forEach((light, i) => {
      const b = active[i]
      if (!b) {
        light.intensity = 0
        return
      }
      light.position.set(b.x, b.y + 0.34, b.z)
      light.intensity = b.power * b.plume!.brightness * smooth(cutoff, cutoff - 4, b.distance)
    })
  }
}
