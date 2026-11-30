<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { docGetVisibleEntities } from '@snapblock/core'
import { getPlatform } from '@snapblock/platform'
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
import ConstructionPanel from '@/components/ConstructionPanel.vue'
import { usePatternStore } from '@/stores/pattern'
import { useProjectStore } from '@/stores/project'
import { exportProjectViaPlatform } from '@/services/projectFiles'

const props = defineProps<{ id: string }>()

const route = useRoute()
const router = useRouter()
const projectStore = useProjectStore()
const patternStore = usePatternStore()
const { currentProject } = storeToRefs(projectStore)
const exportingDxf = ref(false)
const exportError = ref('')
const patternCanvas = ref<InstanceType<typeof PatternCanvas> | null>(null)
const dxfExportDialog = ref<HTMLDialogElement | null>(null)
const dxfOptions = ref({ showGrain: false, showLabels: true })

function syncProject() {
  exportError.value = ''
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
  patternStore.saveToActiveGarment()
  const json = projectStore.exportCurrentProject()
  if (!json) return
  await exportProjectViaPlatform(currentProject.value?.name ?? 'project', json)
}

function openDxfExport() {
  dxfOptions.value = { showGrain: false, showLabels: true }
  exportError.value = ''
  dxfExportDialog.value?.showModal()
}

async function exportDxf() {
  if (exportingDxf.value || !patternCanvas.value) return
  exportingDxf.value = true
  exportError.value = ''
  try {
    patternStore.commitDragSession()
    const visibleEntities = docGetVisibleEntities(patternStore.cadEngine.document)
    const visibleIds = new Set(visibleEntities.map((entity) => entity.id))
    const pieceIds = new Set(visibleEntities.flatMap((entity) => entity.type === 'patternPiece' ? [entity.pieceId] : []))
    const pieces = patternStore.editablePieces.filter((piece) => pieceIds.has(piece.id))
    const drafts = patternStore.draftEntities.filter((entity) => visibleIds.has(entity.id))
    const options = {
      seamAllowance: patternStore.seamAllowance,
      showSeamAllowance: patternStore.showSeamAllowance,
      showGrain: dxfOptions.value.showGrain,
      showLabels: dxfOptions.value.showLabels,
      labelHeightCm: patternCanvas.value.labelHeightCm,
    }
    const filename = `${currentProject.value?.name ?? 'project'}-${patternStore.activeGarmentLabel || 'pattern'}`
    const { exportPatternDxf } = await import('@/lib/dxf')
    await getPlatform().exportDxfFile(filename, exportPatternDxf(pieces, drafts, options))
    dxfExportDialog.value?.close()
  } catch (error) {
    exportError.value = error instanceof Error ? error.message : 'DXF 导出失败，请重试。'
  } finally {
    exportingDxf.value = false
  }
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
        <button class="bar-btn" @click="exportProject">导出项目</button>
        <button
          class="bar-btn"
          :disabled="exportingDxf"
          title="设置并导出当前服装的 DXF（毫米 1:1）"
          @click="openDxfExport"
        >{{ exportingDxf ? '正在导出…' : '导出 DXF' }}</button>
      </div>
    </div>

    <dialog
      ref="dxfExportDialog"
      class="dxf-dialog"
      aria-labelledby="dxf-export-title"
      aria-describedby="dxf-export-description"
      @keydown.stop
      @cancel="exportingDxf && $event.preventDefault()"
    >
      <form class="dxf-export-form" @submit.prevent="exportDxf">
        <h2 id="dxf-export-title">DXF 导出设置</h2>
        <p id="dxf-export-description" class="dxf-hint">
          当前服装 · 毫米 1:1。包含净样、可见草稿及当前启用的缝份。
        </p>
        <label class="dxf-option">
          <input v-model="dxfOptions.showGrain" type="checkbox" :disabled="exportingDxf" />
          <span>导出布纹</span>
        </label>
        <label class="dxf-option">
          <input v-model="dxfOptions.showLabels" type="checkbox" :disabled="exportingDxf" />
          <span>导出裁片名称（文字）</span>
        </label>
        <p class="dxf-hint">文字大小按当前画布比例导出；以上选项不改变画布显示。</p>
        <div v-if="exportError" class="export-error" role="alert">{{ exportError }}</div>
        <div class="dxf-actions">
          <button type="button" class="bar-btn" :disabled="exportingDxf" @click="dxfExportDialog?.close()">取消</button>
          <button type="submit" class="bar-btn dxf-confirm" :disabled="exportingDxf">
            {{ exportingDxf ? '正在导出…' : '导出' }}
          </button>
        </div>
      </form>
    </dialog>

    <main class="editor-main">
      <aside class="sidebar">
        <CollapsiblePanel title="服装清单">
          <GarmentPanel />
        </CollapsiblePanel>
        <CollapsiblePanel v-if="projectStore.activeGarment?.construction" title="工艺说明">
          <ConstructionPanel />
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
      <PatternCanvas ref="patternCanvas" />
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

.bar-btn:disabled {
  cursor: wait;
  opacity: 0.6;
}

.export-error {
  padding: 8px 16px;
  color: #b42318;
  background: #fff1f0;
  font-size: 13px;
}

.dxf-dialog {
  width: min(420px, calc(100vw - 32px));
  max-height: calc(100vh - 32px);
  margin: auto;
  padding: 24px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 12px 40px rgb(0 0 0 / 16%);
}

.dxf-dialog::backdrop {
  background: rgb(0 0 0 / 35%);
}

.dxf-export-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.dxf-export-form h2 {
  font-size: 18px;
  font-weight: 600;
}

.dxf-hint {
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-muted);
}

.dxf-option {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
}

.dxf-option input {
  accent-color: var(--accent);
}

.dxf-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.dxf-confirm {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}

.dxf-confirm:hover {
  color: #fff;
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
