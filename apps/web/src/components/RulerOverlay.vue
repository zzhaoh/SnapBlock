<script setup lang="ts">
import { ref } from 'vue'
import {
  buildHorizontalRulerTicks,
  buildVerticalRulerTicks,
  type RulerTick,
} from '@/lib/grid-ruler'

const ticksH = ref<RulerTick[]>([])
const ticksV = ref<RulerTick[]>([])

function setView(view: {
  scale: number
  offsetX: number
  offsetY: number
  width: number
  height: number
  gridSize: number
}) {
  const scale = Math.max(view.scale, 1e-6)
  const minX = -view.offsetX / scale
  const maxX = (view.width - view.offsetX) / scale
  const minY = -view.offsetY / scale
  const maxY = (view.height - view.offsetY) / scale
  ticksH.value = buildHorizontalRulerTicks(minX, maxX, view.offsetX, scale, view.gridSize, view.width)
  ticksV.value = buildVerticalRulerTicks(minY, maxY, view.offsetY, scale, view.gridSize, view.height)
}

defineExpose({ setView })
</script>

<template>
  <div class="ruler-overlay" aria-hidden="true">
    <div class="ruler-corner" />
    <div class="ruler-h">
      <span
        v-for="(tick, i) in ticksH"
        :key="`rh-${i}`"
        class="ruler-tick-h"
        :style="{ left: `${tick.pos}px` }"
      >
        {{ tick.label }}
      </span>
    </div>
    <div class="ruler-v">
      <span
        v-for="(tick, i) in ticksV"
        :key="`rv-${i}`"
        class="ruler-tick-v"
        :style="{ top: `${tick.pos}px` }"
      >
        {{ tick.label }}
      </span>
    </div>
  </div>
</template>

<style scoped>
.ruler-overlay {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 2;
  --ruler-v-size: 36px;
  --ruler-h-size: 24px;
}

.ruler-corner {
  position: absolute;
  top: 0;
  left: 0;
  width: var(--ruler-v-size);
  height: var(--ruler-h-size);
  background: var(--surface);
  border-right: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
  z-index: 1;
}

.ruler-h {
  position: absolute;
  top: 0;
  left: var(--ruler-v-size);
  right: 0;
  height: var(--ruler-h-size);
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  overflow: hidden;
  z-index: 1;
}

.ruler-v {
  position: absolute;
  top: var(--ruler-h-size);
  left: 0;
  bottom: 0;
  width: var(--ruler-v-size);
  background: var(--surface);
  border-right: 1px solid var(--border);
  overflow: hidden;
  z-index: 1;
}

.ruler-tick-h {
  position: absolute;
  top: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  height: 100%;
  padding-bottom: 3px;
  transform: translateX(-50%);
  font-size: 10px;
  line-height: 1;
  color: var(--text-muted);
  white-space: nowrap;
  pointer-events: none;
}

.ruler-tick-v {
  position: absolute;
  left: 0;
  right: 0;
  transform: translateY(-50%);
  padding-right: 4px;
  font-size: 10px;
  line-height: 1;
  color: var(--text-muted);
  white-space: nowrap;
  text-align: right;
  pointer-events: none;
}
</style>
