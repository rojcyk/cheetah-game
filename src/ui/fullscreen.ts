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
  if (!(doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled)) {
    document.getElementById('display-settings')!.hidden = true
    return
  }
  const toggle = document.querySelector<HTMLInputElement>('#fullscreen')!
  const active = () => Boolean(doc.fullscreenElement || doc.webkitFullscreenElement)
  function sync() {
    toggle.checked = active()
    toggle.title = toggle.checked ? 'Exit fullscreen' : 'Enter fullscreen'
  }
  toggle.onchange = async () => {
    try {
      if (active()) {
        if (doc.exitFullscreen) await doc.exitFullscreen()
        else await doc.webkitExitFullscreen?.()
      } else if (root.requestFullscreen) await root.requestFullscreen()
      else await root.webkitRequestFullscreen?.()
      sync()
    } catch {
      sync()
      toggle.title = 'Fullscreen is unavailable in this window'
    }
  }
  doc.addEventListener('fullscreenchange', sync)
  doc.addEventListener('webkitfullscreenchange', sync)
  sync()
}
