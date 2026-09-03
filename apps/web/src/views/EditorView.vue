<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import BlockSelector from '@/components/BlockSelector.vue'
import CollapsiblePanel from '@/components/CollapsiblePanel.vue'
import GarmentPanel from '@/components/GarmentPanel.vue'
import ParamPanel from '@/components/ParamPanel.vue'
import PrecisionPanel from '@/components/PrecisionPanel.vue'
import StructurePointsPanel from '@/components/StructurePointsPanel.vue'
import PiecePanel from '@/components/PiecePanel.vue'
import SnapPanel from '@/components/SnapPanel.vue'
import SeamPanel from '@/components/SeamPanel.vue'
import MeasurementReportPanel from '@/components/MeasurementReportPanel.vue'
import PatternCanvas from '@/components/PatternCanvas.vue'
import { usePatternStore } from '@/stores/pattern'
import { useProjectStore } from '@/stores/project'
import { exportProjectViaPlatform } from '@/services/projectFiles'

const props = defineProps<{ id: string }>()

const route = useRoute()
const router = useRouter()
const projectStore = useProjectStore()
const patternStore = usePatternStore()
const { currentProject } = storeToRefs(projectStore)

function syncProject() {
  const projectId = props.id || (route.params.id as string)
  const exists = projectStore.projects.some((p) => p.id === projectId)
  if (!exists) {
    router.replace({ name: 'projects' })
    return
  }
  patternStore.saveToActiveGarment()
  projectStore.switchProject(projectId)
  patternStore.loadFromActiveGarment()
}

watch(() => props.id, syncProject, { immediate: true })

onBeforeUnmount(() => {
  patternStore.saveToActiveGarment()
})

function goBack() {
  patternStore.saveToActiveGarment()
  router.push({ name: 'projects' })
}

async function exportProject() {
  const json = projectStore.exportCurrentProject()
  if (!json) return
  await exportProjectViaPlatform(currentProject.value?.name ?? 'project', json)
}

function renameProject() {
  const name = prompt('项目名称', currentProject.value?.name ?? '')
  if (name?.trim()) projectStore.renameProject(name.trim())
}
</script>

<template>
  <div class="editor">
    <div class="editor-bar">
      <button class="back-btn" @click="goBack">← 项目列表</button>
      <span class="project-name">{{ currentProject?.name ?? '…' }}</span>
      <div class="bar-actions">
        <button class="bar-btn" @click="renameProject">重命名</button>
        <button class="bar-btn" @click="exportProject">导出</button>
      </div>
    </div>

    <main class="editor-main">
      <aside class="sidebar">
        <CollapsiblePanel title="服装清单">
          <GarmentPanel />
        </CollapsiblePanel>
        <CollapsiblePanel title="版型块">
          <BlockSelector />
        </CollapsiblePanel>
        <CollapsiblePanel title="参数">
          <ParamPanel />
        </CollapsiblePanel>
        <PiecePanel />
        <SnapPanel />
        <CollapsiblePanel title="缝份">
          <SeamPanel />
        </CollapsiblePanel>
        <CollapsiblePanel title="尺寸 / 校验">
          <MeasurementReportPanel />
        </CollapsiblePanel>
        <StructurePointsPanel />
        <PrecisionPanel />
      </aside>
      <PatternCanvas />
    </main>
  </div>
</template>

<style scoped>
.editor {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.editor-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 16px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
}

.back-btn {
  font-size: 13px;
  color: var(--text-muted);
  background: none;
  border: none;
  cursor: pointer;
  padding: 4px 8px;
  border-radius: 6px;
}

.back-btn:hover {
  background: var(--accent-light);
  color: var(--accent);
}

.project-name {
  font-size: 14px;
  font-weight: 600;
  flex: 1;
}

.bar-actions {
  display: flex;
  gap: 6px;
}

.bar-btn {
  padding: 5px 10px;
  font-size: 12px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface);
  cursor: pointer;
  color: var(--text-muted);
}

.bar-btn:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.editor-main {
  flex: 1;
  display: flex;
  gap: 16px;
  padding: 16px;
  min-height: 0;
}

.sidebar {
  width: 280px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
  overflow-y: auto;
}

.sidebar :deep(.panel) {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  flex-shrink: 0;
}

.sidebar :deep(.collapsible-panel) {
  padding: 0;
}

.sidebar :deep(.panel:not(.collapsible-panel)) {
  padding: 16px;
}

.sidebar :deep(.panel-desc) {
  display: none;
}
</style>
