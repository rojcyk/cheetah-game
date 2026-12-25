// Some WebKit releases only expose the prefixed document API.
type ScreenDocument = Document & {
  webkitFullscreenElement?: Element
  webkitFullscreenEnabled?: boolean
  webkitExitFullscreen?: () => Promise<void> | void
}
type ScreenRoot = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void }

export function fullscreenControls() {
  const doc = document as ScreenDocument
  const root = doc.documentElement as ScreenRoot
  const button = document.querySelector<HTMLButtonElement>('#fullscreen')!
  const active = () => Boolean(doc.fullscreenElement || doc.webkitFullscreenElement)
  if (!(doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled)) {
    button.hidden = true
    return
  }
  function sync() {
    const label = active() ? 'Exit fullscreen' : 'Enter fullscreen'
    button.setAttribute('aria-label', label)
    button.title = label + ' (F)'
    button.setAttribute('aria-pressed', String(active()))
  }
  async function toggle() {
    try {
      if (active()) {
        if (doc.exitFullscreen) await doc.exitFullscreen()
        else await doc.webkitExitFullscreen?.()
      } else if (root.requestFullscreen) await root.requestFullscreen()
      else await root.webkitRequestFullscreen?.()
      sync()
    } catch {
      sync()
      button.title = 'Fullscreen is unavailable in this window'
    }
  }
  button.onclick = toggle
  doc.addEventListener('fullscreenchange', sync)
  doc.addEventListener('webkitfullscreenchange', sync)
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyF' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) void toggle()
  })
  sync()
}
