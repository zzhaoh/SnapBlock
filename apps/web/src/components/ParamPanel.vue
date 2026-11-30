<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import {
  DEFAULT_FABRICS,
  MEASUREMENT_FIELDS,
  resolveEasePolicy,
  type BodyMeasurements,
} from '@snapblock/core'
import { usePatternStore } from '@/stores/pattern'

const store = usePatternStore()
const {
  block,
  fabricId,
  fabric,
  measurements,
  params,
  showGrainLine,
} = storeToRefs(store)

const measurementGroups = computed(() => {
  const groups = [
    { key: 'body' as const, label: '全身' },
    { key: 'torso' as const, label: '躯干' },
    { key: 'limb' as const, label: '四肢' },
  ]
  return groups.map((g) => ({
    ...g,
    fields: MEASUREMENT_FIELDS.filter((f) => f.group === g.key),
  }))
})

const easeHint = computed(() => {
  const f = fabric.value
  if (!f) return ''
  const ease = resolveEasePolicy(f)
  if (ease.mode === 'negative') return `负松量 ${(ease.ratio * 100).toFixed(0)}%`
  if (ease.mode === 'positive') {
    const add = ease.absoluteCm ?? 0
    return add > 0 ? `正松量 +${add} cm` : `正松量比例 ${(ease.ratio * 100).toFixed(0)}%`
  }
  return '无松量'
})

function onMeasurementInput(key: keyof BodyMeasurements, raw: string) {
  const value = Number(raw)
  if (!Number.isFinite(value)) return
  store.setMeasurement(key, value)
}
</script>

<template>
  <div class="param-panel">
    <p v-if="!block" class="hint">当前为自由裁片。修改人体尺寸或面料只更新项目记录，不会自动重绘裁片；请在画布调整或重新提交生成。</p>
    <div class="field-group">
      <label class="field-label">面料</label>
      <select :value="fabricId" @change="store.setFabricId(($event.target as HTMLSelectElement).value)">
        <option v-for="f in DEFAULT_FABRICS" :key="f.id" :value="f.id">
          {{ f.name }}
        </option>
      </select>
      <p v-if="easeHint" class="hint">{{ easeHint }}</p>
    </div>

    <div v-for="group in measurementGroups" :key="group.key">
      <div class="section-label">{{ group.label }} (cm)</div>
      <div v-for="field in group.fields" :key="field.key" class="field-group">
        <label class="field-label">{{ field.label }}</label>
        <input
          type="number"
          :value="measurements[field.key]"
          :min="field.min"
          :max="field.max"
          :step="field.step"
          @input="onMeasurementInput(field.key, ($event.target as HTMLInputElement).value)"
        />
      </div>
    </div>

    <div v-if="block" class="section-label">款式参数</div>
    <div v-for="field in block?.paramSchema ?? []" :key="field.key" class="field-group">
      <label class="field-label">
        {{ field.label }}
        <span class="unit">{{ field.unit }}</span>
      </label>
      <input
        type="range"
        :min="field.min"
        :max="field.max"
        :step="field.step"
        :value="params[field.key]"
        @input="store.setParam(field.key, +($event.target as HTMLInputElement).value)"
      />
      <span class="range-value">{{ params[field.key] }}</span>
    </div>

    <div class="field-group toggle-row">
      <label class="field-label">布纹线</label>
      <input v-model="showGrainLine" type="checkbox" />
    </div>
  </div>
</template>

<style scoped>
.section-label {
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--text-muted);
  margin: 16px 0 8px;
}

.field-group {
  margin-bottom: 12px;
}

.field-label {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  font-weight: 500;
  margin-bottom: 4px;
}

.unit {
  color: var(--text-muted);
  font-weight: 400;
}

.hint {
  margin-top: 4px;
  font-size: 11px;
  color: var(--text-muted);
}

.range-value {
  display: block;
  text-align: right;
  font-size: 12px;
  color: var(--accent);
  font-weight: 600;
  margin-top: 2px;
}

.toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.toggle-row input[type='checkbox'] {
  width: auto;
  accent-color: var(--accent);
}
</style>
