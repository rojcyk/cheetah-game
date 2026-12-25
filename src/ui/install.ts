interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function installControls() {
  const installed =
    matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone
  if (installed) return

  const panel = document.getElementById('installation')!
  const button = document.getElementById('install')!
  const instructions = document.getElementById('install-ios')!
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  if (ios) panel.hidden = instructions.hidden = false

  // Chrome's install prompt is single-use and must be opened from a user gesture.
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    instructions.hidden = true
    panel.hidden = button.hidden = false
    button.onclick = () => {
      button.onclick = null
      panel.hidden = true
      void (event as InstallPrompt).prompt().catch(() => {
        // The browser's own install menu remains available.
      })
    }
  })
  window.addEventListener('appinstalled', () => {
    panel.hidden = true
    button.onclick = null
  })
}

export function enableInstallation() {
  if (!import.meta.env.PROD || !window.isSecureContext || !('serviceWorker' in navigator)) return
  installControls()
  // Keep the worker off the development server and out of the render loop.
  void navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch((error: unknown) => {
    console.warn('Acacia could not enable offline play.', error)
  })
}
