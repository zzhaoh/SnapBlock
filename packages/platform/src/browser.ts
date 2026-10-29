import type { PlatformAPI } from './types.js'
import { DXF_MIME, normalizeDxfFilename, SNAPBLOCK_MIME } from './types.js'
import { createLocalStorageWorkspace } from './workspace-browser.js'

function downloadTextFile(filename: string, content: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  let anchor: HTMLAnchorElement | undefined
  try {
    anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    document.body.appendChild(anchor)
    anchor.click()
  } finally {
    // 给浏览器时间接管下载；即使创建元素或点击失败也回收 URL。
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    anchor?.remove()
  }
}

function pickFileViaInput(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.onchange = () => resolve(input.files?.[0] ?? null)
    input.oncancel = () => resolve(null)
    input.click()
  })
}

export function createBrowserPlatform(): PlatformAPI {
  const workspace = createLocalStorageWorkspace()

  return {
    env: 'browser',
    displayName: 'Browser',
    supportsNativeFiles: false,

    loadWorkspace: () => workspace.load(),
    saveWorkspace: (state) => workspace.save(state),

    async exportProjectFile(filename, content) {
      downloadTextFile(filename, content, SNAPBLOCK_MIME)
    },

    async exportDxfFile(filename, content) {
      downloadTextFile(normalizeDxfFilename(filename), content, DXF_MIME)
    },

    async importProjectFile() {
      const file = await pickFileViaInput('.snapblock.json,.json,application/json')
      if (!file) return null
      return file.text()
    },
  }
}
