import * as T from 'three'
import { randomSeed, smooth } from '../game/math.ts'
import type { Dungeon } from '../game/dungeon.ts'
import { floorY } from '../game/passage.ts'
import type { Fauna } from '../models/animals.ts'
import { Forms, type Vec } from '../models/forms.ts'

const dissolveAt = 1.95
const dissolveDuration = 1.05
const lifetime = 1.2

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
// the dissolving edge reaches it. The motes then drift independently.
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
      uniforms: { progress },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `
      attribute vec4 origin;
      attribute vec4 motion;
      uniform float progress;
      varying vec2 uvSpark;
      varying float strength;
      void main(){
        float age=max(0.,(progress-origin.w)*${dissolveDuration.toFixed(2)});
        float life=clamp(age/motion.w,0.,1.);
        float twinkle=.82+.18*cos(age*18.+origin.y*30.);
        strength=smoothstep(0.,.04,age)*(1.-smoothstep(.38,1.,life))*twinkle;
        vec3 p=origin.xyz;
        p.xy+=motion.xy*age;
        p.x+=.12*sin(6.*age)*sin(origin.y*40.);
        p.y+=.32*age*age;
        uvSpark=position.xy*2.;
        p.xy+=position.xy*motion.z*twinkle*(1.-.45*life);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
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

export function rescueHeart(scene: T.Scene) {
  const root = new T.Group()
  root.name = 'Rescue heart'
  root.visible = false
  scene.add(root)
  const opacity = { value: 0 }
  const progress = { value: 0 }
  const gem = new T.Mesh(
    heartCut(),
    new T.ShaderMaterial({
      vertexColors: true,
      uniforms: { progress },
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
    void main() {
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
  return (room: Dungeon, fauna: Fauna, camera: T.PerspectiveCamera) => {
    const animal = room.animals[0]
    const age = room.rescueAge
    root.visible = !!animal && age > 0 && age < dissolveAt + dissolveDuration + lifetime
    if (!root.visible || !animal) return
    const rise = smooth(0, dissolveAt + dissolveDuration, age)
    const pop = smooth(0, 0.17, age) * (1 + 0.18 * (1 - smooth(0.17, 0.37, age)))
    // Stay over the release point as the animal runs past the camera.
    const { x, z } = animal.herd
    root.position.set(x, floorY(z) + fauna.standingHeight(animal) + 0.48 + 0.98 * rise, z)
    root.quaternion.copy(camera.quaternion)
    root.scale.setScalar(0.067 * root.position.distanceTo(camera.position) * pop)
    spin(gem.rotation, age)
    progress.value = (age - dissolveAt) / dissolveDuration
    gem.visible = progress.value < 1
    glow.visible = gem.visible
    opacity.value = 1 - smooth(0, 1, progress.value)
    dust.visible = progress.value > 0
  }
}
