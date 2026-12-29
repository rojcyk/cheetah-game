export const balanced = {
  resolution: 100,
  viewDistance: 130,
  adaptive: true,
  antialias: 2,
  shadows: 2048,
  grass: 100,
  reflections: true,
  occlusion: true,
  bloom: true,
}

export type Graphics = typeof balanced

export const mobileBalanced: Graphics = { ...balanced, antialias: 0, shadows: 1024 }

export const antialiasLevels = [0, 2, 4] as const

// WebGL can round a missing sample count up, even when it is below MAX_SAMPLES.
// The scene's colour and depth attachments must support the same exact count.
export function supportedAntialias(gl: WebGL2RenderingContext, colorFormat: number) {
  const samples = (format: number): Int32Array | null =>
    gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES)
  const color = samples(colorFormat)
  const depth = samples(gl.DEPTH_COMPONENT24)
  return antialiasLevels.filter((n) => n === 0 || (color?.includes(n) && depth?.includes(n)))
}

export const presets = {
  Performance: {
    resolution: 75,
    viewDistance: 100,
    adaptive: true,
    antialias: 0,
    shadows: 0,
    grass: 50,
    reflections: false,
    occlusion: false,
    bloom: false,
  },
  Balanced: balanced,
  Quality: { ...balanced, resolution: 125, viewDistance: 200, adaptive: false, antialias: 4 },
} satisfies Record<string, Graphics>

export const minimumScale = 0.7

// Screen resolution does not affect the separate sun shadow pass.
// On touch devices give that buffer a smaller budget under sustained load.
export function shadowSize(graphics: Graphics, scale: number, touch: boolean) {
  return touch && graphics.adaptive && scale < 1 ? Math.min(graphics.shadows, 1024) : graphics.shadows
}

export function renderRatio(w: number, h: number, dpr: number, scale: number, graphics: Graphics) {
  const pixels = w * h
  const full = Math.min(dpr, 1.6, Math.sqrt(2350000 / pixels))
  const manual = graphics.resolution / 100
  if (!graphics.adaptive || scale === 1) return full * manual

  // Protect small displays at one pixel per CSS pixel or 800 × 600 pixels
  // in total, whichever is smaller. A high-DPR phone can still shed work.
  const floor = Math.min(full, 1, Math.sqrt((800 * 600) / pixels))
  const lowest = Math.max(full * minimumScale, floor)
  // Space both steps across the usable range, even near the floor.
  const reduction = (1 - scale) / (1 - minimumScale)
  return (full - (full - lowest) * reduction) * manual
}
