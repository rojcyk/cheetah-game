import * as T from 'three'
import { Water } from 'three/addons/objects/Water.js'
import { distance, mix, smooth, type Point } from '../game/math.ts'
import { basin, BASIN, cell } from '../game/terrain.ts'
import type { Weather } from '../game/weather.ts'
import type { Sky } from './sky.ts'
import { radialFog, range } from './fade.ts'

// Only the closest waterhole needs a reflection pass. Other pools use the distant water colour.
export class Pools {
  reflections = true
  private mirror = new Water(new T.CircleGeometry(1, 64), {
    textureWidth: 768,
    textureHeight: 448,
    fog: true,
    waterColor: 0x249490,
    distortionScale: 0.42,
  })
  private water = new T.MeshBasicMaterial()
  private ponds: T.Mesh[] = []
  private time = 0
  constructor(scene: T.Scene) {
    // The projected reflection texture stays anchored to the water plane.
    // Retain it between updates while the ripple shader animates every frame.
    const reflect = this.mirror.onBeforeRender.bind(this.mirror)
    const position = new T.Vector3(),
      rotation = new T.Quaternion(),
      lake = new T.Vector3()
    let last = -Infinity
    this.mirror.onBeforeRender = (renderer, world, camera, geometry, material, group) => {
      if (
        this.time - last < 1 / 24 &&
        lake.equals(this.mirror.position) &&
        position.distanceToSquared(camera.position) < 0.6 ** 2 &&
        Math.abs(rotation.dot(camera.quaternion)) > 0.9995
      )
        return
      reflect(renderer, world, camera, geometry, material, group)
      last = this.time
      position.copy(camera.position)
      rotation.copy(camera.quaternion)
      lake.copy(this.mirror.position)
    }
    const material = this.mirror.material
    material.uniforms.roughnessWind = { value: 0 }
    material.uniforms.reflectionAmount = { value: 0 }
    material.fragmentShader =
      'uniform float reflectionAmount,roughnessWind;\n' +
      material.fragmentShader
        .replace(
          'vec4 noise = getNoise( worldPosition.xz * size );',
          `
        vec2 p=worldPosition.xz;
        float ripple = sin(p.y*18.+sin(p.x*3.+time)+time*2.)+.5*sin(p.y*29.-time*2.+p.x*3.);
        ripple+=roughnessWind*.71*sin(p.y*44.+time*5.+sin(p.x*11.+time));
        vec4 noise=vec4(.023*sin(p.x*3.1+time+sin(p.y*7.)),ripple*.063,1.,1.);`,
        )
        .replace(
          'gl_FragColor = vec4( outgoingLight, alpha );',
          `
        vec3 surface = mix(waterColor,reflectionSample, .22+.34*reflectance);
        surface += specularLight * .7 + .075*sunColor*smoothstep(1.29,1.5,ripple);
        gl_FragColor=vec4(mix(waterColor,surface,reflectionAmount),alpha);`,
        )
    this.mirror.rotation.x = -Math.PI * 0.5
    scene.add(this.mirror)
    this.water.onBeforeCompile = radialFog
    // At maximum range the view can cross a second basin boundary.
    for (let i = 0; i < 25; i++) {
      const pool = new T.Mesh(this.mirror.geometry, this.water)
      pool.rotation.x = -Math.PI * 0.5
      this.ponds.push(pool)
      scene.add(pool)
    }
  }
  update(focus: Point, sky: Sky, t: number, weather: Weather) {
    this.time = t
    let nearest = 47
    this.mirror.visible = false
    const ix = cell(focus.x, BASIN),
      iz = cell(focus.z, BASIN)
    let reflected: T.Mesh | undefined
    const radius = Math.ceil(range.horizon / BASIN)
    const width = 2 * radius + 1
    for (const [i, pond] of this.ponds.entries()) {
      pond.visible = false
      if (i >= width * width) continue
      const lake = basin(ix + (i % width) - radius, iz + Math.floor(i / width) - radius)
      if (!lake) continue
      const d = distance(lake, focus)
      if (d > range.horizon + 1.17 * Math.max(lake.rx, lake.rz)) continue
      pond.visible = true
      pond.scale.set(lake.rx * 1.17, lake.rz * 1.17, 1)
      pond.position.set(lake.x, lake.level, lake.z)
      if (this.reflections && d < nearest) {
        nearest = d
        reflected = pond
        this.mirror.visible = true
        this.mirror.position.copy(pond.position)
        this.mirror.scale.copy(pond.scale)
      }
    }
    if (reflected) reflected.visible = false
    const u = this.mirror.material.uniforms
    u.time!.value = t + weather.flow * 1.4
    u.roughnessWind!.value = weather.wind
    u.reflectionAmount!.value = smooth(47, 30, nearest)
    u.sunDirection!.value = sky.sun
    u.sunColor!.value = new T.Color(0xffde9d).multiplyScalar(mix(0.13, 1.66, sky.day) * sky.sunVisibility)
    this.water.color
      .set(0x219ba1)
      .lerp(new T.Color(0x426575), weather.cover)
      .multiplyScalar(mix(0.14, 1.15, sky.day))
    u.waterColor!.value = this.water.color
  }
}
