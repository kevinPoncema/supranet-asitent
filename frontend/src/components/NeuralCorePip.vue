<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import type { AgentVisualState } from '../types/batnet-ws'
import NeuralCoreScene from './NeuralCoreScene.vue'

const props = defineProps<{
  visualState: AgentVisualState
  stateLabel: string
  targetNodeId: string | null
  /** true cuando el chat aún no tiene mensajes (Hero centrado) */
  hero: boolean
}>()

const hidden = ref(false)
const expandedOverlay = ref(false)

// Posición arrastrable del PiP (relativa al contenedor de chat)
const pipX = ref<number | null>(null)
const pipY = ref<number>(16)
let dragging = false
let startX = 0
let startY = 0
let baseLeft = 0
let baseTop = 0

const shortLabel = computed(() => {
  const map: Record<AgentVisualState, string> = {
    idle: 'REPOSO',
    reasoning: 'RAZONANDO',
    tool_call: 'TOOL',
    read_file: 'LEER I/O',
    write_file: 'ESCRIBIR I/O',
    read_mail: 'REPOSO',
    approval_required: 'APROBACIÓN',
    error_fallback: 'ERROR',
  }
  return map[props.visualState] ?? 'REPOSO'
})

const dotClass = computed(() => {
  if (props.visualState === 'approval_required' || props.visualState === 'error_fallback') {
    return 'bg-alert-critical animate-pulse'
  }
  if (props.visualState === 'write_file' || props.visualState === 'tool_call') {
    return 'bg-secondary'
  }
  if (props.visualState === 'reasoning') {
    return 'bg-on-primary-container animate-pulse'
  }
  return 'bg-primary'
})

function startDrag(event: PointerEvent) {
  if (props.hero || expandedOverlay.value) return
  if ((event.target as HTMLElement)?.closest('button')) return
  const el = (event.currentTarget as HTMLElement).closest('[data-pip-box]') as HTMLElement | null
  const parent = el?.parentElement
  if (!el || !parent) return

  const rect = el.getBoundingClientRect()
  const pRect = parent.getBoundingClientRect()
  dragging = true
  startX = event.clientX
  startY = event.clientY
  baseLeft = rect.left - pRect.left
  baseTop = rect.top - pRect.top

  const onMove = (e: PointerEvent) => {
    if (!dragging) return
    const nextL = Math.max(8, Math.min(pRect.width - rect.width - 8, baseLeft + (e.clientX - startX)))
    const nextT = Math.max(8, Math.min(pRect.height - rect.height - 8, baseTop + (e.clientY - startY)))
    pipX.value = nextL
    pipY.value = nextT
  }
  const onUp = () => {
    dragging = false
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
}

onUnmounted(() => {
  dragging = false
})
</script>

<template>
  <!-- Botón discreto para restaurar el PiP si el usuario lo ocultó -->
  <button
    v-if="!hero && hidden"
    type="button"
    class="absolute top-3 right-3 z-20 inline-flex items-center gap-1.5 px-gutter-sm py-1 bg-surface-container-low/90 border border-outline hover:border-primary chamfer-sm font-label text-label-sm text-primary uppercase cursor-pointer backdrop-blur-xs"
    title="Mostrar núcleo 3D (PiP)"
    @click="hidden = false"
  >
    <span class="w-2 h-2 rounded-full" :class="dotClass" />
    <span>3D · {{ shortLabel }}</span>
  </button>

  <!-- Escena 3D Adaptativa: Hero (sin mensajes) o PiP arrastrable (con mensajes) o Overlay expandido -->
  <div
    v-else
    data-pip-box
    class="group transition-all duration-300 ease-out"
    :class="
      expandedOverlay
        ? 'fixed inset-10 z-40 bg-surface-container-lowest/95 border border-primary chamfer-panel shadow-2xl flex flex-col'
        : hero
          ? 'relative w-full h-full flex flex-col items-center justify-center'
          : 'absolute z-20 w-[240px] h-[180px] bg-surface-container-lowest/85 border border-outline hover:border-primary chamfer-sm shadow-xl backdrop-blur-xs overflow-hidden flex flex-col cursor-grab active:cursor-grabbing'
    "
    :style="
      !hero && !expandedOverlay
        ? pipX !== null
          ? { left: `${pipX}px`, top: `${pipY}px` }
          : { right: '16px', top: `${pipY}px` }
        : undefined
    "
    @pointerdown="startDrag"
  >
    <!-- HUD superior discreto en Hero -->
    <div
      v-if="hero && !expandedOverlay"
      class="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 bg-surface-container-low/85 border border-outline chamfer-sm px-gutter-md py-1"
    >
      <span class="w-2 h-2 rounded-full" :class="dotClass" />
      <span class="font-label text-label-sm text-primary uppercase">{{ stateLabel }}</span>
    </div>

    <!-- Controles rápidos en PiP / Overlay -->
    <div
      v-if="!hero || expandedOverlay"
      class="absolute top-1.5 inset-x-1.5 z-10 flex items-center justify-between gap-1 px-1.5 py-0.5 rounded-sm bg-surface-container-low/85 border border-outline-variant/80 transition-opacity"
      :class="expandedOverlay ? 'opacity-100' : 'opacity-85 group-hover:opacity-100'"
    >
      <div class="flex items-center gap-1 min-w-0">
        <span class="w-1.5 h-1.5 rounded-full shrink-0" :class="dotClass" />
        <span class="font-label text-[10px] text-primary uppercase truncate">{{ shortLabel }}</span>
      </div>
      <div class="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          class="p-0.5 text-on-surface-variant hover:text-primary cursor-pointer"
          :title="expandedOverlay ? 'Volver a miniatura' : 'Expandir vista 3D'"
          @click.stop="expandedOverlay = !expandedOverlay"
        >
          <span class="material-symbols-outlined text-[14px]" aria-hidden="true">
            {{ expandedOverlay ? 'close_fullscreen' : 'open_in_full' }}
          </span>
        </button>
        <button
          type="button"
          class="p-0.5 text-on-surface-variant hover:text-error cursor-pointer"
          title="Ocultar miniatura 3D"
          @click.stop="expandedOverlay = false; hidden = true"
        >
          <span class="material-symbols-outlined text-[14px]" aria-hidden="true">visibility_off</span>
        </button>
      </div>
    </div>

    <!-- Canvas WebGL real de Three.js -->
    <div class="flex-1 w-full h-full min-h-0">
      <NeuralCoreScene
        :visual-state="visualState"
        :target-node-id="targetNodeId"
      />
    </div>
  </div>
</template>
