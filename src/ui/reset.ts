import type { Photography } from './photography.ts'
import type { RescueCounter } from './rescues.ts'

const performanceKeys = {
  nia: 'acacia.disableNia',
  'ground-items': 'acacia.disableGroundItems',
}
const keys = [
  'acacia.rescues',
  'acacia.companion',
  'acacia.wardrobe',
  'acacia.graphics',
  'acacia.audio',
  'acacia.interface',
  ...Object.values(performanceKeys),
]

export function performanceToggle(
  feature: keyof typeof performanceKeys,
  setEnabled: (enabled: boolean) => void,
) {
  const key = performanceKeys[feature]
  const toggle = document.querySelector<HTMLInputElement>('#disable-' + feature)!
  try {
    toggle.checked = localStorage.getItem(key) === 'true'
  } catch {
    toggle.checked = false
  }
  setEnabled(!toggle.checked)
  toggle.onchange = () => {
    setEnabled(!toggle.checked)
    try {
      if (toggle.checked) localStorage.setItem(key, 'true')
      else localStorage.removeItem(key)
    } catch {
      // The switch still works for this session when storage is blocked.
    }
  }
}

// Only reset Acacia's own save and preferences. Other games on the same
// origin and the service worker's offline installation must stay intact.
export async function clearGame(
  storage: Pick<Storage, 'getItem' | 'removeItem'>,
  photos: Pick<Photography, 'clearJournal'>,
) {
  // Check access before deleting any photos.
  storage.getItem('acacia.rescues')
  await photos.clearJournal()
  for (const key of keys) storage.removeItem(key)
}

export function debugControls(rescues: RescueCounter, photos: Photography) {
  const dialog = document.querySelector<HTMLDialogElement>('#reset-confirm')!
  const hearts = document.querySelector<HTMLButtonElement>('#reset-hearts')!
  const cancel = document.querySelector<HTMLButtonElement>('#cancel-reset')!
  const confirm = document.querySelector<HTMLButtonElement>('#confirm-reset')!
  const error = document.getElementById('reset-error')!
  let complete = false

  function refresh() {
    document.getElementById('settings-hearts')!.textContent = String(rescues.hearts)
    hearts.disabled = !rescues.hearts
  }
  function ask(all: boolean) {
    complete = all
    error.hidden = true
    const amount = rescues.hearts === 1 ? '1 heart' : rescues.hearts + ' hearts'
    document.getElementById('reset-question')!.textContent = all
      ? 'Reset all of Acacia?'
      : 'Reset ' + amount + ' to zero?'
    document.getElementById('reset-detail')!.textContent = all
      ? 'This permanently deletes your journal photos, wardrobe, hearts, rescue history and companion, restores default settings and restarts the game.'
      : 'Your wardrobe, companion and rescue record will stay the same.'
    confirm.textContent = all ? 'Erase & restart' : 'Reset hearts'
    dialog.showModal()
  }
  document.getElementById('add-hearts')!.onclick = () => {
    rescues.addHearts()
    refresh()
  }
  hearts.onclick = () => ask(false)
  document.getElementById('reset-game')!.onclick = () => ask(true)
  dialog.onkeydown = (event) => event.stopPropagation()
  dialog.oncancel = (event) => {
    if (confirm.disabled) event.preventDefault()
  }
  cancel.onclick = () => dialog.close()
  confirm.onclick = async () => {
    if (!complete) {
      rescues.resetHearts()
      dialog.close()
      refresh()
      return
    }
    cancel.disabled = confirm.disabled = true
    try {
      await clearGame(localStorage, photos)
      location.reload()
    } catch {
      cancel.disabled = confirm.disabled = false
      error.textContent = 'Could not finish the reset. Check storage access and try again.'
      error.hidden = false
    }
  }
  return refresh
}
