import * as T from 'three'
import type { Sky } from './sky.ts'

const vertexShader = `
  varying vec2 vUv;
  void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}
`
const bloom = `
  varying vec2 vUv;
  uniform sampler2D frame;
  uniform vec2 axis;
  uniform float cutoff;
  void main(){
    vec3 glow=vec3(0.);
    for(int i=-5;i<=5;i++){
      float k=float(i);
      vec3 c=texture2D(frame,vUv+k*axis).rgb;
      float y=dot(c,vec3(.21,.72,.07));
      glow+=c*smoothstep(cutoff,cutoff+.56,y)*exp(-k*k*.106);
    }
    gl_FragColor=vec4(glow*.187,1.);
  }`
const grade = `
  varying vec2 vUv;
  uniform sampler2D frame, bloom;
  uniform vec2 source;
  uniform float sunlight;
  uniform sampler2D depth;
  uniform vec2 texel, clipRange;
  float linearZ(vec2 uv) {return clipRange.x/(1.-(1.-clipRange.x/clipRange.y)*texture2D(depth,uv).r);}
  float obscurance(vec2 uv,float center) {
    float dz=center-linearZ(uv);
    return clamp(dz*22.,-1.,1.)*(1.-smoothstep(.095,.58,abs(dz)));
  }
  float grain(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
  void main(){
    vec3 c=texture2D(frame,vUv).rgb;
    vec3 glow=texture2D(bloom,vUv).rgb;
    vec2 delta=(source-vUv)*.042;
    vec2 at=vUv+grain(gl_FragCoord.xy)*delta;
    vec3 rays=vec3(0.);
    for(int i=0;i<22;i++) {
      rays+=min(texture2D(bloom,at).rgb,vec3(2.))*float(22-i)/253.;
      at+=delta;
    }
    float center=linearZ(vUv);
    if(center<42.) {
      float ao=0.;
      float spin=grain(gl_FragCoord.xy)*3.14159;
      for(int i=0;i<8;i++){
        float theta=spin+float(i)*2.39996;
        vec2 tap=vec2(cos(theta),sin(theta))*texel*(2.+float(i)*21./center);
        ao+=max(0.,obscurance(vUv+tap,center)+obscurance(vUv-tap,center));
      }
      c*=1.-min(.53,ao*.055)*(1.-smoothstep(20.,42.,center));
    }
    c+=glow*.18+sunlight*rays*.147;
    vec2 d=vUv-.5;
    c*=1.02-.65*dot(d,d);
    // Filmic shoulder, cool shadow tint and a fine screen-space dither.
    c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);
    float l=dot(c,vec3(.213,.715,.072));
    c=mix(vec3(l),c,.997)+vec3(.011,.017,.028)*pow(max(1.-l,0.),3.);
    c+=.006*(grain(gl_FragCoord.xy)-.5);
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
  }`

export class Film {
  private renderer: T.WebGLRenderer
  private hdr = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    samples: 4,
    depthTexture: new T.DepthTexture(1, 1),
  })
  private horizontal = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false })
  private vertical = this.horizontal.clone()
  private screen = new T.OrthographicCamera()
  private blur = new T.ShaderMaterial({
    vertexShader,
    fragmentShader: bloom,
    uniforms: {
      frame: { value: this.hdr.texture },
      axis: { value: new T.Vector2() },
      cutoff: { value: 0.7 },
    },
  })
  private finish = new T.ShaderMaterial({
    vertexShader,
    fragmentShader: grade,
    uniforms: {
      frame: { value: this.hdr.texture },
      bloom: { value: this.vertical.texture },
      clipRange: { value: new T.Vector2() },
      depth: { value: this.hdr.depthTexture },
      texel: { value: new T.Vector2() },
      source: { value: new T.Vector2() },
      sunlight: { value: 1 },
    },
  })
  private quad = new T.Mesh(new T.PlaneGeometry(2, 2), this.blur)
  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new T.WebGLRenderer({ canvas, powerPreference: 'high-performance' })
    if (
      !this.renderer.extensions.has('EXT_color_buffer_float') &&
      !this.renderer.extensions.has('EXT_color_buffer_half_float')
    ) {
      for (const target of [this.hdr, this.horizontal, this.vertical])
        target.texture.type = T.UnsignedByteType
    }
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = T.PCFSoftShadowMap
    this.quad.frustumCulled = false
  }
  resize(w: number, h: number) {
    const ratio = Math.min(window.devicePixelRatio, 1.6, Math.sqrt(2350000 / (w * h)))
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(w, h, false)
    this.hdr.setSize(Math.round(w * ratio), Math.round(h * ratio))
    this.finish.uniforms.texel!.value.set(1 / this.hdr.width, 1 / this.hdr.height)
    this.horizontal.setSize(Math.ceil(w / 4), Math.ceil(h / 4))
    this.vertical.setSize(this.horizontal.width, this.horizontal.height)
  }
  render(scene: T.Scene, camera: T.PerspectiveCamera, sky: Sky) {
    const r = this.renderer
    r.setRenderTarget(this.hdr)
    r.render(scene, camera)
    const b = this.blur.uniforms
    this.quad.material = this.blur
    b.frame!.value = this.hdr.texture
    b.axis!.value.set(1 / this.horizontal.width, 0)
    b.cutoff!.value = 0.66
    r.setRenderTarget(this.horizontal)
    r.render(this.quad, this.screen)
    b.frame!.value = this.horizontal.texture
    b.axis!.value.set(0, 1 / this.vertical.height)
    b.cutoff!.value = -0.56
    r.setRenderTarget(this.vertical)
    r.render(this.quad, this.screen)
    const projected = sky.sun.clone().add(camera.position).project(camera)
    const u = this.finish.uniforms
    u.clipRange!.value.set(camera.near, camera.far)
    u.source!.value.set(projected.x * 0.5 + 0.5, projected.y * 0.5 + 0.5)
    u.sunlight!.value = projected.z < 1 && sky.sun.y > 0 ? sky.day * sky.sunVisibility : 0
    this.quad.material = this.finish
    r.setRenderTarget(null)
    r.render(this.quad, this.screen)
  }
}
