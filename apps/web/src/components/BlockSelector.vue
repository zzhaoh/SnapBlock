<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { ALL_BLOCKS } from '@snapblock/blocks'
import { CUSTOM_PATTERN_BLOCK_ID } from '@snapblock/core'
import { usePatternStore } from '@/stores/pattern'

const store = usePatternStore()
const { blockId } = storeToRefs(store)

function selectBlock(id: string) {
  if (blockId.value === CUSTOM_PATTERN_BLOCK_ID && !window.confirm('使用此版型将替换当前自由裁片。请先导出项目保留副本。是否替换？')) return
  store.setBlockId(id)
}

const categories = [
  { key: 'yoga', label: '瑜伽服' },
  { key: 'swimwear', label: '泳装' },
] as const

const grouped = computed(() =>
  categories.map((cat) => ({
    ...cat,
    blocks: ALL_BLOCKS.filter((b) => b.category === cat.key),
  })),
)
</script>

<template>
  <div class="block-selector">
    <p v-if="blockId === CUSTOM_PATTERN_BLOCK_ID" class="block-desc">当前为自由裁片，可直接编辑轮廓，不绑定内置版型。</p>
    <div v-for="group in grouped" :key="group.key" class="group">
      <h3 class="group-label" :class="group.key">{{ group.label }}</h3>
      <button
        v-for="block in group.blocks"
        :key="block.id"
        class="block-btn"
        :class="{ active: blockId === block.id }"
        @click="selectBlock(block.id)"
      >
        <span class="block-name">{{ block.name }}</span>
        <span class="block-desc">{{ block.description }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.group + .group {
  margin-top: 16px;
}

.group-label {
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  margin-bottom: 8px;
}

.group-label.yoga {
  color: var(--yoga);
}

.group-label.swimwear {
  color: var(--swim);
}

.block-btn {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  text-align: left;
  transition: border-color 0.15s, box-shadow 0.15s;
}

.block-btn + .block-btn {
  margin-top: 8px;
}

.block-btn:hover {
  border-color: var(--accent);
}

.block-btn.active {
  border-color: var(--accent);
  background: var(--accent-light);
  box-shadow: var(--shadow);
}

.block-name {
  font-weight: 600;
  font-size: 13px;
}

.block-desc {
  font-size: 11px;
  color: var(--text-muted);
  margin-top: 2px;
  line-height: 1.4;
}
</style>
