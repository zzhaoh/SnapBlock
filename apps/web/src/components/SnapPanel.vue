<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { SNAP_MODE_LABELS, type SnapMode } from '@snapblock/core'
import { usePatternStore } from '@/stores/pattern'

const store = usePatternStore()
const { snapEnabled, snapModes, gridSize, showGrid } = storeToRefs(store)

const ALL_MODES: SnapMode[] = [
  'endpoint',
  'midpoint',
  'center',
  'nearest',
  'intersection',
  'orthogonal',
  'grid',
]

const modeOptions = computed(() =>
  ALL_MODES.map((mode) => ({
    mode,
    label: SNAP_MODE_LABELS[mode],
    active: snapModes.value.includes(mode),
  })),
)

function toggleMode(mode: SnapMode) {
  store.toggleSnapMode(mode)
}

function onGridSizeInput(e: Event) {
  const value = Number((e.target as HTMLInputElement).value)
  if (Number.isFinite(value)) store.setGridSize(value)
}
</script>

<template>
  <section class="panel">
    <h2 class="panel-title">捕捉</h2>
    <p class="panel-desc">选择启用的捕捉模式；绘制直线时正交模式沿起点约束水平/垂直</p>

    <div class="mode-grid">
      <button
        v-for="opt in modeOptions"
        :key="opt.mode"
        type="button"
        class="mode-btn"
        :class="{ active: opt.active, disabled: !snapEnabled }"
        :title="snapEnabled ? opt.label : '请先开启捕捉'"
        @click="toggleMode(opt.mode)"
      >
        {{ opt.label }}
      </button>
    </div>

    <div class="field-row">
      <label class="field-label">网格间距 (cm)</label>
      <input
        type="number"
        min="0.1"
        max="10"
        step="0.5"
        :value="gridSize"
        @change="onGridSizeInput"
      />
    </div>

    <label class="check-row">
      <input type="checkbox" :checked="showGrid" @click="store.toggleShowGrid()" />
      显示网格与标尺
    </label>
  </section>
</template>

<style scoped>
.panel-title {
  font-size: 15px;
  font-weight: 600;
  margin-bottom: 4px;
}

.panel-desc {
  font-size: 12px;
  color: var(--text-muted);
  margin-bottom: 12px;
}

.mode-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  margin-bottom: 12px;
}

.mode-btn {
  padding: 5px 8px;
  font-size: 12px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface);
  color: var(--text);
  cursor: pointer;
  text-align: center;
}

.mode-btn.active {
  border-color: var(--accent);
  background: var(--accent-light);
  color: var(--accent);
}

.mode-btn.disabled:not(.active) {
  opacity: 0.5;
}

.field-row {
  margin-bottom: 10px;
}

.field-label {
  display: block;
  font-size: 12px;
  font-weight: 500;
  margin-bottom: 4px;
}

.field-row input {
  width: 100%;
  padding: 6px 8px;
  font-size: 13px;
  border: 1px solid var(--border);
  border-radius: 6px;
  box-sizing: border-box;
}

.check-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--text);
  cursor: pointer;
}
</style>
