import {
  WORKSPACE_VERSION,
  type WorkspaceState,
} from './types.js'

export const WORKSPACE_STORAGE_KEY = 'snapblock:workspace'

/** 旧版分散 key（迁移后仍可读一次） */
export const LEGACY_STORAGE_KEYS = {
  projects: 'snapblock:projects',
  currentProjectId: 'snapblock:active-project-id',
  activeGarmentId: 'snapblock:active-garment-id',
} as const

export interface WorkspaceStorage {
  load(): Promise<WorkspaceState | null>
  save(state: WorkspaceState): Promise<void>
}

function readLegacyWorkspace(storage: Storage): WorkspaceState | null {
  try {
    const rawProjects = storage.getItem(LEGACY_STORAGE_KEYS.projects)
    if (!rawProjects) return null

    const projects = JSON.parse(rawProjects) as unknown[]
    if (!Array.isArray(projects)) return null

    return {
      version: WORKSPACE_VERSION,
      projects,
      currentProjectId: storage.getItem(LEGACY_STORAGE_KEYS.currentProjectId),
      activeGarmentId: storage.getItem(LEGACY_STORAGE_KEYS.activeGarmentId),
    }
  } catch {
    return null
  }
}

function readUnifiedWorkspace(storage: Storage): WorkspaceState | null {
  try {
    const raw = storage.getItem(WORKSPACE_STORAGE_KEY)
    if (!raw) return null

    const data = JSON.parse(raw) as WorkspaceState
    if (data.version !== WORKSPACE_VERSION || !Array.isArray(data.projects)) return null

    return {
      version: WORKSPACE_VERSION,
      projects: data.projects,
      currentProjectId: data.currentProjectId ?? null,
      activeGarmentId: data.activeGarmentId ?? null,
    }
  } catch {
    return null
  }
}

/** 浏览器 / Tauri WebView：localStorage workspace（桌面端后续可替换为文件存储） */
export function createLocalStorageWorkspace(storage: Storage = localStorage): WorkspaceStorage {
  return {
    async load() {
      const unified = readUnifiedWorkspace(storage)
      if (unified) return unified

      const legacy = readLegacyWorkspace(storage)
      if (!legacy) return null

      await createLocalStorageWorkspace(storage).save(legacy)
      return legacy
    },

    async save(state) {
      const payload: WorkspaceState = {
        version: WORKSPACE_VERSION,
        projects: state.projects,
        currentProjectId: state.currentProjectId,
        activeGarmentId: state.activeGarmentId,
      }
      storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(payload))
    },
  }
}

export function isWorkspaceEmpty(state: WorkspaceState | null): boolean {
  return !state || state.projects.length === 0
}
