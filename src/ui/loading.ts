const panel = document.getElementById('loading')!
let finished = false
function progress(value: number) {
  panel.style.setProperty('--ready', String(value))
}

export const loading = {
  // Yield between real startup milestones so the browser can paint the artwork.
  async stage(value: number) {
    progress(value)
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  },
  finish() {
    if (finished) return
    finished = true
    progress(1)
    panel.classList.add('ready')
    panel.setAttribute('aria-hidden', 'true')
    panel.addEventListener('transitionend', (e) => {
      if (e.target === panel) panel.hidden = true
    })
  },
  fail() {
    document.getElementById('load-text')!.textContent = 'Unable to start. Check that WebGL 2 is enabled.'
    panel.classList.add('failed')
  },
}
