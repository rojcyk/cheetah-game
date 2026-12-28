import { balanced, presets, type Graphics } from '../render/graphics.ts'
import { updateRange } from './range.ts'

const storageKey = 'acacia.graphics'

function slider(value: unknown, min: number, max: number, step = 5, fallback = 100) {
  return typeof value === 'number' && value >= min && value <= max && value % step === 0 ? value : fallback
}

export function readGraphics(): Graphics {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (saved && typeof saved === 'object') {
      const g = saved as Partial<Graphics>
      return {
        resolution: slider(g.resolution, 50, 125),
        viewDistance: slider(g.viewDistance, 80, 200, 10, balanced.viewDistance),
        grass: slider(g.grass, 0, 100),
        antialias: g.antialias === 0 || g.antialias === 4 ? g.antialias : balanced.antialias,
        shadows: g.shadows === 0 || g.shadows === 1024 ? g.shadows : balanced.shadows,
        adaptive: g.adaptive !== false,
        reflections: g.reflections !== false,
        occlusion: g.occlusion !== false,
        bloom: g.bloom !== false,
      }
    }
  } catch {
    // Invalid or unavailable storage should never prevent startup.
  }
  return balanced
}

export function graphicsControls(onChange: (graphics: Graphics) => void) {
  const panel = document.getElementById('graphics')!
  // Only named controls belong to a graphics preset. Screen mode is browser state.
  const inputs = panel.querySelectorAll<HTMLInputElement>('input[name]')
  const choices = document.getElementById('presets')!
  const title = document.getElementById('quality-title')!
  const warning = document.getElementById('graphics-warning')!
  const buttons = new Map<HTMLButtonElement, Graphics>()
  let current = readGraphics()

  function apply(settings: Graphics, save = true) {
    current = settings
    let matched = false
    for (const [button, preset] of buttons) {
      const active = (Object.keys(preset) as (keyof Graphics)[]).every((key) => preset[key] === settings[key])
      button.setAttribute('aria-pressed', String(active))
      if (active) matched = true
    }
    title.textContent = matched ? 'Quality preset' : 'Custom settings'
    for (const input of inputs) {
      const value = settings[input.name as keyof Graphics]
      if (input.type === 'checkbox') input.checked = value === true
      else if (input.type === 'radio') input.checked = Number(input.value) === value
      else {
        input.value = String(value)
        updateRange(input, input.name === 'viewDistance' ? ' m' : '%')
      }
    }
    onChange(settings)
    if (!save) return
    try {
      localStorage.setItem(storageKey, JSON.stringify(settings))
      warning.hidden = true
    } catch {
      warning.hidden = false
    }
  }

  for (const [name, preset] of Object.entries(presets)) {
    const button = document.createElement('button')
    button.textContent = name
    button.onclick = () => apply(preset)
    choices.append(button)
    buttons.set(button, preset)
  }
  for (const input of inputs) {
    input.oninput = () => {
      const value = input.type === 'checkbox' ? input.checked : Number(input.value)
      apply({ ...current, [input.name]: value })
    }
  }
  document.getElementById('reset-graphics')!.onclick = () => apply(balanced)
  apply(current, false)
}
