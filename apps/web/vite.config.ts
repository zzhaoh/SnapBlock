import { fileURLToPath, URL } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

const root = fileURLToPath(new URL('../..', import.meta.url))

export default defineConfig(({ mode }) => {
 const env = loadEnv(mode, root, '')
 const backend = env.SNAPBLOCK_API_PROXY || 'http://127.0.0.1:8000'
 return {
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
      '/api': backend,
      '/admin': backend,
    },
  },
 }
})
