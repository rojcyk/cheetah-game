import { defineConfig } from 'vite'

export default defineConfig({
  // Keep the source audio private even on the development server.
  plugins: [
    {
      name: 'local-masters',
      configResolved(config) {
        config.server.fs.deny.push('**/.audio-masters/**')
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
