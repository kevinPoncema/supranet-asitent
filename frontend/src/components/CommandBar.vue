<script setup lang="ts">
import { ref } from 'vue'
import { useVoiceCommands } from '../composables/useVoiceCommands'

defineProps<{
  placeholder?: string
  busy?: boolean
}>()

const emit = defineEmits<{
  (e: 'submit', prompt: string): void
  (e: 'cancel'): void
  (e: 'toggle-voice'): void
}>()

const input = ref('')
const { isListening, isSupported, interimTranscript } = useVoiceCommands()

function handleSubmit() {
  const val = input.value.trim()
  if (!val) return
  emit('submit', val)
  input.value = ''
}

function handleCancel() {
  input.value = ''
  emit('cancel')
}
</script>

<template>
  <form
    class="shrink-0 z-10 bg-surface-container-low border-t border-outline p-gutter-sm flex flex-wrap sm:flex-nowrap items-center gap-gutter-sm"
    @submit.prevent="handleSubmit"
  >
    <div
      class="flex-1 min-w-[200px] flex items-center gap-gutter-sm bg-surface-container-lowest border rounded-sm px-gutter-md py-gutter-xs transition-colors"
      :class="isListening ? 'border-secondary' : 'border-outline focus-within:border-primary'"
    >
      <span class="material-symbols-outlined text-primary text-headline-md shrink-0" aria-hidden="true">
        terminal
      </span>
      <input
        v-model="input"
        type="text"
        :placeholder="
          isListening
            ? interimTranscript || 'Escuchando orden por voz...'
            : placeholder || 'Escribe o dicta una orden (correo, archivo, parche, llaves, error)...'
        "
        class="w-full bg-transparent border-0 p-0 font-mono text-mono-md text-on-surface placeholder:text-on-surface-variant focus:ring-0 focus:outline-none"
      />
    </div>

    <!-- Botón de comando de voz -->
    <button
      type="button"
      class="inline-flex items-center justify-center gap-1 px-gutter-sm py-gutter-sm rounded-sm border transition-colors cursor-pointer shrink-0"
      :class="
        isListening
          ? 'bg-secondary text-on-secondary border-secondary animate-voice-ring'
          : isSupported
            ? 'bg-surface-container text-primary border-outline hover:border-secondary hover:text-secondary'
            : 'bg-surface-container text-on-surface-variant border-outline-variant opacity-65'
      "
      :title="
        isListening
          ? 'Detener reconocimiento de voz'
          : isSupported
            ? 'Dictar comando por voz (es-MX)'
            : 'Reconocimiento de voz no soportado en este navegador'
      "
      :aria-label="isListening ? 'Detener voz' : 'Activar comando de voz'"
      @click="emit('toggle-voice')"
    >
      <span class="material-symbols-outlined text-headline-md" aria-hidden="true">
        {{ isListening ? 'mic' : 'mic_none' }}
      </span>
      <span class="hidden md:inline font-label text-label-sm uppercase">
        {{ isListening ? 'Oyendo' : 'Voz' }}
      </span>
    </button>

    <button
      type="submit"
      class="inline-flex items-center justify-center px-gutter-md py-gutter-sm bg-primary text-on-primary rounded-sm border border-primary hover:bg-on-primary-container transition-colors cursor-pointer shrink-0"
    >
      <span class="font-label text-label-lg uppercase">Enviar</span>
    </button>

    <button
      type="button"
      class="inline-flex items-center justify-center px-gutter-md py-gutter-sm bg-surface-container text-primary rounded-sm border border-outline hover:border-error hover:text-error transition-colors cursor-pointer shrink-0"
      :class="{ 'border-secondary text-secondary': busy }"
      @click="handleCancel"
    >
      <span class="font-label text-label-lg uppercase">Cancelar</span>
    </button>
  </form>
</template>
