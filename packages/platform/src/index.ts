export * from './types.js'
export { createBrowserPlatform } from './browser.js'
export {
  createLocalStorageWorkspace,
  LEGACY_STORAGE_KEYS,
  WORKSPACE_STORAGE_KEY,
} from './workspace-browser.js'

import type { PlatformAPI } from './types.js'
import { createBrowserPlatform } from './browser.js'

let activePlatform: PlatformAPI = createBrowserPlatform()

export function getPlatform(): PlatformAPI {
  return activePlatform
}

export function setPlatform(platform: PlatformAPI): void {
  activePlatform = platform
}

/** 是否在 Tauri 桌面环境中运行 */
export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false
  return '__TAURI_INTERNALS__' in window || '__TAURI__' in window
}
