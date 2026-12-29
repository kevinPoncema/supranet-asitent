<script setup lang="ts">
import { computed } from 'vue'
import { useBatnetSocket } from '../composables/useBatnetSocket'
import { useTacticalClock } from '../composables/useTacticalClock'
import type { TacticalRouteName, UiExperienceMode } from '../types/batnet-ws'

defineProps<{
  compact?: boolean
}>()

const emit = defineEmits<{
  (e: 'change-mode', mode: UiExperienceMode): void
  (e: 'navigate', route: TacticalRouteName): void
  (e: 'open-config'): void
}>()

const { state, activeModel, toggleCacheStatus } = useBatnetSocket()
const { utcTime } = useTacticalClock()

const connectionLabel = computed(() => {
  if (state.connectionStatus === 'connecting') return 'CONECTANDO...'
  if (state.connectionStatus === 'reconnecting') return 'RECONECTANDO...'
  if (state.connectionStatus === 'error') return 'ERROR WS'
  if (state.connectionStatus === 'disconnected') return 'DESCONECTADO'
  return state.transportMode === 'mock' ? 'WS SIMULADO' : 'WS EN VIVO'
})

const connectionDotClass = computed(() => {
  if (state.connectionStatus === 'connected') {
    return state.transportMode === 'mock' ? 'bg-tertiary' : 'bg-primary'
  }
  if (state.connectionStatus === 'connecting' || state.connectionStatus === 'reconnecting') {
    return 'bg-secondary animate-pulse'
  }
  return 'bg-alert-critical'
})

const shortModelName = computed(() => {
  const name = activeModel.value?.name ?? state.activeModelId
  return name.replace(' // OpenRouter', '').replace(' // Fallback', '')
})

const balanceLabel = computed(() => {
  if (state.billing.balanceUsd === null || state.billing.balanceUsd === undefined) return '—'
  return `$${state.billing.balanceUsd.toFixed(2)}`
})
</script>

<template>
  <header
    class="shrink-0 bg-surface-container-low/95 border border-outline chamfer-sm px-gutter-md py-gutter-xs flex flex-wrap items-center justify-between gap-gutter-sm"
  >
    <!-- Identidad y estado de enlace -->
    <div class="flex items-center gap-gutter-md min-w-0">
      <button
        type="button"
        class="flex items-center gap-gutter-xs cursor-pointer hover:opacity-90 transition-opacity"
        @click="emit('navigate', 'tactical')"
      >
        <span class="material-symbols-outlined text-primary text-headline-md" aria-hidden="true">
          neurology
        </span>
        <span class="font-title text-title-sm text-primary uppercase tracking-widest whitespace-nowrap">
          BATNET
        </span>
      </button>

      <span class="hidden sm:inline-block h-4 w-px bg-outline" aria-hidden="true" />

      <div class="flex items-center gap-gutter-xs shrink-0">
        <span
          role="status"
          :aria-label="connectionLabel"
          class="inline-block w-2 h-2 rounded-full"
          :class="connectionDotClass"
        />
        <span
          class="font-label text-label-sm uppercase whitespace-nowrap"
          :class="state.connectionStatus === 'connected' ? 'text-tertiary' : 'text-secondary'"
        >
          {{ connectionLabel }}
        </span>
      </div>

      <span
        v-if="state.experienceMode === 'utility'"
        class="hidden md:inline-block font-label text-label-sm text-secondary uppercase whitespace-nowrap"
      >
        3D OFF
      </span>
    </div>

    <!-- Acciones rápidas y selector de 3 modos -->
    <div class="flex flex-wrap items-center gap-gutter-xs">
      <!-- Navegación Muro / Mando -->
      <nav
        v-if="state.experienceMode !== 'utility'"
        class="flex items-center bg-surface-container-lowest border border-outline-variant rounded-sm p-0.5 mr-gutter-xs"
        aria-label="Vistas principales"
      >
        <button
          type="button"
          class="px-gutter-sm py-0.5 rounded-sm font-label text-label-sm uppercase cursor-pointer transition-colors"
          :class="
            state.activeRoute === 'tactical'
              ? 'bg-surface-container-high text-primary border border-steel-blue'
              : 'text-on-surface-variant hover:text-on-surface border border-transparent'
          "
          @click="emit('navigate', 'tactical')"
        >
          Muro
        </button>
        <button
          type="button"
          class="px-gutter-sm py-0.5 rounded-sm font-label text-label-sm uppercase cursor-pointer transition-colors"
          :class="
            state.activeRoute === 'command_center'
              ? 'bg-surface-container-high text-secondary border border-secondary'
              : 'text-on-surface-variant hover:text-on-surface border border-transparent'
          "
          @click="emit('navigate', 'command_center')"
        >
          Mando
        </button>
      </nav>

      <!-- Acceso directo desde cualquier modo al Editor JSON MCP + Directorio -->
      <button
        v-if="!compact"
        type="button"
        class="inline-flex items-center gap-1 bg-surface-container px-gutter-sm py-0.5 border border-outline hover:border-primary rounded-sm cursor-pointer transition-colors text-primary"
        title="Editar JSON de MCP y Directorio de Trabajo (escritura)"
        @click="emit('open-config')"
      >
        <span class="material-symbols-outlined text-label-lg" aria-hidden="true">tune</span>
        <span class="font-label text-label-sm uppercase whitespace-nowrap">MCP / Dir</span>
      </button>

      <!-- Modelo activo -->
      <div
        v-if="!compact"
        class="hidden xl:flex items-center gap-gutter-xs bg-surface-container px-gutter-sm py-0.5 border border-outline-variant rounded-sm max-w-[200px]"
      >
        <span class="material-symbols-outlined text-on-surface-variant text-label-lg shrink-0" aria-hidden="true">
          memory
        </span>
        <span class="font-label text-label-sm text-on-surface uppercase truncate">
          {{ shortModelName }}
        </span>
      </div>

      <!-- Caché (solo toggleable en modo mock) -->
      <button
        v-if="state.transportMode === 'mock'"
        type="button"
        class="flex items-center gap-gutter-xs bg-surface-container px-gutter-sm py-0.5 border border-outline-variant hover:border-primary rounded-sm cursor-pointer transition-colors"
        title="Alternar caché simulada HIT / MISS"
        @click="toggleCacheStatus"
      >
        <span
          class="font-label text-label-sm tabular-nums uppercase whitespace-nowrap"
          :class="state.cacheStatus === 'HIT' ? 'text-primary' : 'text-secondary'"
        >
          CACHÉ: {{ state.cacheStatus }} {{ state.cacheHitRate }}%
        </span>
      </button>
      <div
        v-else-if="!compact && state.latencyMs > 0"
        class="hidden md:flex items-center bg-surface-container px-gutter-sm py-0.5 border border-outline-variant rounded-sm"
      >
        <span class="font-label text-label-sm text-on-surface-variant tabular-nums whitespace-nowrap">
          {{ state.latencyMs }} ms
        </span>
      </div>

      <!-- Saldo real de OpenRouter (o — si no hay datos) -->
      <button
        v-if="!compact"
        type="button"
        class="hidden lg:flex items-center bg-surface-container px-gutter-sm py-0.5 border border-outline-variant hover:border-secondary rounded-sm cursor-pointer transition-colors"
        title="Saldo real consultado en OpenRouter"
        @click="emit('navigate', 'command_center')"
      >
        <span class="font-label text-label-sm text-secondary tabular-nums whitespace-nowrap">
          {{ balanceLabel }}
        </span>
      </button>

      <!-- Reloj UTC -->
      <div
        v-if="!compact"
        class="hidden 2xl:flex items-center gap-gutter-xs bg-surface-container-lowest px-gutter-sm py-0.5 border border-outline-variant rounded-sm"
      >
        <span class="material-symbols-outlined text-secondary text-label-lg" aria-hidden="true">
          schedule
        </span>
        <time class="font-label text-label-sm text-on-surface tabular-nums whitespace-nowrap">
          {{ utcTime }}
        </time>
      </div>

      <!-- Selector de 3 modos: Aura / Estándar / Utilitario -->
      <div
        class="flex items-center bg-surface-container-lowest border border-outline rounded-sm p-0.5"
        role="group"
        aria-label="Selector de modo de visualización"
      >
        <button
          type="button"
          class="inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-sm font-label text-label-sm uppercase cursor-pointer transition-colors whitespace-nowrap"
          :class="
            state.experienceMode === 'aura'
              ? 'bg-primary text-on-primary'
              : 'text-on-surface-variant hover:text-primary'
          "
          title="Modo Aura: Súper computadora 3D con la UI real dentro de su pantalla"
          @click="emit('change-mode', 'aura')"
        >
          <span class="material-symbols-outlined text-label-lg" aria-hidden="true">deployed_code</span>
          <span>Aura</span>
        </button>

        <button
          type="button"
          class="inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-sm font-label text-label-sm uppercase cursor-pointer transition-colors whitespace-nowrap"
          :class="
            state.experienceMode === 'standard'
              ? 'bg-primary text-on-primary'
              : 'text-on-surface-variant hover:text-primary'
          "
          title="Modo Estándar: UI táctica completa con animaciones"
          @click="emit('change-mode', 'standard')"
        >
          <span class="material-symbols-outlined text-label-lg" aria-hidden="true">dashboard</span>
          <span>Estándar</span>
        </button>

        <button
          type="button"
          class="inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-sm font-label text-label-sm uppercase cursor-pointer transition-colors whitespace-nowrap"
          :class="
            state.experienceMode === 'utility'
              ? 'bg-secondary text-on-secondary'
              : 'text-secondary hover:bg-surface-container-high'
          "
          title="Modo 💤 Utilitario: Chat simple sin render 3D"
          @click="emit('change-mode', 'utility')"
        >
          <span>💤</span>
          <span class="hidden sm:inline">Chat</span>
        </button>
      </div>
    </div>
  </header>
</template>
