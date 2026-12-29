<script setup lang="ts">
import type { PendingApproval } from '../types/batnet-ws'

defineProps<{
  approval: PendingApproval | null
}>()

const emit = defineEmits<{
  (e: 'respond', decision: 'approve' | 'reject'): void
}>()
</script>

<template>
  <transition
    enter-active-class="transition duration-200 ease-out"
    enter-from-class="opacity-0 scale-95"
    enter-to-class="opacity-100 scale-100"
    leave-active-class="transition duration-150 ease-in"
    leave-from-class="opacity-100 scale-100"
    leave-to-class="opacity-0 scale-95"
  >
    <div
      v-if="approval"
      role="alertdialog"
      aria-labelledby="approval-title"
      aria-describedby="approval-desc"
      class="absolute inset-0 z-30 flex items-center justify-center bg-surface/80 p-gutter-lg"
    >
      <div class="bg-surface-container border-2 border-alert-critical chamfer-panel p-gutter-lg max-w-md w-full flex flex-col gap-gutter-md shadow-2xl">
        <header class="flex items-center justify-between border-b border-error-container pb-gutter-sm">
          <div class="flex items-center gap-gutter-sm">
            <span class="material-symbols-outlined text-error text-headline-md" aria-hidden="true">
              warning
            </span>
            <h3 id="approval-title" class="font-headline text-headline-md text-error uppercase">
              Aprobación Humana Requerida
            </h3>
          </div>
          <span class="font-label text-label-sm text-secondary uppercase">
            {{ approval.severity === 'critical' ? 'CRÍTICO' : 'ALTA' }}
          </span>
        </header>

        <div id="approval-desc" class="flex flex-col gap-gutter-sm font-body text-body-md text-on-surface">
          <p>
            El núcleo solicita autorización para ejecutar
            <span class="font-label text-secondary">{{ approval.mcpServer }}.{{ approval.toolName }}</span>
            sobre
            <span class="font-label text-primary">{{ approval.targetPath }}</span>.
          </p>
          <p class="text-body-sm text-on-surface-variant bg-surface-container-lowest border border-outline-variant rounded-sm p-gutter-sm">
            {{ approval.summary }}
          </p>
        </div>

        <footer class="flex items-center justify-end gap-gutter-sm pt-gutter-xs">
          <button
            type="button"
            class="px-gutter-md py-gutter-sm bg-alert-critical text-on-alert-critical rounded-sm border border-error hover:bg-error-container cursor-pointer transition-colors"
            @click="emit('respond', 'reject')"
          >
            <span class="font-label text-label-lg uppercase">Rechazar</span>
          </button>
          <button
            type="button"
            class="px-gutter-md py-gutter-sm bg-secondary text-on-secondary rounded-sm border border-secondary hover:bg-amber-pulse cursor-pointer transition-colors"
            @click="emit('respond', 'approve')"
          >
            <span class="font-label text-label-lg uppercase">Aprobar</span>
          </button>
        </footer>
      </div>
    </div>
  </transition>
</template>
