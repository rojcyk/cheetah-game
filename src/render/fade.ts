import * as T from 'three'

// All cameras, including the reflection and shadow passes, must agree on
// what is in range. The player's position is independent of camera orbit.
export const streamOrigin = { value: new T.Vector2() }

// The lake's mirror camera sees the default layer. Fine ground cover
// is smaller than a reflection texel, so draw it only in the main view.
export const groundDetailLayer = 1

export const range = {
  groundCover: [27, 41],
  landscape: [63, 101],
  wildlife: [61, 88],
} as const

// Screen-door coverage on opaque geometry keeps depth, skinning, shadows
// and intersecting leaves correct, without sorting translucent triangles.
export function faded<M extends T.Material>(
  base: M,
  [near, far]: readonly [number, number],
  cameraFade = 0,
): M {
  const material = base.clone()
  material.customProgramCacheKey = () =>
    base.customProgramCacheKey() + '-fade-' + near + '-' + far + '-' + cameraFade
  material.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer)
    shader.uniforms.streamOrigin = streamOrigin
    const varying = 'varying float streamVisibility;\n'
    shader.vertexShader =
      varying +
      'uniform vec2 streamOrigin;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
      #include <project_vertex>
      vec4 worldSample = vec4(transformed,1.);
      #ifdef USE_INSTANCING
        worldSample=instanceMatrix*worldSample;
      #endif
      float streamDistance=distance((modelMatrix*worldSample).xz,streamOrigin);
      streamVisibility=1.-smoothstep(${near.toFixed(1)},${far.toFixed(1)},streamDistance);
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
export const shadowFade = (limits: readonly [number, number]) =>
  faded(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }), limits)
