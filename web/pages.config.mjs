import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// Somente o artefato do Pages troca o cliente HTTP pelo banco em memória.
export default defineConfig({
  base: '/LedgerX/',
  build: { outDir: 'dist-pages' },
  resolve: {
    alias: [
      { find: /^\.\/api$/, replacement: fileURLToPath(new URL('./pages/api.ts', import.meta.url)) },
    ],
  },
})
