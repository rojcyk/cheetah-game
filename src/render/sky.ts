import * as T from 'three'
import type { Weather } from '../game/weather.ts'
import { clamp, mix, randomSeed, smooth, TAU, type Point } from '../game/math.ts'
import { Forms, type Vec } from '../models/forms.ts'
import { balanced } from './graphics.ts'
import { range } from './fade.ts'

const skyShader = `
  varying vec3 ray;
  uniform vec3 zenith, horizon, sun, groundHaze;
  uniform float flow, day, warmth, cover, flash;
  uniform vec2 strike;
  uniform vec4 meteor;
  float hash(vec2 p) {
    vec3 v=fract(p.xyx*vec3(.1031,.103,.0973));
    v+=dot(v,v.yzx+33.33);
    return fract((v.x+v.y)*v.z);
  }
  float noise(vec2 p){
    vec2 i=floor(p),u=fract(p);
    u=u*u*(3.-2.*u);
    return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+1.),u.x),u.y);
  }
  float clouds(vec2 p){
    return noise(p)*.53+noise(2.1*p)*.27+noise(4.5*p)*.13+noise(9.*p)*.07;
  }
  float fork(float h, float seed){
    vec2 p=vec2(h*34.,seed);
    return .038*noise(p)+.014*noise(4.1*p)+.005*noise(14.5*p);
  }
  void main() {
    vec3 dir = normalize(ray);
    float h=max(0.,dir.y);
    float d=distance(dir,sun);
    float halo=exp(-d*6.8);
    vec3 sky=mix(horizon,zenith,smoothstep(.0,.44,pow(h,.74)));
    vec3 glow=mix(vec3(.28,.52,1.),vec3(1.,.51,.14),day);
    sky+=glow*halo*mix(.17,.95,day);
    sky+=glow*exp(-d*17.)*mix(.38,1.45,day);
    if(day<.99 && h>.01){
      // A fixed band on the celestial sphere. Project through the band
      // instead of scrolling a texture with the camera or the cloud layer.
      vec3 pole=normalize(vec3(-.27,.95,.18));
      vec3 axis=normalize(cross(pole,vec3(0.,0.,1.)));
      vec2 uvGalaxy=vec2(dot(dir,axis),dot(dir,cross(pole,axis)));
      float lat=dot(dir,pole);
      vec2 dustUV=uvGalaxy*7.+vec2(4.,lat*11.);
      float dust=clouds(dustUV);
      float swirls=clouds(dustUV*3.1+vec2(4.,dust));
      float arc=lat+.14*(dust-.48)+.043*(swirls-.5);
      float band=exp(-abs(arc)*15.);
      float lane=1.-.88*exp(-abs(arc+.015+.048*(swirls-.5))*71.);
      float light=band*lane*(.16+.84*smoothstep(.25,.76,dust*.51+swirls*.49));
      vec3 galaxy=mix(vec3(.145,.16,.53),vec3(.49,.26,.38),smoothstep(.28,.7,dust))*light;
      galaxy+=vec3(.12,.18,.28)*exp(-abs(arc)*6.)*swirls*.6;
      vec2 st=vec2(atan(dir.x,dir.z),asin(dir.y))*234.;
      vec2 cell=floor(st);
      float seed=hash(cell);
      vec2 center=.2+.6*vec2(hash(cell+17.),hash(cell-5.));
      float brightness=smoothstep(.985-.026*band,1.,seed);
      float point=length(fract(st)-center);
      vec3 stars=mix(vec3(.62,.85,1.35),vec3(1.31,1.15,.85),hash(cell+2.));
      stars*=brightness*(1.-smoothstep(.015,.16+.15*brightness,point));
      galaxy+=light*vec3(.4,.55,.86)*smoothstep(.84,1.,hash(floor(st*3.)));
      // Keep the diffuse Milky Way faint independently of individual stars.
      sky+=(galaxy*.24+stars)*(1.-day)*smoothstep(.02,.23,h);
      if(meteor.z>0. && meteor.z<1. && dot(dir.xz,meteor.xy)>.72){
        float side=dot(dir.xz,vec2(-meteor.y,meteor.x))*meteor.w;
        float along=meteor.z*.66-.33-side;
        float offLine=abs(h-(.25-.36*side));
        float tail=smoothstep(-.003,.002,along)*(1.-smoothstep(.0,.21,along));
        float core=exp(-300.*length(vec2(along,offLine)));
        float glow=exp(-62.*length(vec2(along,offLine)));
        float pulse=smoothstep(0.,.16,meteor.z)*(1.-smoothstep(.68,1.,meteor.z));
        sky+=vec3(.62,.87,1.34)*pulse*(3.5*core+.36*glow+tail*(1.9*exp(-690.*offLine)+.16*exp(-128.*offLine)));
      }
    }
    sky+=mix(vec3(1.7,2.,3.),vec3(6.,4.7,2.4),day)*(1.-smoothstep(.023,.0245,d));
    vec2 uv=dir.xz/(h+.09)*vec2(1.29,1.92)+vec2(-flow*.097,2.+flow*.023);
    sky=mix(sky,mix(horizon,zenith,smoothstep(.03,.48,h)),smoothstep(.1,.77,cover));
    float n=clouds(uv);
    float alpha=smoothstep(.535,.611,n)*smoothstep(.01,.13,h);
    vec3 cloud=mix(vec3(.034,.051,.108),mix(vec3(1.46,1.38,1.28),vec3(1.5,.69,.34),warmth),day);
    cloud=mix(cloud,horizon,.27)+glow*halo*.5;
    cloud*=.67+(1.-smoothstep(.53,.74,n))*.51;
    sky=mix(sky,cloud,alpha*.9*(1.-cover));
    if(cover>.001){
      float layer=clouds(uv*.57+vec2(-flow*.056,8.));
      float shape=n*.47+layer*.53;
      float rim=smoothstep(.35,.52,shape)*(1.-smoothstep(.52,.65,shape));
      vec3 mass=mix(zenith*.62,horizon*.92,clamp((.76-shape)*1.78,.0,1.));
      mass+=vec3(.062,.075,.091)*rim*(.16+.84*day);
      mass+=vec3(.27,.38,.63)*flash*(1.-n);
      float opacity=smoothstep(.57-cover*.49,.78-cover*.43,shape);
      sky=mix(sky,mass,opacity*smoothstep(.0,.11,h));
    }
    // Keep the bolt fixed behind the ridges for the duration of a strike.
    if(flash>.001 && dot(dir.xz,strike)>.85){
      float x=dot(dir.xz,vec2(-strike.y,strike.x));
      float seed=strike.x*108.;
      float arc=fork(h,seed)-.02+.26*(h-.17);
      float split=fork(.214,seed)-.02+.26*.044-.54*(h-.214)+fork(h,seed+21.)-fork(.214,seed+21.);
      float spark=exp(-abs(x-arc)*650.)+.14*exp(-abs(x-arc)*54.);
      spark+=.49*exp(-abs(x-split)*950.)*smoothstep(.085,.186,h)*step(h,.214);
      spark*=smoothstep(.03,.095,h)*(1.-smoothstep(.26,.39,h));
      sky+=vec3(.67,.81,1.)*flash*(2.5*spark+.32*exp(-abs(x)*9.));
    }
    // From high cliffs the view can pass below the foot of the distant ridges.
    gl_FragColor=vec4(mix(groundHaze,sky,smoothstep(-.04,0.,dir.y)),1.);
  }`

function mountainRange(radius: number, layer: number, haze: T.Color) {
  const rand = randomSeed(1282 + layer * 11)
  const f = new Forms()
  const n = 168
  const slopes = Array.from({ length: n }, (_, i) => {
    const a = (TAU * i) / n
    const peak = Math.min(1, Math.pow(0.5 + 0.5 * Math.cos(a * 7 - 1.6), 7) * 1.34)
    const base = 0.041 + 0.018 * Math.sin(a * 16 + layer) + 0.014 * Math.cos(a * 33 + layer * 9)
    const height = base + rand() * 0.026 + (layer === 2 ? 0.138 * peak : 0.022 * Math.cos(9 * a))
    return height * (0.69 + 0.154 * layer)
  })
  const at = (i: number, k: number): Vec => {
    const a = (TAU * i) / n
    const r = radius * (0.75 + 0.25 * k)
    return [Math.sin(a) * r, radius * (slopes[i % n]! * k - (1 - k) * 0.034), -Math.cos(a) * r]
  }
  for (let i = 0; i < n; i++) {
    const a = at(i, 1),
      b = at(i + 1, 1),
      c = at(i, 0),
      d = at(i + 1, 0)
    const col = new T.Color().setScalar(0.74 + 0.22 * rand())
    f.tri(a, b, c, col)
    f.tri(c, d, b, new T.Color().setScalar(0.72 + 0.19 * rand()))
  }
  const material = new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true, fog: false })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.haze = { value: haze }
    shader.vertexShader =
      'varying float height;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nheight=position.y;')
    shader.fragmentShader =
      'varying float height; uniform vec3 haze;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        'outgoingLight=mix(haze,outgoingLight,smoothstep(3.,21.,height));\n#include <opaque_fragment>',
      )
  }
  return new T.Mesh(f.geometry(), material)
}

function gradient(night: number, noon: number, evening: number, day: number, warmth: number) {
  return new T.Color(noon).lerp(new T.Color(evening), warmth).lerp(new T.Color(night), 1 - day)
}

export class Sky {
  sun = new T.Vector3()
  day = 1
  warmth = 1
  sunVisibility = 1
  private readonly reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  private strike = new T.Vector2()
  private meteor = new T.Vector4(0, 0, -1, 1)
  private nextMeteor = 0
  private lastMeteor = -10
  private random = randomSeed(881)
  private sunLight = new T.DirectionalLight()
  private fill = new T.HemisphereLight()
  private bounce = new T.DirectionalLight()
  private fog = new T.Fog(0xffcd8f)
  private sky = new T.Mesh(
    new T.SphereGeometry(548, 32, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: {
        zenith: { value: new T.Color() },
        horizon: { value: new T.Color() },
        groundHaze: { value: this.fog.color },
        sun: { value: this.sun },
        day: { value: 1 },
        warmth: { value: 1 },
        flow: { value: 0 },
        cover: { value: 0 },
        flash: { value: 0 },
        strike: { value: this.strike },
        meteor: { value: this.meteor },
      },
      vertexShader: `varying vec3 ray;
      void main(){ ray=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: skyShader,
    }),
  )
  private ridges = [350, 398, 460].map((r, i) => mountainRange(r, i, this.fog.color))
  constructor(scene: T.Scene) {
    scene.fog = this.fog
    // Let opaque scenery fill depth before shading the procedural clouds.
    this.sky.renderOrder = 1
    const key = this.sunLight
    this.setShadows(balanced.shadows)
    Object.assign(key.shadow.camera, { left: -21, right: 21, top: 21, bottom: -21, near: 1, far: 119 })
    key.shadow.normalBias = 0.023
    key.shadow.bias = -0.00022
    key.shadow.radius = 2
    key.shadow.camera.updateProjectionMatrix()
    this.bounce.position.set(1, 1.7, 1.87)
    scene.add(this.sky, ...this.ridges, this.fill, key, key.target, this.bounce)
  }
  setShadows(size: number) {
    const key = this.sunLight
    key.castShadow = size > 0
    if (key.shadow.mapSize.x === size) return
    key.shadow.map?.dispose()
    key.shadow.map = null
    key.shadow.mapSize.set(size, size)
  }
  update(hour: number, camera: T.Camera, focus: Point, weather: Weather, elapsed: number) {
    const angle = ((hour - 6.15) * TAU) / 24
    const elevation = Math.sin(angle)
    const day = (this.day = smooth(-0.24, 0.052, elevation))
    const warm = (this.warmth = 1 - smooth(0.09, 0.62, elevation))
    const night = elevation < -0.118
    const azimuth = night ? 0.34 + Math.cos(angle) * 0.411 : 1.59 + Math.cos(angle) * 1.32
    const h = night ? Math.max(0.06, -elevation * 0.62) : elevation
    this.sun.set(-Math.sin(azimuth) * Math.sqrt(1 - h * h), h, -Math.cos(azimuth) * Math.sqrt(1 - h * h))
    this.sky.position.copy(camera.position)
    const u = this.sky.material.uniforms
    u.day!.value = day
    u.warmth!.value = warm
    const { cover, dust } = weather
    if (day > 0.1 || cover > 0.42 || this.reduceMotion.matches) {
      this.meteor.z = -1
      this.nextMeteor = elapsed + 4
    } else {
      if (elapsed >= this.nextMeteor) {
        const look = camera.getWorldDirection(new T.Vector3())
        const bearing = Math.atan2(look.z, look.x) + (this.random() - 0.5) * 0.39
        this.meteor.set(Math.cos(bearing), Math.sin(bearing), 0, this.random() < 0.5 ? -1 : 1)
        this.lastMeteor = elapsed
        this.nextMeteor = elapsed + 12 + this.random() * 20
      }
      this.meteor.z = (elapsed - this.lastMeteor) / 1.08
    }
    const flash = this.reduceMotion.matches ? 0 : weather.lightning ** 2
    if (flash > 0 && u.flash!.value === 0) {
      const look = camera.getWorldDirection(new T.Vector3())
      const angle =
        Math.atan2(look.z, look.x) + (Math.random() > 0.5 ? 1 : -1) * (0.13 + 0.21 * Math.random())
      this.strike.set(Math.cos(angle), Math.sin(angle))
    }
    const dark = smooth(0.3, 1, cover)
    this.sunVisibility = 1 - smooth(0.06, 0.77, cover)
    u.cover!.value = cover
    u.flow!.value = weather.flow
    u.flash!.value = flash
    u.zenith!.value = gradient(0x0b1438, 0x257dba, 0x3e7ea4, day, warm)
    u.horizon!.value = gradient(0x646e9a, 0xb4e3ff, 0xff9852, day, warm).multiplyScalar(1 + day * 0.43)
    this.fog.color.copy(gradient(0x434d77, 0xbdd7dd, 0xf3a06b, day, warm))
    const haze = new T.Color(0x394263).lerp(new T.Color(0x859eaf), day)
    const windHaze = new T.Color(0x4c4460).lerp(new T.Color(0xe4b377), day)
    u.zenith!.value.lerp(new T.Color(0x171d3a).lerp(new T.Color(0x32405a), day), dark)
    u.horizon!.value.lerp(haze, dark).lerp(windHaze, dust * 0.54)
    this.fog.color.lerp(haze, dark).lerp(windHaze, dust * 0.56)
    const clarity = 1 - 0.46 * weather.rain - 0.23 * dust
    this.fog.far = range.landscape.y * clarity
    this.fog.near = this.fog.far * 0.25 * clarity
    this.ridges.forEach((ridge, i) => {
      ridge.position.set(focus.x, 0, focus.z)
      ridge.material.color.copy(gradient(0x22284b, 0x557597, 0x9b5555, day, warm))
      ridge.material.color
        .lerp(this.fog.color, 0.04 + i * 0.33)
        .lerp(this.fog.color, 0.8 * dark + 0.38 * dust)
    })
    const key = this.sunLight
    key.target.position.set(focus.x, 0, focus.z)
    key.position
      .copy(this.sun)
      .setY(clamp(h + 0.142, 0.27, 1))
      .normalize()
      .multiplyScalar(58)
      .add(key.target.position)
    key.color.copy(gradient(0x94baff, 0xfff0d7, 0xffc478, day, warm))
    key.color.lerp(new T.Color(0xc3deff), dark)
    key.intensity =
      mix(1.42, 3.07 + warm * 1.43, day) * (1 - (0.62 + 0.29 * day) * dark - 0.24 * dust) + flash * 1.65
    this.fill.color.copy(gradient(0x779ff9, 0xc0e2ff, 0xffe6dc, day, warm))
    this.fill.groundColor.copy(gradient(0x755979, 0xffad73, 0xd27856, day, warm))
    this.fill.color.lerp(new T.Color(0x738abd).lerp(new T.Color(0xc7e4ff), day), dark)
    this.fill.groundColor.lerp(new T.Color(0x464963).lerp(new T.Color(0x838794), day), dark)
    this.fill.intensity = mix(0.83, 1.12, day) + (0.31 + 0.19 * (1 - day)) * dark + 0.48 * flash
    this.bounce.color.copy(gradient(0x858cdc, 0xffe1ad, 0xffedc4, day, warm))
    this.bounce.intensity = mix(0.31, 0.55, day) * (1 - 0.38 * dark)
  }
}
