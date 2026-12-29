<script setup lang="ts">
import type { FileActivityItem } from '../../types/batnet-ws'

defineProps<{
  files: FileActivityItem[]
  highlighted?: boolean
}>()
</script>

<template>
  <section
    class="flex-1 min-h-0 bg-surface-container-low border chamfer-panel p-gutter-md flex flex-col gap-gutter-sm transition-colors duration-panel-focus"
    :class="highlighted ? 'border-secondary' : 'border-outline'"
  >
    <header class="flex items-center justify-between border-b border-outline-variant pb-gutter-xs shrink-0">
      <div class="flex items-center gap-gutter-xs">
        <span class="material-symbols-outlined text-primary text-headline-md" aria-hidden="true">
          folder_data
        </span>
        <h2 class="font-title text-title-sm text-primary uppercase">Archivos (I/O)</h2>
      </div>
      <span
        class="font-label text-label-sm uppercase"
        :class="highlighted ? 'text-secondary' : 'text-on-surface'"
      >
        {{ highlighted ? 'SYNC' : 'ACTIVO' }}
      </span>
    </header>

    <ul class="flex-1 min-h-0 overflow-y-auto flex flex-col gap-gutter-xs pr-gutter-xs">
      <li
        v-for="item in files"
        :key="item.id"
        class="bg-surface-container border border-outline-variant rounded-sm p-gutter-sm flex flex-col gap-gutter-xs transition-colors animate-batnet-enter"
      >
        <div class="flex items-center justify-between gap-gutter-xs">
          <span
            class="inline-flex items-center px-gutter-xs py-0.5 rounded-sm border font-label text-label-sm uppercase"
            :class="
              item.action === 'ESCRIBIR'
                ? 'bg-secondary-container text-on-secondary-container border-secondary'
                : 'bg-surface-container-high text-primary border-steel-blue'
            "
          >
            {{ item.action }}
          </span>
          <span
            class="font-label text-label-sm tabular-nums"
            :class="item.action === 'ESCRIBIR' ? 'text-secondary' : 'text-on-surface-variant'"
          >
            <template v-if="item.added !== undefined && item.removed !== undefined">
              +{{ item.added }} / -{{ item.removed }}
            </template>
            <template v-else>{{ item.relativeTime }}</template>
          </span>
        </div>
        <span class="font-label text-label-md text-on-surface truncate">{{ item.path }}</span>
      </li>
    </ul>
  </section>
</template>
