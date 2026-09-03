import type { PlatformAPI } from './types.js'
import { SNAPBLOCK_MIME } from './types.js'
import { createLocalStorageWorkspace } from './workspace-browser.js'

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
      const blob = new Blob([content], { type: SNAPBLOCK_MIME })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = filename
      anchor.click()
      URL.revokeObjectURL(url)
    },

    async importProjectFile() {
      const file = await pickFileViaInput('.snapblock.json,.json,application/json')
      if (!file) return null
      return file.text()
    },
  }
}
