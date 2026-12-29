<script setup lang="ts">
import { computed, ref } from 'vue'
import type { AgentVisualState, LogEntry, TelemetryPoint } from '../../types/batnet-ws'

const props = defineProps<{
  series: TelemetryPoint[]
  tokensPerSec: number
  logs: LogEntry[]
  visualState?: AgentVisualState
  highlighted?: boolean
}>()

const emit = defineEmits<{
  (e: 'trigger-state', state: AgentVisualState): void
}>()

const debugOpen = ref(false)

const DEBUG_STATES: Array<{ id: AgentVisualState; label: string }> = [
  { id: 'idle', label: 'Reposo' },
  { id: 'reasoning', label: 'Razonamiento' },
  { id: 'tool_call', label: 'Tool' },
  { id: 'read_file', label: 'Leer I/O' },
  { id: 'write_file', label: 'Escribir I/O' },
  { id: 'approval_required', label: 'Aprobación' },
  { id: 'error_fallback', label: 'Error' },
]

const latencyPoints = computed(() => {
  if (props.series.length === 0) return '0,24 220,24'
  const step = 220 / Math.max(1, props.series.length - 1)
  return props.series
    .map((pt, i) => {
      const y = Math.max(4, Math.min(44, 46 - ((pt.latencyMs - 50) / 190) * 40))
      return `${Math.round(i * step)},${Math.round(y)}`
    })
    .join(' ')
})

const tokPoints = computed(() => {
  if (props.series.length === 0) return '0,34 220,34'
  const step = 220 / Math.max(1, props.series.length - 1)
  return props.series
    .map((pt, i) => {
      const y = Math.max(6, Math.min(44, 44 - ((pt.tokensPerSec - 60) / 140) * 34))
      return `${Math.round(i * step)},${Math.round(y)}`
    })
    .join(' ')
})

function levelClass(level: LogEntry['level']) {
  if (level === 'ERROR') return 'text-error'
  if (level === 'TOOL') return 'text-secondary'
  if (level === 'RAZONANDO') return 'text-on-primary-container'
  return 'text-tertiary'
}
</script>

<template>
  <section class="flex-1 min-h-0 flex flex-col gap-gutter-sm overflow-hidden">
    <!-- Métricas y gráfica SVG -->
    <div class="shrink-0 bg-surface-container-lowest border border-outline-variant rounded-sm p-gutter-sm flex flex-col gap-gutter-xs">
      <div class="flex items-center justify-between font-label text-label-sm">
        <span class="text-on-surface-variant uppercase">Latencia / Tokens</span>
        <span class="text-primary tabular-nums">tok/s: {{ tokensPerSec }}</span>
      </div>
      <svg viewBox="0 0 220 48" class="w-full h-12" aria-label="Gráfica de latencia y tokens en tiempo real">
        <polyline fill="none" stroke="#1E293B" stroke-width="1" points="0,36 220,36" />
        <polyline fill="none" stroke="#1E293B" stroke-width="1" points="0,18 220,18" />
        <polyline fill="none" stroke="#8CCFF6" stroke-width="1.8" :points="latencyPoints" />
        <polyline fill="none" stroke="#FFBA48" stroke-width="1.2" stroke-dasharray="3 2" :points="tokPoints" />
      </svg>
    </div>

    <!-- Log cronológico completo sin recortes horizontales -->
    <div class="flex-1 min-h-0 overflow-y-auto overflow-x-auto bg-surface-container-lowest/60 border border-outline-variant rounded-sm p-gutter-sm">
      <ul class="flex flex-col gap-1.5 font-mono text-[11.5px] leading-snug">
        <li
          v-for="entry in logs"
          :key="entry.id"
          class="flex items-start gap-2 border-b border-outline-variant/40 pb-1 last:border-b-0"
        >
          <span class="shrink-0 text-on-surface-variant tabular-nums text-[10px]">{{ entry.timestamp }}</span>
          <span class="shrink-0 font-bold w-[72px]" :class="levelClass(entry.level)">{{ entry.level }}</span>
          <span class="text-on-surface break-words min-w-0 flex-1">{{ entry.message }}</span>
        </li>
        <li v-if="logs.length === 0" class="text-on-surface-variant">Sin eventos registrados.</li>
      </ul>
    </div>

    <!-- Sección colapsable Debug / Estados 3D (antes ocupaba el top del canvas) -->
    <div class="shrink-0 border border-outline-variant rounded-sm bg-surface-container">
      <button
        type="button"
        class="w-full flex items-center justify-between px-gutter-sm py-1.5 font-label text-label-sm uppercase text-on-surface-variant hover:text-primary cursor-pointer"
        @click="debugOpen = !debugOpen"
      >
        <span class="inline-flex items-center gap-1">
          <span class="material-symbols-outlined text-[14px]" aria-hidden="true">bug_report</span>
          <span>Debug / Estados 3D</span>
        </span>
        <span class="material-symbols-outlined text-[15px]" aria-hidden="true">
          {{ debugOpen ? 'expand_less' : 'expand_more' }}
        </span>
      </button>

      <div v-if="debugOpen" class="p-gutter-sm pt-0 flex flex-wrap gap-1">
        <button
          v-for="btn in DEBUG_STATES"
          :key="btn.id"
          type="button"
          class="px-gutter-sm py-0.5 rounded-sm border font-label text-[10px] uppercase cursor-pointer transition-colors"
          :class="
            visualState === btn.id
              ? 'border-primary bg-primary text-on-primary'
              : 'border-outline bg-surface-container-lowest text-on-surface-variant hover:text-primary'
          "
          @click="emit('trigger-state', btn.id)"
        >
          {{ btn.label }}
        </button>
      </div>
    </div>
  </section>
</template>
