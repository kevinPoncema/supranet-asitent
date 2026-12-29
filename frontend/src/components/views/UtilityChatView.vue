<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { useBatnetSocket } from '../../composables/useBatnetSocket'
import ApprovalModal from '../ApprovalModal.vue'
import CommandBar from '../CommandBar.vue'

const emit = defineEmits<{
  (e: 'toggle-voice'): void
}>()

const { state, isBusy, submitCommand, cancelCommand, respondApproval } = useBatnetSocket()
const streamRef = ref<HTMLElement | null>(null)

watch(
  () => state.messages.map((m) => `${m.id}:${m.content.length}:${m.tools.length}`).join('|'),
  async () => {
    await nextTick()
    if (streamRef.value) {
      streamRef.value.scrollTop = streamRef.value.scrollHeight
    }
  }
)

function toolIcon(category: string) {
  if (category === 'read_mail') return 'mail'
  if (category === 'write_file') return 'edit_document'
  if (category === 'read_file') return 'description'
  return 'bolt'
}
</script>

<template>
  <main class="relative flex-1 min-h-0 flex flex-col max-w-3xl w-full mx-auto py-gutter-md gap-gutter-md animate-batnet-enter">
    <div class="shrink-0 flex items-center justify-between border-b border-outline-variant pb-gutter-sm">
      <div class="flex items-center gap-gutter-sm">
        <span class="material-symbols-outlined text-secondary text-headline-md" aria-hidden="true">
          bedtime
        </span>
        <h1 class="font-headline text-headline-md text-on-surface uppercase">
          Modo 💤 Utilitario // Bajo Consumo
        </h1>
      </div>
      <span class="font-label text-label-sm text-on-surface-variant tabular-nums">
        {{ state.sessionId }} · SIN RENDER 3D
      </span>
    </div>

    <!-- Flujo de conversación monoespaciada -->
    <div
      ref="streamRef"
      class="flex-1 min-h-0 overflow-y-auto flex flex-col gap-gutter-lg pr-gutter-sm font-mono text-mono-md"
    >
      <template v-for="msg in state.messages" :key="msg.id">
        <article
          v-if="msg.role === 'operator'"
          class="flex flex-col gap-gutter-xs border-l-2 border-primary pl-gutter-md"
        >
          <header class="flex items-center justify-between">
            <span class="font-label text-label-sm text-primary uppercase">OPERADOR</span>
            <span class="font-label text-label-sm text-on-surface-variant tabular-nums">
              {{ msg.timestamp }}
            </span>
          </header>
          <p class="font-mono text-mono-md text-on-surface whitespace-pre-wrap">{{ msg.content }}</p>
        </article>

        <article
          v-else
          class="flex flex-col gap-gutter-sm bg-surface-container-low border border-outline-variant rounded-sm p-gutter-md"
        >
          <header class="flex items-center justify-between">
            <span class="font-label text-label-sm text-secondary uppercase">BATNET // CORE</span>
            <span class="font-label text-label-sm text-tertiary tabular-nums">
              <template v-if="msg.usage">
                {{ msg.usage.promptTokens + msg.usage.completionTokens }} tok · {{ (msg.usage.latencyMs / 1000).toFixed(1) }} s
              </template>
              <template v-else-if="msg.streaming">STREAMING...</template>
              <template v-else>{{ msg.timestamp }}</template>
            </span>
          </header>

          <!-- Chips discretos de herramientas ejecutadas -->
          <div v-if="msg.tools.length > 0" class="flex flex-wrap items-center gap-gutter-xs">
            <span
              v-for="tool in msg.tools"
              :key="tool.toolCallId"
              class="inline-flex items-center gap-gutter-xs px-gutter-sm py-0.5 bg-surface-container border rounded-sm font-label text-label-sm"
              :class="
                tool.category === 'write_file'
                  ? 'border-secondary-container text-secondary'
                  : tool.status === 'error'
                    ? 'border-error text-error'
                    : 'border-outline text-primary'
              "
            >
              <span class="material-symbols-outlined text-label-lg" aria-hidden="true">
                {{ toolIcon(tool.category) }}
              </span>
              <span>{{ tool.mcpServer }}: {{ tool.toolName }}</span>
            </span>
          </div>

          <p class="font-mono text-mono-md text-on-surface whitespace-pre-wrap">
            {{ msg.content }}<span
              v-if="msg.streaming"
              class="inline-block w-2 h-4 bg-primary align-middle ml-1 animate-pulse"
              aria-hidden="true"
            />
          </p>
        </article>
      </template>
    </div>

    <CommandBar
      placeholder="Escribe o dicta una orden para BATNET..."
      :busy="isBusy"
      @submit="(p) => submitCommand(p, 'utility')"
      @cancel="cancelCommand"
      @toggle-voice="emit('toggle-voice')"
    />

    <ApprovalModal
      :approval="state.pendingApproval"
      @respond="(d) => respondApproval(d)"
    />
  </main>
</template>
