// The production build supplies one immutable list per release.
declare const files: string[]
declare const version: string
const worker = self as unknown as ServiceWorkerGlobalScope
const base = worker.registration.scope
const prefix = 'acacia:' + base + ':'
const cacheName = prefix + version
const assets = new Set(files.map((file) => new URL(file, base).href))
const entry = new URL('index.html', base).href

// Never switch a running game to a partial download or a stale deployment entry page.
async function install() {
  const cache = await caches.open(cacheName)
  try {
    await cache.addAll(Array.from(assets, (url) => new Request(url, { cache: 'reload' })))
    const page = await cache.match(entry)
    if (!page || !(await page.text()).includes(`name="acacia-version" content="${version}"`)) {
      throw new Error('Acacia release files do not match')
    }
  } catch (error) {
    await caches.delete(cacheName)
    throw error
  }
  await worker.skipWaiting()
}

worker.addEventListener('install', (event) => {
  event.waitUntil(install())
})

worker.addEventListener('message', (event) => {
  if (event.data === 'acacia:version') event.source?.postMessage({ type: 'acacia:version', version })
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

// Media elements request byte ranges, including on the very first play.
// The offline cache contains the complete recording.
async function audioRange(cached: Response, range: RegExpExecArray) {
  const clip = await cached.blob()
  const start = Number(range[1])
  const end = range[2] ? Math.min(Number(range[2]), clip.size - 1) : clip.size - 1
  if (start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${clip.size}` } })
  }
  const part = clip.slice(start, end + 1, clip.type)
  return new Response(part, {
    status: 206,
    headers: {
      'Accept-Ranges': 'bytes',
      'Content-Length': String(part.size),
      'Content-Range': `bytes ${start}-${end}/${clip.size}`,
    },
  })
}

worker.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  // Every icon in an SVG sprite shares the same cached file.
  url.hash = ''
  if (request.mode === 'navigate') url.search = ''
  const key = url.href === base ? entry : url.href
  if (!assets.has(key)) return
  const header = request.headers.get('range')
  const range = header && key.startsWith(base + 'audio/') ? /^bytes=(\d+)-(\d*)$/.exec(header) : null
  if (header && !range) return
  event.respondWith(
    caches.match(key, { cacheName }).then((cached) => {
      if (!cached) return fetch(request)
      return range ? audioRange(cached, range) : cached
    }),
  )
})
