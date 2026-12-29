<script setup lang="ts">
import { useVoiceCommands } from '../composables/useVoiceCommands'

const { isListening, interimTranscript, voiceError, lastActionLabel } = useVoiceCommands()
</script>

<template>
  <transition
    enter-active-class="transition duration-200 ease-out"
    enter-from-class="opacity-0 translate-y-2"
    enter-to-class="opacity-100 translate-y-0"
    leave-active-class="transition duration-150 ease-in"
    leave-from-class="opacity-100 translate-y-0"
    leave-to-class="opacity-0 translate-y-2"
  >
    <div
      v-if="isListening || voiceError || lastActionLabel"
      class="pointer-events-none fixed bottom-4 left-1/2 -translate-x-1/2 z-50 bg-surface-container/95 border chamfer-sm px-gutter-md py-gutter-xs flex items-center gap-gutter-sm shadow-lg max-w-lg"
      :class="
        voiceError
          ? 'border-alert-critical text-error'
          : isListening
            ? 'border-secondary text-secondary'
            : 'border-primary text-primary'
      "
      role="status"
      aria-live="polite"
    >
      <span
        class="material-symbols-outlined text-headline-md"
        :class="{ 'animate-pulse': isListening }"
        aria-hidden="true"
      >
        {{ voiceError ? 'mic_off' : isListening ? 'graphic_eq' : 'check_circle' }}
      </span>
      <span class="font-label text-label-sm truncate">
        <template v-if="voiceError">{{ voiceError }}</template>
        <template v-else-if="isListening">
          {{ interimTranscript || 'Escuchando… Di: "correo", "archivo", "parche", "modo estándar" o "modo chat"' }}
        </template>
        <template v-else>{{ lastActionLabel }}</template>
      </span>
    </div>
  </transition>
</template>
