<script setup lang="ts">
import { computed } from 'vue'
import { useProjectStore } from '@/stores/project'
const store = useProjectStore()
const garment = computed(() => store.activeGarment)
const construction = computed(() => garment.value?.construction)
function pieceName(id: string) {
  return garment.value?.editablePieces?.find(p => p.id === id)?.name ?? `${id}（已变更或删除）`
}
</script>

<template>
  <div v-if="construction" class="construction">
    <p>以下为生成时的工艺说明。修改轮廓、分片或面料后，请重新核对裁剪数量和配缝关系。</p>
    <ul><li v-for="note in construction.notes" :key="note">{{ note }}</li></ul>
    <div v-for="piece in construction.pieces" :key="piece.id">
      <strong>{{ pieceName(piece.id) }}</strong>
      <p>{{ piece.material }} · 裁 {{ piece.cutCount }} 片</p>
      <ul><li v-for="note in piece.notes" :key="note">{{ note }}</li></ul>
    </div>
    <p v-if="!construction.seams.length">尚未提供配缝关系，需要人工核对。</p>
    <div v-for="(seam, index) in construction.seams" :key="index">
      <p>{{ pieceName(seam.a.pieceId) }}（边 {{ seam.a.edges.map(i => i + 1).join('、') }}）
        ↔ {{ pieceName(seam.b.pieceId) }}（边 {{ seam.b.edges.map(i => i + 1).join('、') }}）</p>
      <p>长度比例 {{ seam.ratio }} · 容差 {{ seam.toleranceCm }} cm；{{ seam.note }}</p>
    </div>
  </div>
</template>

<style scoped>
.construction { font-size: 12px; line-height: 1.7; overflow-wrap: anywhere; }
p { margin: 6px 0; color: var(--text-muted); }
ul { padding-left: 18px; margin: 6px 0 12px; }
.construction > div { margin-top: 12px; }
</style>
