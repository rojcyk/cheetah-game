// The production build supplies one immutable list per release.
declare const files: string[]
declare const version: string
const worker = self as unknown as ServiceWorkerGlobalScope
const base = worker.registration.scope
const prefix = 'acacia:' + base + ':'
const cacheName = prefix + version
const assets = new Set(files.map((file) => new URL(file, base).href))
const entry = new URL('index.html', base).href

// A suspended Home Screen window can keep the old worker alive indefinitely.
// Activate only after every asset is cached. Existing games keep running,
// while the next navigation can use the new HUD even with other tabs open.
worker.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.addAll(Array.from(assets, (url) => new Request(url, { cache: 'reload' }))))
      .then(() => worker.skipWaiting()),
  )
})

worker.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name)
      }
      await worker.clients.claim()
    })(),
  )
})

worker.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || request.headers.has('range')) return
  const url = new URL(request.url)
  if (request.mode === 'navigate') url.search = ''
  const key = url.href === base ? entry : url.href
  if (!assets.has(key)) return
  event.respondWith(caches.match(key, { cacheName }).then((cached) => cached ?? fetch(request)))
})
