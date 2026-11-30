<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { getBlockById } from '@snapblock/blocks'
import { CUSTOM_PATTERN_BLOCK_ID } from '@snapblock/core'
import { useProjectStore } from '@/stores/project'
import { usePatternStore } from '@/stores/pattern'

const projectStore = useProjectStore()
const patternStore = usePatternStore()
const { currentProject, activeGarmentId } = storeToRefs(projectStore)

function blockName(blockId: string) {
  if (blockId === CUSTOM_PATTERN_BLOCK_ID) return '自由裁片'
  return getBlockById(blockId)?.name ?? blockId
}

function selectGarment(garmentId: string) {
  patternStore.switchGarment(garmentId)
}

function addGarment() {
  const label = `服装 ${(currentProject.value?.garments.length ?? 0) + 1}`
  projectStore.addGarment(label)
  patternStore.loadFromActiveGarment()
}

function removeGarment(garmentId: string) {
  patternStore.saveToActiveGarment()
  projectStore.removeGarment(garmentId)
  patternStore.loadFromActiveGarment()
}
</script>

<template>
  <div v-if="currentProject" class="garment-panel">
    <div class="garment-list">
      <button
        v-for="garment in currentProject.garments"
        :key="garment.id"
        class="garment-btn"
        :class="{ active: activeGarmentId === garment.id }"
        @click="selectGarment(garment.id)"
      >
        <span class="garment-label">{{ garment.label }}</span>
        <span class="garment-block">{{ blockName(garment.blockId) }}</span>
        <button
          v-if="currentProject.garments.length > 1"
          class="remove-btn"
          title="移除"
          @click.stop="removeGarment(garment.id)"
        >
          ×
        </button>
      </button>
    </div>

    <button class="add-btn" @click="addGarment">+ 添加服装</button>
  </div>
</template>

<style scoped>
.garment-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
}

.garment-btn {
  display: grid;
  grid-template-columns: 1fr auto;
  grid-template-rows: auto auto;
  gap: 2px 8px;
  align-items: center;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  text-align: left;
  cursor: pointer;
}

.garment-btn.active {
  border-color: var(--accent);
  background: var(--accent-light);
}

.garment-label {
  font-weight: 600;
  font-size: 13px;
}

.garment-block {
  grid-column: 1;
  font-size: 10px;
  color: var(--text-muted);
}

.remove-btn {
  grid-row: 1 / span 2;
  grid-column: 2;
  width: 22px;
  height: 22px;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  font-size: 16px;
  line-height: 1;
}

.remove-btn:hover {
  background: rgba(230, 57, 70, 0.12);
  color: #e63946;
}

.add-btn {
  width: 100%;
  padding: 8px;
  font-size: 12px;
  border: 1px dashed var(--border);
  border-radius: var(--radius);
  background: transparent;
  color: var(--accent);
  cursor: pointer;
}

.add-btn:hover {
  border-color: var(--accent);
  background: var(--accent-light);
}
</style>
