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

// Scale the original pixel budget, including its adaptive floor. A lower
// manual setting should still make a difference on small screens.
export function renderRatio(w: number, h: number, dpr: number, scale: number, graphics: Graphics) {
  const full = Math.min(dpr, 1.6, Math.sqrt(2350000 / (w * h)))
  const adaptive = Math.min(full, Math.max(full * scale, Math.sqrt(1000000 / (w * h))))
  return (graphics.adaptive ? adaptive : full) * (graphics.resolution / 100)
}
