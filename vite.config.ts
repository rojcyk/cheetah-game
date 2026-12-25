import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { defineConfig, transformWithOxc } from 'vite'

export default defineConfig({
  base: './',
  // Keep the source audio private even on the development server.
  plugins: [
    {
      name: 'local-masters',
      configResolved(config) {
        config.server.fs.deny.push('**/.audio-masters/**')
      },
    },
    {
      name: 'acacia-offline',
      apply: 'build',
      async writeBundle({ dir }) {
        if (!dir) return
        // Include the emitted chunk names and public artwork and audio.
        // A change to an unversioned sound or icon also invalidates the cache.
        const files = (await readdir(dir, { recursive: true }))
          .map((file) => file.replaceAll('\\', '/'))
          .filter((file) =>
            /^(index\.html|manifest\.webmanifest|[^/]+\.svg|icons\/.+\.png|assets\/.+\.(js|css)|audio\/.+\.(mp3|wav))$/.test(
              file,
            ),
          )
          .sort()
        const worker = await transformWithOxc(await readFile('worker/sw.ts', 'utf8'), 'worker/sw.ts')
        const hash = createHash('sha256').update(worker.code)
        for (const file of files) hash.update(file).update(await readFile(join(dir, file)))
        const version = hash.digest('hex').slice(0, 16)
        const header = `const files = ${JSON.stringify(files)}, version = "${version}";\n`
        await writeFile(join(dir, 'sw.js'), header + worker.code)
      },
    },
  ],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]build[\\/]/ }],
        },
      },
    },
  },
})
