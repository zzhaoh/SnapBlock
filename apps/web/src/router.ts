import { createRouter, createWebHistory } from 'vue-router'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'projects',
      component: () => import('@/views/ProjectListView.vue'),
    },
    {
      path: '/project/:id',
      name: 'editor',
      component: () => import('@/views/EditorView.vue'),
      props: true,
    },
    { path: '/cloud', name: 'cloud', component: () => import('@/views/CloudView.vue') },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})
