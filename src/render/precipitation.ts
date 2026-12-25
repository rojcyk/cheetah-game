import * as T from 'three'
import { randomSeed, TAU, type Point } from '../game/math.ts'
import { ground, localLake, lakeDistance } from '../game/terrain.ts'
import type { Weather } from '../game/weather.ts'

// Wrap the rain volume around each camera. Positions advance in world space,
// so running through the storm doesn't drag the rain along with the rider.
function drops() {
  const rand = randomSeed(8291)
  const coords: number[] = [],
    factors: number[] = []
  for (let i = 0; i < 6200; i++) {
    const x = rand() * 40,
      y = rand() * 20,
      z = rand() * 40,
      speed = 0.78 + rand() * 0.45,
      threshold = rand()
    for (const tail of [0, 1]) {
      coords.push(x, y, z)
      factors.push(speed, threshold, tail)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(coords, 3))
  geo.setAttribute('drop', new T.Float32BufferAttribute(factors, 3))
  const mat = new T.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      wind: { value: 0 },
      flow: { value: 0 },
      rain: { value: 0 },
      day: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: `
    attribute vec3 drop;
    uniform float time,wind,flow,rain;
    varying float alpha;
    void main(){
      vec3 drift=vec3(7.*flow,-14.*time,-2.*flow)*drop.x;
      vec3 volume=vec3(40.,20.,40.);
      vec3 local=mod(position+drift-cameraPosition+volume*.5,volume)-volume*.5;
      vec3 direction=vec3(-7.*wind,14.,2.*wind);
      vec3 p=local+cameraPosition+drop.z*direction*.021*drop.x;
      float d=length(local);
      alpha=(1.-smoothstep(10.,19.5,d))*smoothstep(.85,3.8,d);
      alpha*=smoothstep(drop.y*.88,drop.y*.88+.12,rain)*(.39-.32*drop.z);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    fragmentShader: `
    varying float alpha;
    uniform float day;
    void main(){
      gl_FragColor=vec4(mix(vec3(.26,.36,.52),vec3(.76,.88,1.),day),alpha);
    }`,
  })
  const mesh = new T.LineSegments(geo, mat)
  mesh.frustumCulled = false
  return mesh
}

// A short-lived pool of expanding rings places impacts on the actual bank,
// trail or lake surface, rather than a flat plane at the player's feet.
export class Precipitation {
  private readonly drops = drops()
  private readonly ripples = new T.InstancedMesh(
    new T.RingGeometry(0.69, 1, 9).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide }),
    210,
  )
  private readonly ring = new T.Object3D()
  private readonly random = randomSeed(180)
  private readonly impacts = Array.from({ length: this.ripples.count }, () => ({
    life: this.random(),
    x: 0,
    y: 0,
    z: 0,
    pitch: 0,
    roll: 0,
    size: 0,
  }))
  constructor(scene: T.Scene) {
    this.ripples.frustumCulled = false
    scene.add(this.ripples, this.drops)
  }
  update(weather: Weather, focus: Point, day: number, t: number, dt: number) {
    const { rain, flow, wind } = weather
    this.ripples.visible = this.drops.visible = rain > 0.002
    if (!this.drops.visible) return
    const u = this.drops.material.uniforms
    u.time!.value = t
    u.wind!.value = wind
    u.flow!.value = flow
    u.day!.value = day
    u.rain!.value = rain
    const mesh = this.ripples
    mesh.material.color.setRGB(0.37 + 0.42 * day, 0.49 + 0.43 * day, 0.67 + 0.32 * day)
    mesh.material.opacity = rain * 0.31
    mesh.count = 0
    for (const p of this.impacts) {
      p.life += dt * 3.6
      if (p.life >= 1) {
        p.life %= 1
        const a = this.random() * TAU,
          r = 15 * Math.sqrt(this.random())
        const x = (p.x = focus.x + Math.sin(a) * r),
          z = (p.z = focus.z + Math.cos(a) * r)
        const water = lakeDistance(x, z) < 1 ? localLake(x, z) : undefined
        p.y = (water ? water.level : ground(x, z)) + 0.028
        p.pitch = water ? 0 : Math.atan((ground(x, z - 0.1) - ground(x, z + 0.1)) * 5)
        p.roll = water ? 0 : Math.atan((ground(x + 0.1, z) - ground(x - 0.1, z)) * 5)
        p.size = (water ? 0.22 : 0.058) * (0.6 + this.random() * 0.75)
      }
      if (!p.size) continue
      this.ring.position.set(p.x, p.y, p.z)
      this.ring.rotation.set(p.pitch, 0, p.roll)
      this.ring.scale.setScalar(p.size * (0.18 + p.life))
      this.ring.updateMatrix()
      mesh.setMatrixAt(mesh.count++, this.ring.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
  }
}
