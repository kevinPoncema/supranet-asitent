import { defineComponent } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'

const EmptyRouteView = defineComponent({
  name: 'EmptyRouteView',
  render: () => null,
})

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'tactical', component: EmptyRouteView },
    { path: '/centro-mando', name: 'command_center', component: EmptyRouteView },
    { path: '/utilitario', name: 'utility', component: EmptyRouteView },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

export default router
