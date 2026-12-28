interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>
}

// The browser can offer installation before the game controls have been mounted.
export function prepareInstallation() {
  let offer: InstallPrompt | undefined
  let installed = false
  let refresh: (() => void) | undefined
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    offer = event as InstallPrompt
    refresh?.()
  })
  window.addEventListener('appinstalled', () => {
    installed = true
    offer = undefined
    refresh?.()
  })
  return () => {
    if (
      installed ||
      matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone
    )
      return

    const button = document.querySelector<HTMLButtonElement>('#install')!
    const instructions = document.getElementById('install-help')!
    const ios =
      /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    if (ios)
      instructions.textContent = 'In Safari, tap Share → Add to Home Screen, then choose Open as Web App.'
    else if (!window.isSecureContext) instructions.textContent = 'Open the game over HTTPS to install it.'

    function showHelp(show: boolean) {
      instructions.hidden = !show
      button.setAttribute('aria-expanded', String(show))
    }
    refresh = () => {
      button.hidden = installed
      showHelp(false)
    }
    refresh()

    button.onclick = async () => {
      if (!offer) return showHelp(instructions.hidden)
      const prompt = offer
      offer = undefined
      try {
        await prompt.prompt()
      } catch {
        showHelp(true)
      }
    }
  }
}
