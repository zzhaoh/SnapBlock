<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink, RouterView } from 'vue-router'
import { getPlatform } from '@snapblock/platform'

const runtimeLabel = ref('')

onMounted(() => {
  const platform = getPlatform()
  runtimeLabel.value = platform.env === 'desktop' ? '桌面版' : '浏览器'
})
</script>

<template>
  <div class="app">
    <header class="header">
      <RouterLink to="/" class="brand">
        <span class="logo">SnapBlock</span>
        <span class="tagline">选 block · 调参数 · 即改即看</span>
      </RouterLink>
      <nav class="header-links">
        <RouterLink v-if="runtimeLabel === '浏览器'" to="/cloud">AI 打版 · 云端账户</RouterLink>
        <span v-if="runtimeLabel" class="runtime-tag">{{ runtimeLabel }}</span>
      </nav>
    </header>
    <RouterView class="app-body" />
  </div>
</template>

<style scoped>
.app {
  display: flex;
  flex-direction: column;
  height: 100vh;
}

.header {
  padding: 12px 20px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.brand {
  display: flex;
  align-items: baseline;
  gap: 12px;
  text-decoration: none;
  color: inherit;
}

.logo {
  font-size: 18px;
  font-weight: 700;
  color: var(--accent);
  letter-spacing: -0.02em;
}

.tagline {
  font-size: 12px;
  color: var(--text-muted);
}

.header-links { display: flex; align-items: center; gap: 16px; font-size: 13px; }
.header-links a { color: var(--accent); text-decoration: none; }

.runtime-tag {
  font-size: 11px;
  font-weight: 600;
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--accent-light);
  color: var(--accent);
  flex-shrink: 0;
}

.app-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
</style>
