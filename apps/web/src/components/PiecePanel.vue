<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { usePatternStore } from '@/stores/pattern'

const store = usePatternStore()
const { selectedPieceId, selectedPieceIds, piecesWithSeam } = storeToRefs(store)

const pieceName = ref('')
const rotateAngle = ref('90')
const scaleFactor = ref('1.1')

const selectedPiece = computed(() =>
  piecesWithSeam.value.find((piece) => piece.id === selectedPieceId.value) ?? null,
)

const showPanel = computed(
  () => selectedPieceIds.value.length === 1 && selectedPiece.value !== null,
)

watch(
  () => selectedPiece.value?.name,
  (name) => {
    pieceName.value = name ?? ''
  },
  { immediate: true },
)

function applyRename() {
  const pieceId = selectedPieceId.value
  if (!pieceId) return
  const trimmed = pieceName.value.trim()
  if (!trimmed) {
    pieceName.value = selectedPiece.value?.name ?? ''
    return
  }
  if (trimmed === selectedPiece.value?.name) return
  store.renamePiece(pieceId, trimmed)
}

function onEnter(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    e.preventDefault()
    applyRename()
  }
}

function applyRotate() {
  const angle = Number(rotateAngle.value)
  if (!Number.isFinite(angle) || angle === 0) return
  store.rotateSelectedPieces(angle)
}

function applyScale() {
  const factor = Number(scaleFactor.value)
  if (!Number.isFinite(factor) || factor <= 0) return
  store.scaleSelectedPieces(factor)
}

function quickRotate(delta: number) {
  store.rotateSelectedPieces(delta)
}
</script>

<template>
  <section v-if="showPanel" class="panel">
    <h2 class="panel-title">裁片</h2>
    <p class="panel-desc">修改画布上显示的裁片名称</p>

    <div class="field-group">
      <label class="field-label">名称</label>
      <input
        v-model="pieceName"
        type="text"
        maxlength="40"
        placeholder="输入裁片名称"
        @keydown="onEnter"
        @change="applyRename"
        @blur="applyRename"
      />
    </div>

    <div class="field-group">
      <label class="field-label">旋转 (°)</label>
      <div class="inline-row">
        <input v-model="rotateAngle" type="number" step="1" class="num-input" />
        <button type="button" class="action-btn" @click="applyRotate">旋转</button>
      </div>
      <div class="quick-row">
        <button type="button" class="mini-btn" @click="quickRotate(-90)">-90°</button>
        <button type="button" class="mini-btn" @click="quickRotate(90)">+90°</button>
      </div>
    </div>

    <div class="field-group">
      <label class="field-label">缩放 (倍率)</label>
      <div class="inline-row">
        <input v-model="scaleFactor" type="number" min="0.01" step="0.1" class="num-input" />
        <button type="button" class="action-btn" @click="applyScale">缩放</button>
      </div>
      <div class="quick-row">
        <button type="button" class="mini-btn" @click="store.scaleSelectedPieces(0.9)">90%</button>
        <button type="button" class="mini-btn" @click="store.scaleSelectedPieces(1.1)">110%</button>
      </div>
    </div>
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

.field-group {
  margin-bottom: 12px;
}

.field-group:last-child {
  margin-bottom: 0;
}

.field-label {
  display: block;
  font-size: 12px;
  font-weight: 500;
  margin-bottom: 4px;
}

.field-group input,
.num-input {
  width: 100%;
  padding: 6px 8px;
  font-size: 13px;
  border: 1px solid var(--border);
  border-radius: 6px;
  box-sizing: border-box;
}

.field-group input:focus {
  outline: none;
  border-color: var(--accent);
}

.inline-row {
  display: flex;
  gap: 6px;
}

.num-input {
  flex: 1;
  min-width: 0;
}

.action-btn,
.mini-btn {
  padding: 6px 10px;
  font-size: 12px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface);
  cursor: pointer;
}

.action-btn:hover,
.mini-btn:hover {
  border-color: var(--accent);
}

.quick-row {
  display: flex;
  gap: 6px;
  margin-top: 6px;
}

.mini-btn {
  flex: 1;
  padding: 4px 0;
}
</style>
