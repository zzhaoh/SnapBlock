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
import { hydrateProjectStore, useProjectStore } from '@/stores/project'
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

  const loadPath = new URLSearchParams(window.location.search).get('load')
  if (loadPath) {
    try {
      const res = await fetch(loadPath)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      useProjectStore(pinia).importProject(await res.text())
    } catch (error) {
      console.error('预览项目加载失败', error)
    }
  }

  app.use(router)
  app.use(VueKonva)
  app.mount('#app')

  if (loadPath) {
    const project = useProjectStore(pinia).currentProject
    if (project) {
      await router.isReady()
      await router.replace({ name: 'editor', params: { id: project.id } })
    }
  }
}

bootstrap().catch((error) => {
  console.error('SnapBlock 启动失败', error)
})
