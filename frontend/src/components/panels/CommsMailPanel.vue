<script setup lang="ts">
import type { MailItem } from '../../types/batnet-ws'

defineProps<{
  emails: MailItem[]
  highlightedId: string | null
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
        <span class="material-symbols-outlined text-primary text-headline-md" aria-hidden="true">mail</span>
        <h2 class="font-title text-title-sm text-primary uppercase">COMMS // Correo</h2>
      </div>
      <span class="inline-flex items-center px-gutter-xs py-0.5 bg-primary-container text-on-primary-container rounded-sm border border-primary font-label text-label-sm tabular-nums">
        {{ emails.length }}
      </span>
    </header>

    <ul class="flex-1 min-h-0 overflow-y-auto flex flex-col gap-gutter-xs pr-gutter-xs">
      <li
        v-for="mail in emails"
        :key="mail.id"
        class="bg-surface-container border rounded-sm p-gutter-sm flex flex-col gap-gutter-xs transition-colors"
        :class="
          highlightedId === mail.id
            ? 'border-secondary bg-surface-container-high'
            : 'border-outline-variant'
        "
      >
        <div class="flex items-center justify-between gap-gutter-xs">
          <span class="font-label text-label-md text-on-surface truncate">{{ mail.sender }}</span>
          <span
            class="font-label text-label-sm uppercase shrink-0"
            :class="
              mail.priority === 'ALTA'
                ? 'text-secondary'
                : mail.priority === 'MEDIA'
                  ? 'text-primary'
                  : 'text-tertiary'
            "
          >
            {{ mail.priority }}
          </span>
        </div>
        <p
          class="font-body text-body-sm truncate"
          :class="mail.unread ? 'text-primary' : 'text-on-surface'"
        >
          {{ mail.subject }}
        </p>
        <div class="flex items-center justify-between gap-gutter-xs">
          <span class="font-body text-body-sm text-on-surface-variant truncate">{{ mail.preview }}</span>
          <span class="font-label text-label-sm text-on-surface-variant tabular-nums shrink-0">
            {{ mail.timeLabel }}
          </span>
        </div>
      </li>
    </ul>
  </section>
</template>
