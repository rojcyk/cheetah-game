const sections = [
  ['Minimap', 'mini'],
  ['Map name', 'map-name'],
  ['Compass', 'compass'],
  ['Controls', 'action-dock', 'touch'],
  ['Top buttons', 'actions'],
  ['Logo', 'logo'],
  ['Time & weather', 'status'],
  ['Rescues', 'rescues'],
  ['FPS', 'fps'],
] as const

const storageKey = 'acacia.interface'

export function visibilityControls(openPause: () => void) {
  const list = document.getElementById('visibility')!
  const hint = document.getElementById('restore-hint')!
  const buttons = document.getElementById('actions')!
  const toggleAll = document.getElementById('show-all')!
  const toggleText = toggleAll.querySelector('span')!
  const slash = toggleAll.querySelector('path')!
  const switches = new Map<string, HTMLInputElement>()
  let hidden = new Set<string>(['fps'])
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (Array.isArray(saved)) hidden = new Set(saved.map((id) => (id === 'hints' ? 'action-dock' : id)))
  } catch {
    // Keep the default layout when storage is disabled or unreadable.
  }
  function apply(save = true) {
    const off: string[] = []
    for (const [, id, ...linked] of sections) {
      const visible = switches.get(id)!.checked
      for (const target of [id, ...linked]) document.getElementById(target)!.hidden = !visible
      if (!visible) off.push(id)
    }
    hint.hidden = !buttons.hidden
    toggleText.textContent = off.length ? 'Show all' : 'Hide all'
    slash.toggleAttribute('hidden', off.length > 0)
    if (!save) return
    try {
      localStorage.setItem(storageKey, JSON.stringify(off))
    } catch {
      // Changes still apply for the rest of this session.
    }
  }
  for (const [name, id, ...linked] of sections) {
    const label = document.createElement('label')
    label.className = 'switch-row'
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const symbol = document.createElementNS('http://www.w3.org/2000/svg', 'use')
    symbol.setAttribute('href', './settings.svg#' + id)
    icon.setAttribute('aria-hidden', 'true')
    icon.setAttribute('viewBox', '0 0 24 24')
    icon.append(symbol)
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.role = 'switch'
    input.checked = !hidden.has(id)
    input.setAttribute('aria-controls', [id, ...linked].join(' '))
    input.onchange = () => apply()
    label.append(icon, name, input)
    list.append(label)
    switches.set(id, input)
  }
  toggleAll.onclick = () => {
    const show = Array.from(switches.values()).some((input) => !input.checked)
    for (const input of switches.values()) input.checked = show
    apply()
  }
  apply(false)

  // Keep the pause menu reachable without a keyboard or a visible pause button.
  const canvas = document.getElementById('world')!
  let timer: number | undefined
  let x = 0,
    y = 0
  const cancel = () => window.clearTimeout(timer)
  canvas.addEventListener('pointerdown', (e) => {
    cancel()
    if (!buttons.hidden && !document.getElementById('hud')!.hidden) return
    x = e.clientX
    y = e.clientY
    timer = window.setTimeout(openPause, 650)
  })
  canvas.addEventListener('pointermove', (e) => {
    if (Math.hypot(e.clientX - x, e.clientY - y) > 9) cancel()
  })
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(event, cancel)
  window.addEventListener('blur', cancel)
}
