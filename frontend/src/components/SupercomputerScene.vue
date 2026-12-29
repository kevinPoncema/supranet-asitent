<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import * as THREE from 'three'
import { ScreenMount3D, type CameraPreset } from '../engine3d/ScreenMount3D'
import { buildSupercomputer, type SupercomputerHandle } from '../engine3d/buildSupercomputer'
import type { AgentVisualState } from '../types/batnet-ws'

const props = defineProps<{
  visualState: AgentVisualState
  mcpOkCount: number
  mcpTotalCount: number
  modelName: string
  cacheStatus: 'HIT' | 'MISS'
  cacheHitRate: number
  latencyMs: number
  balanceUsd: number
  pulseBoost: number
  /** Si se pasa true, enfoca la pantalla y habilita interacción directa con Vue */
  startFocused?: boolean
}>()

const containerRef = ref<HTMLElement | null>(null)
const screenElRef = ref<HTMLElement | null>(null)
const activeCam = ref<CameraPreset>('orbit')
const interactionMode = ref<'screen' | 'orbit'>('screen')

let mount3d: ScreenMount3D | null = null
let supercomputer: SupercomputerHandle | null = null
let localPulse = 0

function syncWings() {
  supercomputer?.updateWingScreens({
    mcpOkCount: props.mcpOkCount,
    mcpTotalCount: props.mcpTotalCount,
    modelName: props.modelName,
    cacheStatus: props.cacheStatus,
    cacheHitRate: props.cacheHitRate,
    latencyMs: props.latencyMs,
    balanceUsd: props.balanceUsd,
    visualState: props.visualState,
  })
}

function setCamera(preset: CameraPreset) {
  activeCam.value = preset
  if (preset === 'screen' || preset === 'focus') {
    interactionMode.value = 'screen'
  }
  mount3d?.setCameraPreset(preset)
  mount3d?.setInteractiveMode(interactionMode.value)
}

function toggleInteraction() {
  interactionMode.value = interactionMode.value === 'screen' ? 'orbit' : 'screen'
  mount3d?.setInteractiveMode(interactionMode.value)
}

onMounted(() => {
  if (!containerRef.value || !screenElRef.value) return

  const screenPos = new THREE.Vector3(0, 1.45, -1.2)
  mount3d = new ScreenMount3D({
    container: containerRef.value,
    screenElement: screenElRef.value,
    virtualWidth: 1360,
    virtualHeight: 800,
    worldWidth: 8.4,
    screenPosition: screenPos,
  })

  supercomputer = buildSupercomputer(
    mount3d.webglScene,
    mount3d.worldWidth,
    mount3d.worldHeight,
    screenPos
  )

  syncWings()

  mount3d.onTick((elapsed, dt) => {
    if (localPulse > 0) localPulse = Math.max(0, localPulse - dt * 1.1)
    supercomputer?.update(elapsed, dt, props.visualState, localPulse)
  })

  const initialPreset: CameraPreset = props.startFocused ? 'focus' : 'orbit'
  activeCam.value = initialPreset
  mount3d.setCameraPreset(initialPreset, true)
  mount3d.setInteractiveMode(interactionMode.value)
  mount3d.start()
})

watch(
  () => [
    props.mcpOkCount,
    props.mcpTotalCount,
    props.modelName,
    props.cacheStatus,
    props.cacheHitRate,
    props.latencyMs,
    props.balanceUsd,
    props.visualState,
  ],
  syncWings
)

watch(
  () => props.pulseBoost,
  (val) => {
    if (val > 0) localPulse = 1.0
  }
)

onUnmounted(() => {
  supercomputer?.dispose()
  supercomputer = null
  mount3d?.dispose()
  mount3d = null
})
</script>

<template>
  <div class="relative w-full h-full overflow-hidden bg-surface">
    <!-- Contenedor donde viven WebGLRenderer (súper computadora 3D) y CSS3DRenderer (UI Vue real) -->
    <div ref="containerRef" class="absolute inset-0" />

    <!-- UI real de Vue que ScreenMount3D proyecta dentro de la pantalla de la súper computadora -->
    <div class="sr-only-staging" aria-hidden="false">
      <div
        ref="screenElRef"
        class="bg-surface text-on-surface border border-primary/40 overflow-hidden flex flex-col shadow-[0_0_60px_rgba(140,207,246,0.18)]"
      >
        <slot />
      </div>
    </div>

    <!-- Controles flotantes de cámara 3D e interacción -->
    <div
      class="absolute bottom-gutter-md left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-gutter-xs bg-surface-container-low/95 border border-outline chamfer-sm px-gutter-md py-gutter-xs backdrop-blur-xs"
    >
      <span class="hidden sm:inline font-label text-label-sm text-primary uppercase mr-gutter-xs">
        MODO AURA 3D
      </span>

      <button
        type="button"
        class="px-gutter-sm py-0.5 rounded-sm border font-label text-label-sm uppercase cursor-pointer transition-colors"
        :class="
          activeCam === 'orbit'
            ? 'border-primary bg-primary text-on-primary'
            : 'border-outline bg-surface-container text-on-surface hover:text-primary'
        "
        @click="setCamera('orbit')"
      >
        Órbita 3D
      </button>
      <button
        type="button"
        class="px-gutter-sm py-0.5 rounded-sm border font-label text-label-sm uppercase cursor-pointer transition-colors"
        :class="
          activeCam === 'front'
            ? 'border-primary bg-primary text-on-primary'
            : 'border-outline bg-surface-container text-on-surface hover:text-primary'
        "
        @click="setCamera('front')"
      >
        Frontal
      </button>
      <button
        type="button"
        class="px-gutter-sm py-0.5 rounded-sm border font-label text-label-sm uppercase cursor-pointer transition-colors"
        :class="
          activeCam === 'focus'
            ? 'border-secondary bg-secondary text-on-secondary'
            : 'border-outline bg-surface-container text-on-surface hover:text-secondary'
        "
        @click="setCamera('focus')"
      >
        Zoom Monolito
      </button>
      <button
        type="button"
        class="px-gutter-sm py-0.5 rounded-sm border font-label text-label-sm uppercase cursor-pointer transition-colors"
        :class="
          activeCam === 'screen'
            ? 'border-tertiary bg-tertiary text-on-tertiary'
            : 'border-outline bg-surface-container text-on-surface hover:text-tertiary'
        "
        @click="setCamera('screen')"
      >
        Pantalla
      </button>

      <span class="h-4 w-px bg-outline mx-1" aria-hidden="true" />

      <button
        type="button"
        class="inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-sm border font-label text-label-sm uppercase cursor-pointer transition-colors"
        :class="
          interactionMode === 'screen'
            ? 'border-tertiary text-tertiary bg-surface-container'
            : 'border-secondary text-secondary bg-surface-container'
        "
        @click="toggleInteraction"
      >
        <span class="material-symbols-outlined text-label-lg" aria-hidden="true">
          {{ interactionMode === 'screen' ? 'touch_app' : '3d_rotation' }}
        </span>
        <span>{{ interactionMode === 'screen' ? 'Usando UI' : 'Orbitando 3D' }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.sr-only-staging {
  position: absolute;
  left: -9999px;
  top: -9999px;
}
</style>
