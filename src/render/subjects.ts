import * as T from 'three'
import type { Species } from '../game/wildlife.ts'

export type Subject =
  Species | `baby ${Species}` | 'cheetah' | 'starling' | 'bird' | 'butterfly' | 'bat' | 'lizard'

const subjectLayer = 2
const labels: Subject[] = []
const codes = new WeakMap<T.Object3D, number>()

// Pooled skins and instanced batches keep the same species for their lifetimes.
export function identify(root: T.Object3D, label: Subject) {
  if (!labels.includes(label)) labels.push(label)
  const code = labels.indexOf(label) + 1
  root.traverse((part) => {
    if (!(part instanceof T.Mesh) || !part.material.depthWrite) return
    part.layers.enable(subjectLayer)
    codes.set(part, code)
  })
}

export function visibleSubjects(pixels: Uint8Array, names: readonly Subject[]) {
  const counts = new Map<Subject, number>()
  for (let i = 0; i < pixels.length; i += 4) {
    const name = names[pixels[i]! - 1]
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  // Reject isolated pixels at silhouettes and distant specks. Give the
  // subject occupying the largest part of the picture the first caption.
  return [...counts]
    .filter(([, n]) => n >= 12)
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name)
}

// Only run at shutter time. Draw animal IDs through the same skinning and
// instance transforms, checking each sample against the finished scene depth.
// This includes partial views through grass, branches and the rescue gate.
export class SubjectPass {
  private target = new T.WebGLRenderTarget(1, 1)
  private material = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { code: { value: 0 }, frameDepth: { value: null }, size: { value: new T.Vector2() } },
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      void main(){
        #include <skinbase_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
      }`,
    fragmentShader: `
      uniform sampler2D frameDepth;
      uniform vec2 size;
      uniform float code;
      void main(){
        float z=texture2D(frameDepth,gl_FragCoord.xy/size).x;
        if(abs(z-gl_FragCoord.z) > .012*(1.-gl_FragCoord.z)) discard;
        gl_FragColor=vec4(code/255.,0.,0.,1.);
      }`,
  })
  constructor() {
    this.material.onBeforeRender = (_renderer, _scene, _camera, _geometry, object) => {
      this.material.uniforms.code!.value = codes.get(object) ?? 0
      this.material.uniformsNeedUpdate = true
    }
  }

  read(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.PerspectiveCamera, depth: T.DepthTexture) {
    const { target, material } = this
    const width = Math.max(1, Math.round(360 * Math.min(1, camera.aspect)))
    const height = Math.max(1, Math.round(360 / Math.max(1, camera.aspect)))
    target.setSize(width, height)
    material.uniforms.size!.value.set(width, height)
    material.uniforms.frameDepth!.value = depth
    const mask = camera.layers.mask
    const background = scene.background
    const override = scene.overrideMaterial
    const previous = renderer.getRenderTarget()
    try {
      camera.layers.set(subjectLayer)
      scene.background = null
      scene.overrideMaterial = material
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      const pixels = new Uint8Array(width * height * 4)
      renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels)
      return visibleSubjects(pixels, labels)
    } finally {
      renderer.setRenderTarget(previous)
      scene.background = background
      scene.overrideMaterial = override
      camera.layers.mask = mask
    }
  }
}
