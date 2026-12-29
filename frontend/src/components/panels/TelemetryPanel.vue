<script setup lang="ts">
import { computed } from 'vue'
import type { LogEntry, TelemetryPoint } from '../../types/batnet-ws'

const props = defineProps<{
  series: TelemetryPoint[]
  tokensPerSec: number
  logs: LogEntry[]
  highlighted?: boolean
}>()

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
  if (level === 'MAIL') return 'text-primary'
  if (level === 'RAZONANDO') return 'text-on-primary-container'
  return 'text-tertiary'
}
</script>

<template>
  <section
    class="flex-1 min-h-0 bg-surface-container-low border chamfer-panel p-gutter-md flex flex-col gap-gutter-sm transition-colors duration-panel-focus"
    :class="highlighted ? 'border-primary' : 'border-outline'"
  >
    <header class="flex items-center justify-between border-b border-outline-variant pb-gutter-xs shrink-0">
      <div class="flex items-center gap-gutter-xs">
        <span class="material-symbols-outlined text-primary text-headline-md" aria-hidden="true">
          monitoring
        </span>
        <h2 class="font-title text-title-sm text-primary uppercase">Telemetría</h2>
      </div>
      <span class="font-label text-label-sm text-on-surface tabular-nums">
        tok/s: {{ tokensPerSec }}
      </span>
    </header>

    <!-- Gráfica SVG dinámica -->
    <div class="shrink-0 bg-surface-container-lowest border border-outline-variant rounded-sm p-gutter-xs">
      <svg viewBox="0 0 220 48" class="w-full h-11" aria-label="Gráfica de latencia y tokens en tiempo real">
        <polyline fill="none" stroke="#1E293B" stroke-width="1" points="0,36 220,36" />
        <polyline fill="none" stroke="#1E293B" stroke-width="1" points="0,18 220,18" />
        <polyline fill="none" stroke="#8CCFF6" stroke-width="1.8" :points="latencyPoints" />
        <polyline fill="none" stroke="#FFBA48" stroke-width="1.2" stroke-dasharray="3 2" :points="tokPoints" />
      </svg>
    </div>

    <!-- Log cronológico -->
    <ul class="flex-1 min-h-0 overflow-y-auto flex flex-col gap-gutter-xs font-label text-label-sm pr-gutter-xs">
      <li v-for="entry in logs" :key="entry.id" class="flex items-start gap-gutter-xs">
        <span class="shrink-0 font-bold" :class="levelClass(entry.level)">{{ entry.level }}</span>
        <span class="text-on-surface-variant truncate" :title="entry.message">{{ entry.message }}</span>
      </li>
    </ul>
  </section>
</template>
