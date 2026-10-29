<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { useProjectStore } from '@/stores/project'
import { importProjectViaPlatform } from '@/services/projectFiles'

const router = useRouter()
const projectStore = useProjectStore()
const { projects } = storeToRefs(projectStore)

const showCreate = ref(false)
const newName = ref('')
const createTemplate = ref<'swim' | 'empty'>('swim')

const sortedProjects = computed(() =>
  [...projects.value].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  ),
)

function formatDate(iso: string) {
  const d = new Date(iso)
  return d.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function openCreate() {
  newName.value = ''
  createTemplate.value = 'swim'
  showCreate.value = true
}

function cancelCreate() {
  showCreate.value = false
}

function submitCreate() {
  const name = newName.value.trim() || '未命名项目'
  const project = projectStore.createProject(name, createTemplate.value)
  showCreate.value = false
  router.push({ name: 'editor', params: { id: project.id } })
}

function enterProject(id: string) {
  router.push({ name: 'editor', params: { id } })
}

function deleteProject(id: string, name: string) {
  if (!confirm(`确定删除项目「${name}」？此操作不可恢复。`)) return
  projectStore.deleteProject(id)
}

async function importProject() {
  try {
    const json = await importProjectViaPlatform()
    if (!json) return
    projectStore.importProject(json)
    const project = projectStore.currentProject
    if (project) {
      router.push({ name: 'editor', params: { id: project.id } })
    }
  } catch {
    alert('项目文件无效')
  }
}
</script>

<template>
  <div class="project-page">
    <div class="page-head">
      <div>
        <h1 class="page-title">项目管理</h1>
        <p class="page-desc">创建和管理打版项目，每个项目可包含多件服装</p>
      </div>
      <div class="head-actions">
        <button class="btn ghost" @click="importProject">导入项目</button>
        <button class="btn primary" @click="openCreate">+ 新建项目</button>
      </div>
    </div>

    <div v-if="showCreate" class="create-card">
      <h2 class="create-title">新建项目</h2>
      <label class="field">
        <span>项目名称</span>
        <input v-model="newName" type="text" placeholder="如：2026 春夏泳装系列" @keydown.enter="submitCreate" />
      </label>
      <label class="field">
        <span>项目模板</span>
        <select v-model="createTemplate">
          <option value="swim">泳装系列（上衣 / 下衣 / 裙子 / 外套）</option>
          <option value="empty">空白项目（单件服装）</option>
        </select>
      </label>
      <div class="create-actions">
        <button class="btn ghost" @click="cancelCreate">取消</button>
        <button class="btn primary" @click="submitCreate">创建并进入</button>
      </div>
    </div>

    <div v-if="sortedProjects.length === 0" class="empty">
      <p>还没有项目</p>
      <button class="btn primary" @click="openCreate">创建第一个项目</button>
    </div>

    <div v-else class="project-grid">
      <article v-for="project in sortedProjects" :key="project.id" class="project-card">
        <div class="card-body">
          <h3 class="card-title">{{ project.name }}</h3>
          <p class="card-meta">{{ project.garments.length }} 件服装</p>
          <p class="card-date">更新于 {{ formatDate(project.updatedAt) }}</p>
          <ul class="garment-preview">
            <li v-for="g in project.garments.slice(0, 4)" :key="g.id">{{ g.label }}</li>
            <li v-if="project.garments.length > 4">…</li>
          </ul>
        </div>
        <div class="card-actions">
          <button class="btn primary" @click="enterProject(project.id)">进入编辑</button>
          <button class="btn danger" @click="deleteProject(project.id, project.name)">删除</button>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
.project-page {
  flex: 1;
  padding: 24px 32px;
  overflow-y: auto;
  min-height: 0;
}

.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 24px;
}

.page-title {
  font-size: 22px;
  font-weight: 700;
  margin-bottom: 4px;
}

.page-desc {
  font-size: 13px;
  color: var(--text-muted);
}

.head-actions {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}

.create-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 20px;
  margin-bottom: 24px;
  box-shadow: var(--shadow);
  max-width: 480px;
}

.create-title {
  font-size: 15px;
  font-weight: 600;
  margin-bottom: 16px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 12px;
  font-size: 12px;
  font-weight: 500;
}

.create-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  margin-top: 16px;
}

.empty {
  text-align: center;
  padding: 80px 20px;
  color: var(--text-muted);
}

.empty p {
  margin-bottom: 16px;
  font-size: 15px;
}

.project-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 16px;
}

.project-card {
  display: flex;
  flex-direction: column;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  overflow: hidden;
}

.card-body {
  flex: 1;
  padding: 16px;
}

.card-title {
  font-size: 16px;
  font-weight: 600;
  margin-bottom: 6px;
}

.card-meta {
  font-size: 13px;
  color: var(--accent);
  font-weight: 500;
  margin-bottom: 4px;
}

.card-date {
  font-size: 11px;
  color: var(--text-muted);
  margin-bottom: 12px;
}

.garment-preview {
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.garment-preview li {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--accent-light);
  color: var(--accent);
}

.card-actions {
  display: flex;
  gap: 8px;
  padding: 12px 16px;
  border-top: 1px solid var(--border);
  background: #fafaf8;
}

.btn {
  padding: 8px 14px;
  font-size: 13px;
  font-weight: 500;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background: var(--surface);
  cursor: pointer;
}

.btn.primary {
  background: var(--accent);
  color: #fff;
  border-color: var(--accent);
}

.btn.ghost {
  color: var(--text-muted);
}

.btn.danger {
  color: #e63946;
  border-color: rgba(230, 57, 70, 0.35);
  background: #fff;
}

.btn.danger:hover {
  background: rgba(230, 57, 70, 0.08);
}

.card-actions .btn {
  flex: 1;
}
</style>
