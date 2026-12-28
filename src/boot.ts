import { prepareInstallation } from './ui/install.ts'
import { loading } from './ui/loading.ts'
import { enableUpdates } from './ui/updates.ts'

type Game = typeof import('./main.ts')

// The new worker has already cached a complete release. Stage its matching
// code, styles and game UI together, keeping the live loading scene in place.
async function useRelease(version: string): Promise<Game> {
  const response = await fetch('./index.html')
  if (!response.ok) throw new Error('Missing game release')
  const page = new DOMParser().parseFromString(await response.text(), 'text/html')
  const entry = page.querySelector<HTMLMetaElement>('meta[name="acacia-game"]')?.content
  const styles = page.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')
  if (
    page.querySelector<HTMLMetaElement>('meta[name="acacia-version"]')?.content !== version ||
    !entry?.match(/^\.\/assets\/[\w.-]+\.js$/) ||
    !styles.length ||
    !page.getElementById('world')
  ) {
    throw new Error('Incomplete game release')
  }

  const game: Game = await import(/* @vite-ignore */ new URL(entry, document.baseURI).href)
  if (typeof game.start !== 'function') throw new Error('Incompatible game entry')
  const oldStyles = document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')
  function stage(link: HTMLLinkElement) {
    return new Promise<void>((resolve, reject) => {
      link.onload = () => resolve()
      link.onerror = reject
      link.media = 'not all'
      document.head.append(link)
    })
  }
  try {
    await Promise.all(Array.from(styles, stage))
  } catch (error) {
    for (const link of styles) link.remove()
    throw error
  }

  const layers = 'body > [id]:not(#loading)'
  for (const child of document.querySelectorAll(layers)) child.remove()
  document.getElementById('loading')!.before(...page.querySelectorAll(layers))
  for (const link of styles) link.media = 'all'
  for (const link of oldStyles) link.remove()
  document.querySelector<HTMLMetaElement>('meta[name="acacia-version"]')!.content = version
  document.querySelector<HTMLMetaElement>('meta[name="acacia-game"]')!.content = entry
  return game
}

async function launch() {
  const installControls = prepareInstallation()
  const release =
    import.meta.env.PROD && window.isSecureContext && 'serviceWorker' in navigator
      ? enableUpdates(navigator.serviceWorker, loading.setUpdating)
      : undefined
  // Load the current bundle in parallel so offline startup never depends on
  // the old cache surviving a worker takeover.
  const current = import('./main.ts').catch((error: unknown) => ({ error }))
  const next = await release
  let game: Game | undefined
  if (next) {
    try {
      game = await useRelease(next)
    } catch (error) {
      console.warn('Using the current game until next launch.', error)
    }
    loading.setUpdating(false)
  }
  const selected = game ?? (await current)
  if ('error' in selected) throw selected.error
  installControls()
  await selected.start(loading)
}

void launch().catch((error) => {
  loading.fail()
  console.error(error)
})
