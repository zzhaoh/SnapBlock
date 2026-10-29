import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

const root = fileURLToPath(new URL('../..', import.meta.url))

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@snapblock/core': `${root}/packages/core/src/index.ts`,
      '@snapblock/blocks': `${root}/packages/blocks/src/index.ts`,
      '@snapblock/platform': `${root}/packages/platform/src/index.ts`,
      '@snapblock/desktop-platform': `${root}/apps/desktop/src/platform.ts`,
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:8000',
      '/admin': 'http://127.0.0.1:8000',
      '/static': 'http://127.0.0.1:8000',
    },
  },
})
