import * as T from 'three'
import { randomSeed, smooth } from '../game/math.ts'
import type { Animal } from '../game/wildlife.ts'
import { floorY } from '../game/passage.ts'
import type { Fauna } from '../models/animals.ts'
import { Forms, type Vec } from '../models/forms.ts'

const dissolveAt = 1.95
const dissolveDuration = 1.05
const lifetime = 1.2
export const rescueTiming = {
  dissolve: dissolveAt,
  collect: dissolveAt + dissolveDuration + 0.65,
  end: dissolveAt + dissolveDuration + lifetime,
}

// Canvas coordinates in clip space, independent of render resolution.
export type HeartTarget = Readonly<{ x: number; y: number }>
export interface Rescue {
  readonly rescueAge: number
  readonly rescuedAnimal?: Animal
}

function spin(angle: T.Euler, age: number) {
  return angle.set(-0.09 + 0.12 * Math.sin(age * 2.7), age * 1.52 - 0.52, 0.07 * Math.cos(3 * age))
}

// Cut both lobes from tip to cleft. The narrow outer bevel, steep crown
// and raised table have separate normals so a glint travels face to face.
function heartCut() {
  const mesh = new Forms()
  const profile = [
    [0, -0.51],
    [0.34, -0.19],
    [0.49, 0.038],
    [0.5, 0.232],
    [0.36, 0.398],
    [0.165, 0.433],
    [0, 0.305],
  ] as const
  const crown = [0xe30059, 0xff2073, 0xe90a91, 0xff4584, 0xff98c2, 0xec237f]
  const facets = [0xff5884, 0xb60460, 0xfa3268, 0xffbace, 0xec1068, 0xff668e]
  const table = [0xf30758, 0xff2075, 0xe3046a, 0xff478d, 0xff80a6, 0xff3082]
  for (const s of [-1, 1]) {
    // Give the back the same cuts so the second half of a turn catches light too.
    for (const side of [-1, 1]) {
      const ring = (scale: number, z: number) =>
        profile.map(([x, y]): Vec => [s * x * scale, y * scale, z * side])
      const edge = ring(1, 0),
        bevel = ring(0.91, 0.089),
        top = ring(0.55, 0.224)
      const face = (a: Vec, b: Vec, c: Vec, tint: number) =>
        s === side ? mesh.tri(a, b, c, tint) : mesh.tri(a, c, b, tint)
      for (let i = 0; i < profile.length - 1; i++) {
        const j = i + 1
        face(edge[i]!, edge[j]!, bevel[j]!, 0xff9ec8)
        face(edge[i]!, bevel[j]!, bevel[i]!, 0xffc7d7)
        face(bevel[i]!, bevel[j]!, top[i]!, crown[i]!)
        face(bevel[j]!, top[j]!, top[i]!, facets[i]!)
        face(top[i]!, top[j]!, [0, 0.015, 0.27 * side], table[i]!)
      }
    }
  }
  return mesh.geometry()
}

// One mote per facet. Sample its location and rotation at the instant
// the dissolving edge reaches it. Each mote starts in the cave, then
// curves towards the counter after projection so walls can't hide it.
function sparkles(cut: T.BufferGeometry, progress: T.IUniform<number>) {
  const rand = randomSeed(517)
  const vertices = cut.getAttribute('position')
  const origin: number[] = [],
    motion: number[] = []
  const point = new T.Vector3(),
    vertex = new T.Vector3(),
    rotation = new T.Euler()
  for (let i = 0; i < vertices.count; i += 3) {
    point.set(0, 0, 0)
    const u = Math.sqrt(rand()),
      v = rand()
    const weights = [1 - u, u * (1 - v), u * v]
    for (let j = 0; j < 3; j++)
      point.addScaledVector(vertex.fromBufferAttribute(vertices, i + j), weights[j]!)
    const birth = 0.53 + point.y * 0.88 + (rand() - 0.5) * 0.08
    point.applyEuler(spin(rotation, dissolveAt + birth * dissolveDuration))
    origin.push(point.x, point.y, point.z, birth)
    motion.push(
      point.x * 1.5 + rand() * 1.7 - 0.85,
      rand() * 1.2 + 0.22,
      0.12 + rand() * 0.16,
      0.6 + rand() * (lifetime - 0.6),
    )
  }
  const particles = new T.InstancedBufferGeometry()
  const quad = new T.PlaneGeometry(1, 1)
  particles.setIndex(quad.index)
  particles.setAttribute('position', quad.getAttribute('position'))
  particles.setAttribute('origin', new T.InstancedBufferAttribute(new Float32Array(origin), 4))
  particles.setAttribute('motion', new T.InstancedBufferAttribute(new Float32Array(motion), 4))
  particles.instanceCount = vertices.count / 3
  const dust = new T.Mesh(
    particles,
    new T.ShaderMaterial({
      uniforms: { progress, destination: { value: new T.Vector2() }, collecting: { value: false } },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `
      attribute vec4 origin;
      attribute vec4 motion;
      uniform float progress;
      uniform vec2 destination;
      uniform bool collecting;
      varying vec2 uvSpark;
      varying float strength;
      void main(){
        float age=max(0.,(progress-origin.w)*${dissolveDuration.toFixed(2)});
        float arrival=${(rescueTiming.collect - dissolveAt).toFixed(2)}+(origin.w-.55)*.55+(motion.w-.9)*.38;
        float duration=collecting ? arrival-origin.w*${dissolveDuration.toFixed(2)} : motion.w;
        float life=clamp(age/duration,0.,1.);
        float twinkle=.82+.18*cos(age*18.+origin.y*30.);
        strength=smoothstep(0.,.04,age)*(1.-smoothstep(collecting ? .94 : .38,1.,life))*twinkle;
        vec3 p=origin.xyz;
        float drift=collecting ? min(age,.43) : age;
        p.xy+=motion.xy*drift;
        p.x+=.12*sin(6.*age)*sin(origin.y*40.);
        p.y+=.32*drift*drift;
        uvSpark=position.xy*2.;
        vec4 clip=projectionMatrix*modelViewMatrix*vec4(p,1.);
        vec2 size=position.xy*motion.z*twinkle;
        if(collecting) {
          float travel=smoothstep(.12,1.,life);
          float arc=4.*travel*(1.-travel);
          float aspect=projectionMatrix[0][0]/projectionMatrix[1][1];
          vec2 start=clamp(clip.xy/max(.01,clip.w),-1.08,1.08);
          vec2 center=mix(start,destination,travel);
          // Approach from below so the stream clears the numbers and compass.
          center.x+=arc*((destination.x-start.x)*.18+motion.x*.045*aspect);
          center.y-=arc*(.03+.032*motion.y+.075*(destination.y-start.y));
          gl_Position=vec4(center+size*vec2(aspect,1.)*.16,0.,1.);
        } else {
          gl_Position=clip+projectionMatrix*modelViewMatrix*vec4(size*(1.-.45*life),0.,0.);
        }
      }`,
      fragmentShader: `
      varying vec2 uvSpark;
      varying float strength;
      void main(){
        float r=dot(uvSpark,uvSpark);
        vec3 soft=vec3(1.,.017,.23)*.55*exp(-r*4.8);
        vec3 core=vec3(2.4,.42,1.3)*exp(-r*46.);
        gl_FragColor=vec4(soft+core,strength);
      }`,
    }),
  )
  dust.frustumCulled = false
  dust.renderOrder = 1
  return dust
}

export function rescueHeart(scene: T.Scene, surface = (_x: number, z: number) => floorY(z)) {
  const root = new T.Group()
  root.name = 'Rescue heart'
  root.visible = false
  scene.add(root)
  const opacity = { value: 0 }
  const progress = { value: 0 }
  const broken = { value: false }
  const gem = new T.Mesh(
    heartCut(),
    new T.ShaderMaterial({
      vertexColors: true,
      uniforms: { progress, broken },
      vertexShader: `
    varying vec3 cut;
    varying vec3 tint;
    varying vec3 local;
    void main() {
      cut=normalize(normalMatrix*normal);
      tint=color;
      local=position;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
      fragmentShader: `
    varying vec3 cut;
    varying vec3 tint;
    varying vec3 local;
    uniform float progress;
    uniform bool broken;
    void main() {
      if (broken) {
        // A small split crystal marks a sick animal even in tall grass.
        float crack = abs(local.x - (.105 - .65 * abs(local.y + .05)));
        if(crack < .046) discard;
        vec3 cold = mix(vec3(.16,.045,.30),vec3(1.,.51,.85),tint.g*1.6 + .3*cut.y);
        gl_FragColor=vec4(crack < .073 ? vec3(1.,.86,.94) : cold,1.);
        return;
      }
      vec3 cell=floor(local*24.);
      float noise=fract(sin(dot(cell,vec3(12.9898,78.233,53.339)))*43758.54);
      float edge=.53+local.y*.88+(noise-.5)*.15-progress;
      if(edge<0.) discard;
      vec3 n=normalize(cut);
      vec3 reflection=reflect(vec3(0.,0.,-1.),n);
      float flash=pow(max(0.,dot(reflection,normalize(vec3(-.6,.64,.65)))),18.);
      float rim=pow(1.-abs(n.z),2.);
      float light=.6+.66*dot(n,normalize(vec3(-.54,.8,.24)));
      vec3 c=tint*vec3(1.65,.8,1.35)*max(.23,light);
      c+=vec3(.72,.12,.43)*rim+vec3(3.2,2.,2.8)*flash;
      c+=vec3(1.7,.17,.7)*(1.-smoothstep(.0,.09,edge));
      gl_FragColor=vec4(c,1.);
    }`,
    }),
  )
  const glow = new T.Mesh(
    new T.PlaneGeometry(2.8, 2.8),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { opacity },
      vertexShader: `
      varying vec2 p;
      void main(){
        p=uv-.5;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader: `
      varying vec2 p;
      uniform float opacity;
      void main(){
        gl_FragColor=vec4(1.,.026,.22,opacity*.55*exp(-dot(p,p)*37.));
      }`,
    }),
  )
  glow.renderOrder = -1
  const dust = sparkles(gem.geometry, progress)
  root.add(glow, gem, dust)
  return (
    rescue: Rescue,
    fauna: Fauna,
    camera: T.PerspectiveCamera,
    target?: HeartTarget,
    patient?: Animal,
  ) => {
    const animal = rescue.rescuedAnimal
    const age = rescue.rescueAge
    broken.value = !!patient && !animal
    if (patient && !animal) {
      const { x, z } = patient
      root.position.set(x, surface(x, z) + 1.65 + 0.06 * Math.sin(patient.phase), z)
      const d = root.position.distanceTo(camera.position)
      root.quaternion.copy(camera.quaternion)
      root.scale.setScalar(Math.min(0.65, 0.036 * d) * smooth(25, 18, d))
      gem.rotation.set(0, 0, -0.09)
      root.visible = d < 25
      gem.visible = true
      glow.visible = dust.visible = false
      return
    }
    root.visible = !!animal && age > 0 && age < rescueTiming.end
    if (!root.visible || !animal) return
    const rise = smooth(0, dissolveAt + dissolveDuration, age)
    const pop = smooth(0, 0.17, age) * (1 + 0.18 * (1 - smooth(0.17, 0.37, age)))
    // Stay over the release point as the animal runs past the camera.
    const { x, z } = animal.herd
    root.position.set(x, surface(x, z) + fauna.standingHeight(animal) + 0.48 + 0.98 * rise, z)
    root.quaternion.copy(camera.quaternion)
    root.scale.setScalar(0.067 * root.position.distanceTo(camera.position) * pop)
    spin(gem.rotation, age)
    progress.value = (age - dissolveAt) / dissolveDuration
    gem.visible = progress.value < 1
    glow.visible = gem.visible
    opacity.value = 1 - smooth(0, 1, progress.value)
    dust.visible = progress.value > 0
    dust.material.uniforms.collecting!.value = !!target
    dust.material.depthTest = !target
    if (target) dust.material.uniforms.destination!.value.copy(target)
  }
}
