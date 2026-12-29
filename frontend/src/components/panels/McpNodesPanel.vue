<script setup lang="ts">
import type { McpNodeStatus } from '../../types/batnet-ws'

defineProps<{
  nodes: McpNodeStatus[]
  healthyCount: number
  latencyMs: number
  targetNodeId: string | null
  highlighted?: boolean
}>()

function statusColor(status: McpNodeStatus['status']) {
  if (status === 'protected') return 'bg-secondary'
  if (status === 'offline') return 'bg-alert-critical'
  if (status === 'degraded') return 'bg-amber-pulse'
  return 'bg-tertiary'
}

function textColor(status: McpNodeStatus['status']) {
  if (status === 'protected') return 'text-secondary'
  if (status === 'offline') return 'text-error'
  return 'text-tertiary'
}
</script>

<template>
  <section
    class="flex-1 min-h-0 bg-surface-container-low border chamfer-panel p-gutter-md flex flex-col gap-gutter-sm transition-colors duration-panel-focus"
    :class="highlighted ? 'border-secondary' : 'border-outline'"
  >
    <header class="flex items-center justify-between border-b border-outline-variant pb-gutter-xs shrink-0">
      <div class="flex items-center gap-gutter-xs">
        <span class="material-symbols-outlined text-primary text-headline-md" aria-hidden="true">hub</span>
        <h2 class="font-title text-title-sm text-primary uppercase">MCP &amp; Nodos</h2>
      </div>
      <span class="font-label text-label-sm text-tertiary tabular-nums">
        {{ healthyCount }}/{{ nodes.length }} OK
      </span>
    </header>

    <!-- Mini radar SVG -->
    <div class="shrink-0 flex items-center justify-between bg-surface-container-lowest border border-outline-variant rounded-sm px-gutter-sm py-gutter-xs">
      <svg viewBox="0 0 80 80" class="w-11 h-11 shrink-0" aria-hidden="true">
        <circle cx="40" cy="40" r="34" fill="none" stroke="#1E293B" stroke-width="1" />
        <circle cx="40" cy="40" r="22" fill="none" stroke="#1E293B" stroke-width="1" />
        <circle cx="40" cy="40" r="10" fill="none" stroke="#377EA2" stroke-width="1" />
        <line x1="40" y1="6" x2="40" y2="74" stroke="#1E293B" stroke-width="1" />
        <line x1="6" y1="40" x2="74" y2="40" stroke="#1E293B" stroke-width="1" />
        <circle cx="40" cy="40" r="3" fill="#8CCFF6" />
        <circle cx="58" cy="24" r="2.5" fill="#34D399" />
        <circle cx="22" cy="28" r="2.5" fill="#8CCFF6" />
        <circle cx="62" cy="52" r="2.5" fill="#FFBA48" />
        <circle cx="26" cy="58" r="2.5" fill="#34D399" />
      </svg>
      <div class="flex flex-col items-end">
        <span class="font-label text-label-sm text-on-surface">TOPOLOGÍA MALLA</span>
        <span class="font-label text-label-md text-primary tabular-nums">SYNC {{ latencyMs }} ms</span>
      </div>
    </div>

    <!-- Lista reactiva de nodos MCP -->
    <ul class="flex-1 min-h-0 overflow-y-auto flex flex-col gap-gutter-xs pr-gutter-xs">
      <li
        v-for="node in nodes"
        :key="node.id"
        class="flex items-center justify-between bg-surface-container border rounded-sm px-gutter-sm py-gutter-xs transition-colors"
        :class="targetNodeId === node.id ? 'border-secondary bg-surface-container-high' : 'border-outline-variant'"
      >
        <div class="flex items-center gap-gutter-xs min-w-0">
          <span class="w-1.5 h-1.5 rounded-full shrink-0" :class="statusColor(node.status)" />
          <span class="font-label text-label-md text-on-surface truncate">{{ node.label }}</span>
        </div>
        <span class="font-label text-label-sm tabular-nums shrink-0" :class="textColor(node.status)">
          {{ node.latencyMs }} ms
        </span>
      </li>
    </ul>
  </section>
</template>
