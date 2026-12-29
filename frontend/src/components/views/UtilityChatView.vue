<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { useBatnetSocket } from '../../composables/useBatnetSocket'
import ApprovalModal from '../ApprovalModal.vue'
import CommandBar from '../CommandBar.vue'
import ChatsPanel from '../panels/ChatsPanel.vue'

const emit = defineEmits<{
  (e: 'toggle-voice'): void
}>()

const {
  state,
  isBusy,
  submitCommand,
  cancelCommand,
  respondApproval,
  createChat,
  selectChat,
  renameChat,
  deleteChat,
  editMessage,
} = useBatnetSocket()

const streamRef = ref<HTMLElement | null>(null)
const editingMsgId = ref<string | null>(null)
const editingContent = ref('')

function startEdit(msgId: string, content: string) {
  editingMsgId.value = msgId
  editingContent.value = content
}

function saveEdit(msgId: string) {
  const clean = editingContent.value.trim()
  if (clean && state.activeChatId) {
    editMessage(state.activeChatId, msgId, clean)
  }
  editingMsgId.value = null
}

function cancelEdit() {
  editingMsgId.value = null
}

watch(
  () => state.messages.map((m) => `${m.id}:${m.content.length}:${m.tools.length}`).join('|'),
  async () => {
    await nextTick()
    if (streamRef.value && !editingMsgId.value) {
      streamRef.value.scrollTop = streamRef.value.scrollHeight
    }
  }
)

function toolIcon(category: string) {
  if (category === 'read_mail') return 'mail'
  if (category === 'write_file' || category === 'edit_file') return 'edit_document'
  if (category === 'read_file') return 'description'
  if (category === 'run_command') return 'terminal'
  if (category === 'git') return 'commit'
  if (category === 'system') return 'monitoring'
  return 'bolt'
}
</script>

<template>
  <main class="relative flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-gutter-sm py-gutter-xs animate-batnet-enter">
    <!-- Barra lateral izquierda: Chats guardados en SQLite -->
    <aside class="lg:col-span-3 min-h-[160px] flex flex-col">
      <ChatsPanel
        :chats="state.chats"
        :active-chat-id="state.activeChatId"
        @create="createChat()"
        @select="selectChat"
        @rename="renameChat"
        @delete="deleteChat"
      />
    </aside>

    <!-- Chat utilitario principal -->
    <section class="lg:col-span-9 min-h-0 flex flex-col max-w-4xl w-full mx-auto gap-gutter-md">
      <div class="shrink-0 flex items-center justify-between border-b border-outline-variant pb-gutter-xs">
        <div class="flex items-center gap-gutter-sm">
          <span class="material-symbols-outlined text-secondary text-headline-md" aria-hidden="true">
            bedtime
          </span>
          <h1 class="font-headline text-headline-md text-on-surface uppercase">
            Modo 💤 Utilitario // Chat SQLite
          </h1>
        </div>
        <span class="font-label text-label-sm text-on-surface-variant tabular-nums">
          {{ state.chats.find((c) => c.id === state.activeChatId)?.title || 'SIN CHAT' }} · 3D OFF
        </span>
      </div>

      <div
        ref="streamRef"
        class="flex-1 min-h-0 overflow-y-auto flex flex-col gap-gutter-md pr-gutter-sm font-mono text-mono-md"
      >
        <p v-if="state.messages.length === 0" class="font-mono text-body-sm text-on-surface-variant py-8 text-center">
          No hay mensajes en este chat todavía. Escribe o dicta una orden abajo.
        </p>

        <template v-for="msg in state.messages" :key="msg.id">
          <article
            v-if="msg.role === 'operator'"
            class="group flex flex-col gap-gutter-xs border-l-2 border-primary pl-gutter-md"
          >
            <header class="flex items-center justify-between">
              <span class="font-label text-label-sm text-primary uppercase">OPERADOR</span>
              <div class="flex items-center gap-gutter-sm">
                <button
                  v-if="editingMsgId !== msg.id"
                  type="button"
                  class="opacity-0 group-hover:opacity-100 text-on-surface-variant hover:text-secondary transition-opacity cursor-pointer inline-flex items-center gap-0.5 font-label text-[10px] uppercase"
                  @click="startEdit(msg.id, msg.content)"
                >
                  <span class="material-symbols-outlined text-[13px]" aria-hidden="true">edit</span>
                  <span>Editar</span>
                </button>
                <span class="font-label text-label-sm text-on-surface-variant tabular-nums">
                  {{ msg.timestamp }}
                </span>
              </div>
            </header>

            <div v-if="editingMsgId === msg.id" class="flex flex-col gap-gutter-xs">
              <textarea
                v-model="editingContent"
                rows="3"
                class="w-full bg-surface-container-lowest border border-primary rounded-sm p-gutter-sm font-mono text-mono-md text-on-surface focus:outline-none"
              />
              <div class="flex justify-end gap-gutter-xs">
                <button
                  type="button"
                  class="px-gutter-sm py-0.5 border border-outline rounded-sm font-label text-label-sm text-on-surface-variant cursor-pointer"
                  @click="cancelEdit"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  class="px-gutter-sm py-0.5 bg-primary text-on-primary rounded-sm font-label text-label-sm uppercase cursor-pointer"
                  @click="saveEdit(msg.id)"
                >
                  Guardar
                </button>
              </div>
            </div>
            <p v-else class="font-mono text-mono-md text-on-surface whitespace-pre-wrap">{{ msg.content }}</p>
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

            <div v-if="msg.tools.length > 0" class="flex flex-wrap items-center gap-gutter-xs">
              <span
                v-for="tool in msg.tools"
                :key="tool.toolCallId"
                class="inline-flex items-center gap-gutter-xs px-gutter-sm py-0.5 bg-surface-container border rounded-sm font-label text-label-sm"
                :class="
                  tool.category === 'write_file' || tool.category === 'edit_file'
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
    </section>
  </main>
</template>
