<script setup lang="ts">
import { ref } from 'vue'

const props = withDefaults(
  defineProps<{
    title: string
    defaultExpanded?: boolean
  }>(),
  { defaultExpanded: false },
)

const expanded = ref(props.defaultExpanded)
</script>

<template>
  <section class="panel collapsible-panel" :class="{ expanded }">
    <button type="button" class="panel-toggle" @click="expanded = !expanded">
      <span class="panel-title">{{ title }}</span>
      <span class="chevron" aria-hidden="true" />
    </button>
    <div v-show="expanded" class="panel-body">
      <slot />
    </div>
  </section>
</template>

<style scoped>
.collapsible-panel {
  padding: 0;
}

.panel-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 12px 16px;
  border: none;
  background: none;
  cursor: pointer;
  text-align: left;
  color: var(--text);
}

.panel-toggle:hover .panel-title {
  color: var(--accent);
}

.panel-title {
  font-size: 15px;
  font-weight: 600;
  margin: 0;
  transition: color 0.15s;
}

.chevron {
  flex-shrink: 0;
  width: 7px;
  height: 7px;
  border-right: 2px solid var(--text-muted);
  border-bottom: 2px solid var(--text-muted);
  transform: rotate(-45deg);
  transition: transform 0.15s;
}

.expanded .chevron {
  transform: rotate(45deg);
}

.panel-body {
  padding: 0 16px 16px;
}
</style>
