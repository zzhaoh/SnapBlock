import type { PlatformAPI } from '@snapblock/platform'
import {
  createLocalStorageWorkspace,
  normalizeDxfFilename,
  normalizeProjectFilename,
} from '@snapblock/platform'

/**
 * 桌面平台：文件对话框已实现；workspace 暂复用 WebView localStorage。
 * TODO(desktop): 改为应用数据目录下的 workspace.json
 */
export function createDesktopPlatform(): PlatformAPI {
  const workspace = createLocalStorageWorkspace()

  return {
    env: 'desktop',
    displayName: 'Desktop',
    supportsNativeFiles: true,

    loadWorkspace: () => workspace.load(),
    saveWorkspace: (state) => workspace.save(state),

    async exportProjectFile(filename, content) {
      const { save } = await import('@tauri-apps/plugin-dialog')
      const { writeTextFile } = await import('@tauri-apps/plugin-fs')

      const path = await save({
        defaultPath: normalizeProjectFilename(filename),
        filters: [{ name: 'SnapBlock 项目', extensions: ['snapblock.json', 'json'] }],
      })
      if (!path) return
      await writeTextFile(path, content)
    },

    async exportDxfFile(filename, content) {
      const { save } = await import('@tauri-apps/plugin-dialog')
      const { writeTextFile } = await import('@tauri-apps/plugin-fs')

      const path = await save({
        defaultPath: normalizeDxfFilename(filename),
        filters: [{ name: 'DXF 文件', extensions: ['dxf'] }],
      })
      if (!path) return
      await writeTextFile(path, content)
    },

    async importProjectFile() {
      const { open } = await import('@tauri-apps/plugin-dialog')
      const { readTextFile } = await import('@tauri-apps/plugin-fs')

      const path = await open({
        multiple: false,
        filters: [{ name: 'SnapBlock 项目', extensions: ['snapblock.json', 'json'] }],
      })
      if (!path || Array.isArray(path)) return null
      return readTextFile(path)
    },
  }
}
