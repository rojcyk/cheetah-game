interface Mixer {
  unlock(): void
  setLevels(music: number, effects: number): void
  setPaused(paused: boolean): void
}

const storageKey = 'acacia.audio'

export function audioControls(mixer: Mixer) {
  const music = document.querySelector<HTMLInputElement>('#music')!
  const effects = document.querySelector<HTMLInputElement>('#effects')!
  const toggle = document.querySelector<HTMLButtonElement>('#mute')!
  let muted = false
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (Array.isArray(saved) && typeof saved[0] === 'number' && typeof saved[1] === 'number') {
      music.valueAsNumber = saved[0]
      effects.valueAsNumber = saved[1]
      muted = saved[2] === true
    }
  } catch {
    // Local storage may be disabled in an embedded game.
  }
  function apply(save = true) {
    const m = music.valueAsNumber,
      fx = effects.valueAsNumber
    if (!m && !fx) muted = true
    mixer.setLevels(muted ? 0 : m / 100, muted ? 0 : fx / 100)
    for (const input of [music, effects]) {
      document.querySelector<HTMLOutputElement>('#' + input.id + '-value')!.value = input.value + '%'
    }
    toggle.setAttribute('aria-pressed', String(muted))
    toggle.title = muted ? 'Unmute (V)' : 'Mute (V)'
    if (save) {
      try {
        localStorage.setItem(storageKey, JSON.stringify([m, fx, muted]))
      } catch {
        // The current mix still works for the rest of the session.
      }
    }
  }
  const flip = () => {
    if (muted && !music.valueAsNumber && !effects.valueAsNumber) {
      music.value = music.defaultValue
      effects.value = effects.defaultValue
    }
    muted = !muted
    apply()
  }
  toggle.onclick = flip
  music.oninput = effects.oninput = () => {
    muted = false
    apply()
  }
  apply(false)
  const unlock = () => mixer.unlock()
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.altKey || e.ctrlKey) return
    if (e.code === 'KeyV') flip()
    unlock()
  })
  window.addEventListener('pointerdown', unlock)
  window.addEventListener('pointerup', unlock)
  return (paused: boolean) => mixer.setPaused(paused || document.hidden)
}
