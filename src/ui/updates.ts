const checkInterval = 10 * 60 * 1000

// Pick a release once, before mounting the game. Later checks only prepare the
// cache for the next launch, even if the player hasn't pressed a key yet.
export function enableUpdates(workers: ServiceWorkerContainer, setUpdating: (updating: boolean) => void) {
  let registration: ServiceWorkerRegistration | undefined
  let checking = false

  async function check() {
    if (checking || document.hidden || !navigator.onLine) return
    checking = true
    try {
      if (!registration?.active) {
        registration = await workers.register('./sw.js', { updateViaCache: 'none' })
      }
      if (registration.active && !registration.installing) await registration.update()
    } catch {
      // The cached game is still playable. Retry on the next automatic check.
    } finally {
      checking = false
    }
  }

  document.addEventListener('visibilitychange', check)
  window.addEventListener('online', check)
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) void check()
  })
  window.setInterval(check, checkInterval)

  const version = document.querySelector<HTMLMetaElement>('meta[name="acacia-version"]')?.content
  const initialCheck = check()
  // Initial offline installation does not replace the game that just loaded.
  if (!version || !workers.controller || !navigator.onLine) return Promise.resolve(undefined)

  return new Promise<string | undefined>((resolve) => {
    let settled = false
    let download: ServiceWorker | null = null
    // A slow connection must not block opening the cached world.
    let timer = window.setTimeout(() => finish(), 1000)

    function finish(next?: string) {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      download?.removeEventListener('statechange', onState)
      workers.removeEventListener('message', onVersion)
      if (download && !next) setUpdating(false)
      if (next && !download) setUpdating(true)
      resolve(next)
    }
    function onVersion(event: MessageEvent) {
      if (event.source !== workers.controller || event.data?.type !== 'acacia:version') return
      finish(event.data.version === version ? undefined : event.data.version)
    }
    function identify() {
      try {
        if (workers.controller) workers.controller.postMessage('acacia:version')
        else finish()
      } catch {
        // The controller can become redundant during a takeover.
        finish()
      }
    }
    function onState() {
      if (download?.state === 'redundant') finish()
      else if (download?.state === 'activated') identify()
    }
    workers.addEventListener('message', onVersion)
    void initialCheck.then(() => {
      if (settled) return
      download =
        registration?.installing ??
        registration?.waiting ??
        (registration?.active?.state === 'activating' ? registration.active : null)
      if (!download) return identify()
      window.clearTimeout(timer)
      timer = window.setTimeout(() => finish(), 5000)
      setUpdating(true)
      download.addEventListener('statechange', onState)
      onState()
    })
  })
}
