import * as T from 'three'
import { mix, randomSeed, smooth, TAU } from '../game/math.ts'
import type { Weather } from '../game/weather.ts'
import { Precipitation } from './precipitation.ts'
import type { Player } from '../game/player.ts'
import { ground, waterDepth } from '../game/terrain.ts'
import { Splashes } from './splashes.ts'
import { Forms } from '../models/forms.ts'
import { identify } from './subjects.ts'

function flock(scene: T.Scene) {
  const plumage = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    transparent: true,
    forceSinglePass: true,
  })
  function batch(f: Forms) {
    const mesh = new T.InstancedMesh(f.geometry(), plumage, 9)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.receiveShadow = true
    identify(mesh, 'bird')
    scene.add(mesh)
    return mesh
  }
  const tint = 0x473025
  const body = new Forms()
  body.oval([0, 0, -0.045], [0.051, 0.051, 0.23], tint, 0)
  // Keep the original winding of each wing, including in the photo pass.
  function wing(s: number) {
    const f = new Forms()
    f.tri([0, 0, -0.125], [0, 0, 0.079], [s * 0.38, 0.126, 0], tint)
    f.tri([0, 0, 0.079], [s * 0.38, 0.126, 0.14], [s * 0.38, 0.126, 0], tint)
    f.tri([s * 0.38, 0.126, 0], [s * 0.38, 0.126, 0.14], [s * 0.74, 0.051, 0.152], tint)
    return batch(f)
  }
  const bodies = batch(body),
    left = wing(-1),
    right = wing(1)
  const parts = [bodies, left, right]
  const pose = new T.Matrix4(),
    flap = new T.Matrix4()
  return (x: number, z: number, t: number, opacity: number) => {
    plumage.opacity = opacity
    for (const mesh of parts) mesh.visible = opacity > 0
    if (!opacity) return
    for (let i = 0; i < bodies.count; i++) {
      const angle = t * 0.055 - 0.124 + i * 0.037
      pose
        .makeRotationY(-angle - 1.57)
        .setPosition(
          x + Math.sin(angle) * 49,
          11.3 + Math.sin(i * 3.4) * 1.24 + Math.cos(angle * 5),
          z - Math.cos(angle) * 39 + i * 0.26,
        )
      bodies.setMatrixAt(i, pose)
      const beat = Math.sin(t * 5.45 + i * 1.54) * 0.35
      left.setMatrixAt(i, flap.makeRotationZ(-beat).premultiply(pose))
      right.setMatrixAt(i, flap.makeRotationZ(beat).premultiply(pose))
    }
    for (const mesh of parts) {
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }
}

interface Puff {
  x: number
  y: number
  z: number
  age: number
  drift: number
}

export class Atmosphere {
  private rain: Precipitation
  private readonly splashes: Splashes
  private readonly flock: ReturnType<typeof flock>
  private readonly random = randomSeed(534)
  private readonly dust: Puff[] = []
  private readonly motes = 142
  private readonly capacity = 42
  private readonly vertices = new T.BufferAttribute(new Float32Array((this.motes + this.capacity) * 3), 3)
  private readonly factors = new T.BufferAttribute(new Float32Array((this.motes + this.capacity) * 2), 2)
  private readonly sunlight = { value: 1 }
  private lastLift = 0
  private kicked = 0
  constructor(scene: T.Scene) {
    this.splashes = new Splashes(scene)
    this.rain = new Precipitation(scene)
    this.flock = flock(scene)
    const g = new T.BufferGeometry()
    g.setAttribute('position', this.vertices)
    g.setAttribute('sizeOpacity', this.factors)
    const material = new T.ShaderMaterial({
      depthWrite: false,
      transparent: true,
      uniforms: { day: this.sunlight },
      vertexShader: `
        attribute vec2 sizeOpacity;
        varying float alpha;
        varying float dust;
        void main(){
          vec4 view=modelViewMatrix*vec4(position,1.);
          gl_Position=projectionMatrix*view;
          gl_PointSize=clamp(sizeOpacity.x/-view.z,1.,128.);
          alpha=sizeOpacity.y*smoothstep(.35,2.,-view.z);
          dust=step(90.,sizeOpacity.x);
        }`,
      fragmentShader: `
        varying float alpha;
        varying float dust;
        uniform float day;
        void main(){
          float strength=1.-smoothstep(.0,.5,distance(gl_PointCoord,vec2(.5)));
          vec3 speck=mix(vec3(2.,2.8,.4),vec3(2.4,1.58,.65),day);
          vec3 sand=mix(vec3(.12,.12,.17),vec3(.75,.415,.192),day);
          gl_FragColor=vec4(mix(speck,sand,dust),strength*alpha);
        }`,
    })
    const points = new T.Points(g, material)
    points.frustumCulled = false
    scene.add(points)
  }
  update(player: Player, day: number, t: number, dt: number, weather: Weather) {
    this.sunlight.value = day
    this.splashes.update(player, t, day)
    const a = player.focus
    this.rain.update(weather, a, day, t, dt)
    const opacity = smooth(0.2, 0.48, day) * (1 - smooth(0.02, 0.58, weather.rain)) * (1 - weather.dust)
    this.flock(a.x, a.z, t, opacity)
    const floor = ground(a.x, a.z)
    const wrap = (n: number) => n - 22 * Math.floor(n / 22) - 11
    for (let i = 0; i < this.motes; i++) {
      const phase = i * 23.456
      const x = wrap(Math.cos(i) * 132.6 + weather.flow * (3 + (i % 7)) - a.x)
      const z = wrap(Math.sin(i) * 336.8 - weather.flow * (1 + (i % 3)) - a.z)
      const y = floor + 1.23 + 1.03 * Math.sin(phase + t * 0.43)
      this.vertices.setXYZ(i, a.x + x, y, a.z + z)
      this.factors.setXY(
        i,
        mix(74, 38, day) + weather.dust * (i % 3 === 0 ? 380 : 27),
        (0.42 + 0.38 * Math.cos(phase + t)) *
          (1 - Math.min(1, Math.hypot(x, z) / 11)) *
          (1 - smooth(0.0, 0.54, weather.rain)) *
          (1 - 0.79 * weather.dust),
      )
    }
    this.kicked += a.speed * dt
    const landed = this.lastLift > 0 && player.lift === 0
    this.lastLift = player.lift
    if (waterDepth(a.x, a.z) > 0) this.kicked = 0
    else if (landed || (player.lift === 0 && this.kicked > 0.39)) {
      this.kicked = 0
      for (let j = 0; j < (landed ? 13 : 2); j++) {
        const theta = this.random() * TAU
        this.dust.push({
          x: a.x + 0.27 * Math.sin(theta) + 0.4 * Math.sin(a.yaw),
          z: a.z + 0.27 * Math.cos(theta) + 0.4 * Math.cos(a.yaw),
          y: floor + 0.09,
          age: 0,
          drift: this.random() - 0.5,
        })
      }
    }
    while (this.dust.length > this.capacity || (this.dust[0]?.age ?? 0) > 0.7) this.dust.shift()
    for (let i = 0; i < this.capacity; i++) {
      const p = this.dust[i],
        k = this.motes + i
      if (!p) {
        this.factors.setXY(k, 0, 0)
        continue
      }
      p.age += dt
      p.x += dt * weather.wind * 4
      p.z -= dt * weather.wind
      this.vertices.setXYZ(k, p.x + p.drift * p.age, p.y + p.age * 0.49, p.z)
      this.factors.setXY(
        k,
        172 + p.age * 532,
        0.34 * (1 - p.age / 0.7) * (1 - smooth(0.02, 0.45, weather.wet)),
      )
    }
    this.vertices.needsUpdate = this.factors.needsUpdate = true
  }
}
