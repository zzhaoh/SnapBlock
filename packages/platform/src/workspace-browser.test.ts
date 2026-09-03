import { describe, expect, it } from 'vitest'
import {
  createLocalStorageWorkspace,
  LEGACY_STORAGE_KEYS,
  WORKSPACE_STORAGE_KEY,
} from './workspace-browser.js'

function createMemoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    clear() {
      map.clear()
    },
    getItem(key) {
      return map.get(key) ?? null
    },
    key(index) {
      return [...map.keys()][index] ?? null
    },
    removeItem(key) {
      map.delete(key)
    },
    setItem(key, value) {
      map.set(key, value)
    },
  }
}

describe('localStorage workspace', () => {
  it('saves and loads unified workspace', async () => {
    const storage = createMemoryStorage()
    const ws = createLocalStorageWorkspace(storage)

    await ws.save({
      version: 1,
      projects: [{ id: 'p1', name: 'test' }],
      currentProjectId: 'p1',
      activeGarmentId: 'g1',
    })

    const loaded = await ws.load()
    expect(loaded?.projects).toHaveLength(1)
    expect(loaded?.currentProjectId).toBe('p1')
    expect(loaded?.activeGarmentId).toBe('g1')
    expect(storage.getItem(WORKSPACE_STORAGE_KEY)).toContain('"version":1')
  })

  it('migrates legacy workspace keys', async () => {
    const storage = createMemoryStorage()
    storage.setItem(
      LEGACY_STORAGE_KEYS.projects,
      JSON.stringify([{ id: 'legacy', name: '旧项目' }]),
    )
    storage.setItem(LEGACY_STORAGE_KEYS.currentProjectId, 'legacy')
    storage.setItem(LEGACY_STORAGE_KEYS.activeGarmentId, 'garment-1')

    const ws = createLocalStorageWorkspace(storage)
    const loaded = await ws.load()

    expect(loaded?.projects).toHaveLength(1)
    expect(loaded?.currentProjectId).toBe('legacy')
    expect(storage.getItem(WORKSPACE_STORAGE_KEY)).not.toBeNull()
  })
})
