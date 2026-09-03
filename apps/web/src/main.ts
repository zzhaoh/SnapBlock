import { createApp } from 'vue'
import { createPinia } from 'pinia'
import VueKonva from 'vue-konva'
import {
  createBrowserPlatform,
  isTauriRuntime,
  setPlatform,
} from '@snapblock/platform'
import App from './App.vue'
import { router } from './router'
import { hydrateProjectStore } from '@/stores/project'
import './style.css'

export async function bootstrap() {
  if (isTauriRuntime()) {
    const { createDesktopPlatform } = await import('@snapblock/desktop-platform')
    setPlatform(createDesktopPlatform())
  } else {
    setPlatform(createBrowserPlatform())
  }

  const app = createApp(App)
  const pinia = createPinia()
  app.use(pinia)
  await hydrateProjectStore(pinia)
  app.use(router)
  app.use(VueKonva)
  app.mount('#app')
}

bootstrap().catch((error) => {
  console.error('SnapBlock 启动失败', error)
})
