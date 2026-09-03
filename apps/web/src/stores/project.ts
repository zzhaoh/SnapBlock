import { defineStore } from 'pinia'
import type { Pinia } from 'pinia'
import { computed, ref, watch } from 'vue'
import { getBlockById } from '@snapblock/blocks'
import {
  createEmptyProject,
  createGarment,
  createSwimCollectionProject,
  normalizeProject,
  normalizeMeasurements,
  parseProject,
  serializeProject,
  touchProject,
  type GarmentItem,
  type Project,
} from '@snapblock/core'
import { getPlatform, WORKSPACE_VERSION, type WorkspaceState } from '@snapblock/platform'

export const useProjectStore = defineStore('project', () => {
  const projects = ref<Project[]>([])
  const currentProjectId = ref<string | null>(null)
  const activeGarmentId = ref<string | null>(null)
  const ready = ref(false)

  const currentProject = computed(() =>
    projects.value.find((p) => p.id === currentProjectId.value) ?? projects.value[0] ?? null,
  )

  const activeGarment = computed(() =>
    currentProject.value?.garments.find((g) => g.id === activeGarmentId.value) ??
    currentProject.value?.garments[0] ??
    null,
  )

  function applyWorkspaceState(state: WorkspaceState) {
    projects.value = state.projects.map((item) => normalizeProject(item as Project))
    currentProjectId.value = state.currentProjectId
    activeGarmentId.value = state.activeGarmentId
  }

  function snapshotWorkspaceState(): WorkspaceState {
    return {
      version: WORKSPACE_VERSION,
      projects: projects.value,
      currentProjectId: currentProjectId.value,
      activeGarmentId: activeGarmentId.value,
    }
  }

  async function hydrateFromPlatform() {
    const platform = getPlatform()
    const stored = await platform.loadWorkspace()

    if (stored && stored.projects.length > 0) {
      applyWorkspaceState(stored)
    } else {
      const initial = createSwimCollectionProject('新款泳装系列')
      projects.value = [initial]
      currentProjectId.value = initial.id
      activeGarmentId.value = initial.garments[0]?.id ?? null
      await persistWorkspace()
    }

    ready.value = true
  }

  async function persistWorkspace() {
    const platform = getPlatform()
    await platform.saveWorkspace(snapshotWorkspaceState())
  }

  function updateCurrentProject(updater: (project: Project) => Project) {
    const id = currentProjectId.value
    if (!id) return
    projects.value = projects.value.map((p) =>
      p.id === id ? touchProject(updater(p)) : p,
    )
    void persistWorkspace()
  }

  function updateActiveGarment(updater: (garment: GarmentItem) => GarmentItem) {
    const garmentId = activeGarmentId.value
    if (!garmentId) return
    updateCurrentProject((project) => ({
      ...project,
      garments: project.garments.map((g) =>
        g.id === garmentId ? updater(g) : g,
      ),
    }))
  }

  function createProject(name: string, template: 'swim' | 'empty' = 'empty') {
    const project =
      template === 'swim'
        ? createSwimCollectionProject(name)
        : createEmptyProject(name)
    projects.value = [...projects.value, project]
    currentProjectId.value = project.id
    activeGarmentId.value = project.garments[0]?.id ?? null
    void persistWorkspace()
    return project
  }

  function switchProject(projectId: string) {
    if (!projects.value.some((p) => p.id === projectId)) return
    currentProjectId.value = projectId
    const project = projects.value.find((p) => p.id === projectId)!
    activeGarmentId.value = project.garments[0]?.id ?? null
    void persistWorkspace()
  }

  function renameProject(name: string) {
    updateCurrentProject((p) => ({ ...p, name }))
  }

  function deleteProject(projectId: string) {
    projects.value = projects.value.filter((p) => p.id !== projectId)
    if (currentProjectId.value === projectId) {
      currentProjectId.value = projects.value[0]?.id ?? null
      activeGarmentId.value = projects.value[0]?.garments[0]?.id ?? null
    }
    void persistWorkspace()
  }

  function renameProjectById(projectId: string, name: string) {
    projects.value = projects.value.map((p) =>
      p.id === projectId ? touchProject({ ...p, name }) : p,
    )
    void persistWorkspace()
  }

  function setActiveGarment(garmentId: string) {
    if (!currentProject.value?.garments.some((g) => g.id === garmentId)) return
    activeGarmentId.value = garmentId
    void persistWorkspace()
  }

  function addGarment(label: string, blockId?: string) {
    const block = getBlockById(blockId ?? 'swim-bikini-bottom')
    const garment = createGarment(
      label,
      block?.id ?? 'swim-bikini-bottom',
      block ? { ...block.defaultParams } : {},
    )
    updateCurrentProject((p) => ({
      ...p,
      garments: [...p.garments, garment],
    }))
    activeGarmentId.value = garment.id
    void persistWorkspace()
    return garment
  }

  function removeGarment(garmentId: string) {
    const project = currentProject.value
    if (!project || project.garments.length <= 1) return
    updateCurrentProject((p) => ({
      ...p,
      garments: p.garments.filter((g) => g.id !== garmentId),
    }))
    if (activeGarmentId.value === garmentId) {
      activeGarmentId.value = currentProject.value?.garments[0]?.id ?? null
    }
    void persistWorkspace()
  }

  function renameGarment(garmentId: string, label: string) {
    updateCurrentProject((p) => ({
      ...p,
      garments: p.garments.map((g) =>
        g.id === garmentId ? { ...g, label } : g,
      ),
    }))
  }

  function setProjectMeasurements(measurements: Project['measurements']) {
    updateCurrentProject((p) => ({
      ...p,
      measurements: normalizeMeasurements(measurements),
      garments: p.garments.map((g) =>
        g.isUserEdited ? g : { ...g, editablePieces: null },
      ),
    }))
  }

  function exportCurrentProject(): string {
    const project = currentProject.value
    if (!project) return ''
    return serializeProject(project)
  }

  function importProject(json: string) {
    const project = parseProject(json)
    const existing = projects.value.findIndex((p) => p.id === project.id)
    if (existing >= 0) {
      projects.value[existing] = project
    } else {
      projects.value = [...projects.value, project]
    }
    currentProjectId.value = project.id
    activeGarmentId.value = project.garments[0]?.id ?? null
    void persistWorkspace()
  }

  watch(projects, () => void persistWorkspace(), { deep: true })

  return {
    projects,
    currentProjectId,
    activeGarmentId,
    ready,
    currentProject,
    activeGarment,
    hydrateFromPlatform,
    createProject,
    switchProject,
    renameProject,
    renameProjectById,
    deleteProject,
    setActiveGarment,
    addGarment,
    removeGarment,
    renameGarment,
    setProjectMeasurements,
    updateActiveGarment,
    updateCurrentProject,
    exportCurrentProject,
    importProject,
    persistWorkspace,
  }
})

export async function hydrateProjectStore(pinia: Pinia) {
  const store = useProjectStore(pinia)
  await store.hydrateFromPlatform()
}
