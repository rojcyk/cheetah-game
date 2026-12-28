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
