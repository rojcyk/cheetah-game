import * as T from 'three'
import { balanced } from './graphics.ts'

// All cameras, including the reflection and shadow passes, must agree on
// what is in range. The player's position is independent of camera orbit.
export const streamOrigin = { value: new T.Vector2() }

// The lake's mirror camera sees the default layer. Fine ground cover
// is smaller than a reflection texel, so draw it only in the main view.
export const groundDetailLayer = 1

export const range = {
  groundCover: new T.Vector2(27, 41),
  landscape: new T.Vector2(),
  wildlife: new T.Vector2(),
  // Terrain and water must cover the full orbit of the chase camera.
  get horizon() {
    return this.landscape.y + 12
  },
} as const

// Keep the same uniforms when the slider moves. All the streamed meshes
// and their depth passes can use their existing shader programs.
export function setViewDistance(metres: number) {
  range.landscape.set(metres * 0.72, metres)
  // Don't draw stationary herds beyond the active simulation.
  const animals = Math.min(112, metres * 0.86)
  range.wildlife.set(animals * 0.76, animals)
}
setViewDistance(balanced.viewDistance)

// Match the circular streaming boundary, even at the sides of a wide
// screen. Leave the separate exponential fog in the caves unchanged.
export function radialFog(shader: T.WebGLProgramParametersWithUniforms) {
  shader.vertexShader = shader.vertexShader.replace(
    '#include <fog_vertex>',
    `#include <fog_vertex>
    #if defined(USE_FOG) && !defined(FOG_EXP2)
      vFogDepth = length(mvPosition.xyz);
    #endif`,
  )
}

// Screen-door coverage on opaque geometry keeps depth, skinning, shadows
// and intersecting leaves correct, without sorting translucent triangles.
export function faded<M extends T.Material>(base: M, limits: T.Vector2, cameraFade = 0): M {
  const material = base.clone()
  material.customProgramCacheKey = () => base.customProgramCacheKey() + '-fade-' + cameraFade
  material.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer)
    radialFog(shader)
    shader.uniforms.streamOrigin = streamOrigin
    shader.uniforms.streamRange = { value: limits }
    const varying = 'varying float streamVisibility;\n'
    shader.vertexShader =
      varying +
      'uniform vec2 streamOrigin, streamRange;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
      #include <project_vertex>
      vec4 worldSample = vec4(transformed,1.);
      #ifdef USE_INSTANCING
        worldSample=instanceMatrix*worldSample;
      #endif
      float streamDistance=distance((modelMatrix*worldSample).xz,streamOrigin);
      streamVisibility=1.-smoothstep(streamRange.x,streamRange.y,streamDistance);
      ${cameraFade ? `streamVisibility *= smoothstep(.32, ${cameraFade.toFixed(2)}, -mvPosition.z);` : ''}
      `,
      )
    shader.fragmentShader =
      varying +
      shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `
      #include <clipping_planes_fragment>
      if(streamVisibility < 1.) {
        float threshold=fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715))));
        if(streamVisibility <= threshold) discard;
      }
    `,
      )
  }
  return material
}
export const shadowFade = (limits: T.Vector2) =>
  faded(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }), limits)
