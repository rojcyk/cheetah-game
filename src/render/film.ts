import * as T from 'three'
import { balanced, renderRatio, supportedAntialias, type Graphics } from './graphics.ts'
import type { Sky } from './sky.ts'
import { SubjectPass } from './subjects.ts'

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
const grain = `
  float grain(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
`
// Light shafts carry the same low-frequency detail as the bloom texture.
// Accumulate them there, reusing the first blur target once its work is done.
const shafts = `
  varying vec2 vUv;
  uniform sampler2D bloom;
  uniform vec2 source;
  uniform float sunlight;
  ${grain}
  void main(){
    vec2 delta=(source-vUv)*(.924/32.);
    vec2 at=vUv+grain(gl_FragCoord.xy)*delta;
    vec3 rays=vec3(0.);
    for(int i=0;i<32;i++) {
      rays+=min(texture2D(bloom,at).rgb,vec3(2.))*float(32-i)/528.;
      at+=delta;
    }
    gl_FragColor=vec4(texture2D(bloom,vUv).rgb+sunlight*rays*(.147/.18),1.);
  }`
const grade = `
  varying vec2 vUv;
  uniform sampler2D frame, bloom;
  uniform bool occlusion, glow;
  uniform float boost, time, lens;
  uniform sampler2D depth;
  uniform vec2 texel, clipRange;
  float linearZ(vec2 uv) {return clipRange.x/(1.-(1.-clipRange.x/clipRange.y)*texture2D(depth,uv).r);}
  float obscurance(vec2 uv,float center) {
    float dz=center-linearZ(uv);
    return clamp(dz*22.,-1.,1.)*(1.-smoothstep(.095,.58,abs(dz)));
  }
  ${grain}
  float ambientOcclusion(){
    float center=linearZ(vUv);
    if(center>=42.) return 1.;
    float ao=0.;
    float spin=grain(gl_FragCoord.xy)*3.14159;
    vec2 direction=vec2(cos(spin),sin(spin));
    for(int i=0;i<5;i++){
      vec2 tap=direction*texel*(2.+float(i)*36./center);
      ao+=max(0.,obscurance(vUv+tap,center)+obscurance(vUv-tap,center));
      direction=mat2(-.73737,.67549,-.67549,-.73737)*direction;
    }
    return 1.-min(.53,ao*.088)*(1.-smoothstep(20.,42.,center));
  }
  // Focus through the centre marks. The median ignores thin grass blades
  // crossing the subject. Blur grows gently with magnification.
  vec3 focusLens(vec3 colour){
    float a=linearZ(vec2(.493,.5)), b=linearZ(vec2(.5)), c=linearZ(vec2(.507,.5));
    float focus=max(1.,max(min(a,b),min(max(a,b),c)));
    float z=linearZ(vUv);
    float blur=smoothstep(.18,1.,abs(1.-focus/z)) * (.68+.21*lens);
    if(blur<.08) return colour;
    vec2 spread=texel*blur;
    vec2 dir=vec2(1.,0.);
    vec3 sum=colour*2.;
    for(int i=0;i<8;i++){
      sum+=texture2D(frame,vUv+spread*dir).rgb;
      dir=mat2(.707,.707,-.707,.707)*dir;
    }
    return sum*.1;
  }
  void main(){
    vec3 c=texture2D(frame,vUv).rgb;
    if(lens>0.) c=focusLens(c);
    if(occlusion) c*=ambientOcclusion();
    if(glow) c+=texture2D(bloom,vUv).rgb*.18;
    vec2 d=vUv-.5;
    if(boost>.001 && distance(d,vec2(0.,.04))>.29) {
      vec2 ray = d-vec2(0.,.04);
      float edge = smoothstep(.29,.57,length(ray));
      vec2 drift = ray*.009*boost*edge;
      vec3 smear = texture2D(frame,vUv-drift).rgb+texture2D(frame,vUv-2.*drift).rgb+texture2D(frame,vUv-3.*drift).rgb;
      c=mix(c,smear/3.,boost*edge*.43);
      // Short, tapered sunlit trails flow outwards in the periphery.
      float angle=(atan(ray.y,ray.x)+3.141593)*36.92395;
      float seed=fract(sin(floor(angle)*78.233)*43758.54);
      float radius=length(ray);
      float head=fract(seed*58.+time*(1.3+seed*1.6))*.68+.2;
      float tail = (head-radius)/(.075+.18*seed);
      float shape=smoothstep(0.,.26,tail)*(1.-smoothstep(.26,1.,tail));
      float streak=1.-smoothstep(.012,.11,abs(fract(angle)-.5)*(.5+tail*tail));
      c+=vec3(1.,.79,.48)*boost*edge*shape*streak*.56*smoothstep(.33,.9,seed);
    }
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
  readonly antialiasLevels: readonly number[]
  private renderer: T.WebGLRenderer
  private graphics = balanced
  private hdr = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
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
  private rays = new T.ShaderMaterial({
    vertexShader,
    fragmentShader: shafts,
    uniforms: {
      bloom: { value: this.vertical.texture },
      source: { value: new T.Vector2() },
      sunlight: { value: 1 },
    },
  })
  private finish = new T.ShaderMaterial({
    vertexShader,
    fragmentShader: grade,
    uniforms: {
      frame: { value: this.hdr.texture },
      bloom: { value: this.vertical.texture },
      glow: { value: balanced.bloom },
      occlusion: { value: balanced.occlusion },
      clipRange: { value: new T.Vector2() },
      depth: { value: this.hdr.depthTexture },
      texel: { value: new T.Vector2() },
      boost: { value: 0 },
      lens: { value: 0 },
      time: { value: 0 },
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
    const gl = this.renderer.getContext() as WebGL2RenderingContext
    this.antialiasLevels = supportedAntialias(
      gl,
      this.hdr.texture.type === T.HalfFloatType ? gl.RGBA16F : gl.RGBA8,
    )
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = T.PCFSoftShadowMap
    this.quad.frustumCulled = false
  }
  setGraphics(graphics: Graphics) {
    this.graphics = graphics
    this.finish.uniforms.glow!.value = graphics.bloom
    this.finish.uniforms.occlusion!.value = graphics.occlusion
    if (this.hdr.samples !== graphics.antialias) {
      // Reallocate the multisample buffer even if the dimensions stay the same.
      this.hdr.dispose()
      this.hdr.samples = graphics.antialias
    }
  }
  resize(w: number, h: number, scale: number) {
    const ratio = renderRatio(w, h, window.devicePixelRatio, scale, this.graphics)
    const width = Math.max(1, Math.round(w * ratio))
    const height = Math.max(1, Math.round(h * ratio))
    const canvas = this.renderer.domElement
    if (
      this.hdr.width === width &&
      this.hdr.height === height &&
      canvas.width === width &&
      canvas.height === height
    )
      return
    // Round once for both passes. Three floors fractional drawing-buffer dimensions.
    this.renderer.setDrawingBufferSize(width, height, 1)
    this.hdr.setSize(width, height)
    this.finish.uniforms.texel!.value.set(1 / this.hdr.width, 1 / this.hdr.height)
    this.horizontal.setSize(Math.ceil(this.hdr.width / 5), Math.ceil(this.hdr.height / 5))
    this.vertical.setSize(this.horizontal.width, this.horizontal.height)
  }
  private renderBloom(camera: T.PerspectiveCamera, sky: Sky | undefined) {
    const r = this.renderer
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
    const projected = sky?.sun.clone().add(camera.position).project(camera)
    const sunlight = sky && projected && projected.z < 1 && sky.sun.y > 0 ? sky.day * sky.sunVisibility : 0
    if (sunlight > 0 && projected) {
      this.rays.uniforms.source!.value.set(projected.x * 0.5 + 0.5, projected.y * 0.5 + 0.5)
      this.rays.uniforms.sunlight!.value = sunlight
      this.quad.material = this.rays
      r.setRenderTarget(this.horizontal)
      r.render(this.quad, this.screen)
    }
    return sunlight > 0 ? this.horizontal.texture : this.vertical.texture
  }
  private subjects?: SubjectPass
  identify(scene: T.Scene, camera: T.PerspectiveCamera) {
    this.subjects ??= new SubjectPass()
    return this.subjects.read(this.renderer, scene, camera, this.hdr.depthTexture!)
  }
  render(
    scene: T.Scene,
    camera: T.PerspectiveCamera,
    sky: Sky | undefined,
    time: number,
    boost: number,
    photography = false,
  ) {
    const r = this.renderer
    r.setRenderTarget(this.hdr)
    r.render(scene, camera)
    const u = this.finish.uniforms
    u.bloom!.value = this.graphics.bloom ? this.renderBloom(camera, sky) : null
    u.time!.value = time
    u.boost!.value = photography ? 0 : boost
    u.lens!.value = photography ? camera.zoom : 0
    u.clipRange!.value.set(camera.near, camera.far)
    this.quad.material = this.finish
    r.setRenderTarget(null)
    r.render(this.quad, this.screen)
  }
}
