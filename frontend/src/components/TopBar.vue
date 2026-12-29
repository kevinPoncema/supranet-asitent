<script setup lang="ts">
import { computed } from 'vue'
import { useBatnetSocket } from '../composables/useBatnetSocket'
import { useFloatingWindows, type FloatingWindowId } from '../composables/useFloatingWindows'
import { useTacticalClock } from '../composables/useTacticalClock'
import type { TacticalRouteName, UiExperienceMode } from '../types/batnet-ws'

const emit = defineEmits<{
  (e: 'change-mode', mode: UiExperienceMode): void
  (e: 'navigate', route: TacticalRouteName): void
  (e: 'open-config'): void
}>()

const { state, activeModel } = useBatnetSocket()
const { windows, toggleWindow } = useFloatingWindows()
const { utcTime } = useTacticalClock()

const connectionLabel = computed(() => {
  if (state.connectionStatus === 'connecting') return 'CONECTANDO...'
  if (state.connectionStatus === 'reconnecting') return 'RECONECTANDO...'
  if (state.connectionStatus === 'error') return 'ERROR WS'
  if (state.connectionStatus === 'disconnected') return 'OFFLINE'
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

const FLOAT_BUTTONS: Array<{ id: FloatingWindowId; label: string; icon: string }> = [
  { id: 'telemetry', label: 'Telemetría', icon: 'monitoring' },
  { id: 'mcp', label: 'MCP', icon: 'hub' },
  { id: 'files', label: 'Archivos I/O', icon: 'folder_data' },
]
</script>

<template>
  <header
    class="shrink-0 bg-surface-container-low/95 border border-outline chamfer-sm px-gutter-md py-gutter-xs flex flex-wrap items-center justify-between gap-gutter-xs"
  >
    <!-- Identidad y estado de enlace -->
    <div class="flex items-center gap-gutter-sm min-w-0">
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
    </div>

    <!-- Navegación, ventanas flotantes, métricas y selector de modo -->
    <div class="flex flex-wrap items-center gap-gutter-xs">
      <!-- MURO | MANDO -->
      <nav
        class="flex items-center bg-surface-container-lowest border border-outline-variant rounded-sm p-0.5"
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

      <!-- Acceso rápido MCP / Dir -->
      <button
        type="button"
        class="inline-flex items-center gap-1 bg-surface-container px-gutter-sm py-0.5 border border-outline hover:border-primary rounded-sm cursor-pointer transition-colors text-primary"
        title="Editor JSON de MCP y Directorio de Escritura"
        @click="emit('open-config')"
      >
        <span class="material-symbols-outlined text-[15px]" aria-hidden="true">tune</span>
        <span class="font-label text-label-sm uppercase whitespace-nowrap">MCP / Dir</span>
      </button>

      <!-- Botones compactos para ventanas flotantes movibles -->
      <div class="flex items-center gap-1 bg-surface-container-lowest border border-outline-variant rounded-sm p-0.5">
        <button
          v-for="btn in FLOAT_BUTTONS"
          :key="btn.id"
          type="button"
          class="relative inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-sm font-label text-label-sm uppercase cursor-pointer transition-colors whitespace-nowrap"
          :class="
            windows[btn.id].open && !windows[btn.id].minimized
              ? 'bg-surface-container-high text-primary border border-steel-blue'
              : 'text-on-surface-variant hover:text-on-surface border border-transparent'
          "
          :title="`Abrir / enfocar ventana ${btn.label}`"
          @click="toggleWindow(btn.id)"
        >
          <span class="material-symbols-outlined text-[14px]" aria-hidden="true">{{ btn.icon }}</span>
          <span class="hidden md:inline">{{ btn.label }}</span>
          <span
            v-if="windows[btn.id].unread"
            class="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-secondary"
            aria-label="Nueva actividad"
          />
        </button>
      </div>

      <!-- Modelo activo compacto -->
      <div class="hidden xl:flex items-center gap-1 bg-surface-container px-gutter-sm py-0.5 border border-outline-variant rounded-sm max-w-[180px]">
        <span class="material-symbols-outlined text-on-surface-variant text-[14px] shrink-0" aria-hidden="true">memory</span>
        <span class="font-label text-label-sm text-on-surface uppercase truncate">{{ shortModelName }}</span>
      </div>

      <!-- Latencia real -->
      <div
        v-if="state.latencyMs > 0"
        class="hidden lg:flex items-center bg-surface-container px-gutter-sm py-0.5 border border-outline-variant rounded-sm"
      >
        <span class="font-label text-label-sm text-on-surface-variant tabular-nums whitespace-nowrap">
          {{ state.latencyMs }} ms
        </span>
      </div>

      <!-- Saldo real de OpenRouter -->
      <button
        type="button"
        class="hidden sm:flex items-center bg-surface-container px-gutter-sm py-0.5 border border-outline-variant hover:border-secondary rounded-sm cursor-pointer transition-colors"
        title="Saldo real en OpenRouter"
        @click="emit('navigate', 'command_center')"
      >
        <span class="font-label text-label-sm text-secondary tabular-nums whitespace-nowrap">
          {{ balanceLabel }}
        </span>
      </button>

      <!-- Reloj UTC -->
      <div class="hidden 2xl:flex items-center gap-1 bg-surface-container-lowest px-gutter-sm py-0.5 border border-outline-variant rounded-sm">
        <span class="material-symbols-outlined text-secondary text-[14px]" aria-hidden="true">schedule</span>
        <time class="font-label text-label-sm text-on-surface tabular-nums whitespace-nowrap">{{ utcTime }}</time>
      </div>

      <!-- Toggle AURA (3D Hero → PiP) | ESTÁNDAR (sin 3D, ultra limpio) -->
      <div
        class="flex items-center bg-surface-container-lowest border border-outline rounded-sm p-0.5"
        role="group"
        aria-label="Modo de render 3D"
      >
        <button
          type="button"
          class="inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-sm font-label text-label-sm uppercase cursor-pointer transition-colors whitespace-nowrap"
          :class="
            state.experienceMode === 'aura'
              ? 'bg-primary text-on-primary'
              : 'text-on-surface-variant hover:text-primary'
          "
          title="Modo Aura: Núcleo 3D adaptativo (Hero en chat vacío, PiP con mensajes)"
          @click="emit('change-mode', 'aura')"
        >
          <span class="material-symbols-outlined text-[14px]" aria-hidden="true">deployed_code</span>
          <span>Aura</span>
        </button>

        <button
          type="button"
          class="inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-sm font-label text-label-sm uppercase cursor-pointer transition-colors whitespace-nowrap"
          :class="
            state.experienceMode !== 'aura'
              ? 'bg-primary text-on-primary'
              : 'text-on-surface-variant hover:text-primary'
          "
          title="Modo Estándar: apaga el render 3D para lectura ultra limpia"
          @click="emit('change-mode', 'standard')"
        >
          <span class="material-symbols-outlined text-[14px]" aria-hidden="true">dashboard</span>
          <span>Estándar</span>
        </button>
      </div>
    </div>
  </header>
</template>
