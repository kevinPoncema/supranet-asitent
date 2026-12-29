<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useBatnetSocket } from '../../composables/useBatnetSocket'
import ApprovalModal from '../ApprovalModal.vue'
import CommandBar from '../CommandBar.vue'
import MarkdownMessage from '../MarkdownMessage.vue'
import NeuralCorePip from '../NeuralCorePip.vue'
import ChatsPanel from '../panels/ChatsPanel.vue'

defineProps<{
  /** Si true, el render 3D (Hero / PiP) está activo (Modo Aura). Si false, 100% sin 3D (Modo Estándar). */
  show3d: boolean
}>()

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

const sidebarOpen = ref(true)
const mobileDrawerOpen = ref(false)
const streamRef = ref<HTMLElement | null>(null)
const editingMsgId = ref<string | null>(null)
const editingContent = ref('')
const reasoningOpen = ref(false)

const isEmptyChat = computed(() => state.messages.length === 0)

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

function handleSelectChat(chatId: string) {
  selectChat(chatId)
  mobileDrawerOpen.value = false
}

function handleCreateChat() {
  createChat()
  mobileDrawerOpen.value = false
}

function toolIcon(category: string) {
  if (category === 'write_file' || category === 'edit_file') return 'edit_document'
  if (category === 'read_file') return 'description'
  if (category === 'run_command') return 'terminal'
  if (category === 'git') return 'commit'
  if (category === 'system') return 'monitoring'
  if (category === 'web') return 'public'
  if (category === 'memory') return 'bookmark'
  return 'bolt'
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
</script>

<template>
  <main class="relative flex-1 min-h-0 flex gap-gutter-sm overflow-hidden animate-batnet-enter">
    <!-- Botón flotante para reabrir Chats en escritorio si está colapsada -->
    <button
      v-if="!sidebarOpen"
      type="button"
      class="hidden lg:inline-flex items-center gap-1 self-start mt-1 px-gutter-xs py-1 bg-surface-container-low border border-outline hover:border-primary chamfer-sm text-primary font-label text-label-sm uppercase cursor-pointer shrink-0"
      title="Mostrar historial de chats"
      @click="sidebarOpen = true"
    >
      <span class="material-symbols-outlined text-[16px]" aria-hidden="true">forum</span>
    </button>

    <!-- Columna izquierda: Historial de chats (~260px, altura completa, colapsable) -->
    <div v-if="sidebarOpen" class="hidden lg:flex w-[260px] shrink-0 min-h-0 flex-col">
      <ChatsPanel
        :chats="state.chats"
        :active-chat-id="state.activeChatId"
        @create="handleCreateChat"
        @select="handleSelectChat"
        @rename="renameChat"
        @delete="deleteChat"
        @collapse="sidebarOpen = false"
      />
    </div>

    <!-- Drawer móvil de chats -->
    <div
      v-if="mobileDrawerOpen"
      class="lg:hidden fixed inset-0 z-40 bg-surface/80 flex"
      @click.self="mobileDrawerOpen = false"
    >
      <div class="w-[270px] h-full p-2 bg-surface">
        <ChatsPanel
          :chats="state.chats"
          :active-chat-id="state.activeChatId"
          @create="handleCreateChat"
          @select="handleSelectChat"
          @rename="renameChat"
          @delete="deleteChat"
          @collapse="mobileDrawerOpen = false"
        />
      </div>
    </div>

    <!-- Área principal: conversación completa + 3D adaptativo (Hero → PiP) -->
    <section class="relative flex-1 min-w-0 min-h-0 bg-surface-container-lowest border border-outline chamfer-panel flex flex-col overflow-hidden">
      <!-- Botón móvil para abrir drawer de chats -->
      <button
        type="button"
        class="lg:hidden absolute top-2 left-2 z-20 inline-flex items-center gap-1 px-gutter-sm py-1 bg-surface-container-low/95 border border-outline chamfer-sm text-primary font-label text-label-sm uppercase cursor-pointer"
        @click="mobileDrawerOpen = true"
      >
        <span class="material-symbols-outlined text-[16px]" aria-hidden="true">menu</span>
        <span>Chats</span>
      </button>

      <!-- Zona de conversación / Hero 3D -->
      <div class="relative flex-1 min-h-0 flex flex-col overflow-hidden">
        <!-- Escena 3D adaptativa (SOLO en Modo Aura; completamente desmontada en Modo Estándar) -->
        <NeuralCorePip
          v-if="show3d"
          :visual-state="state.visualState"
          :state-label="state.stateLabel"
          :target-node-id="state.targetNodeId"
          :hero="isEmptyChat"
        />

        <!-- Estado vacío cuando 3D está apagado (Modo Estándar) -->
        <div
          v-if="isEmptyChat && !show3d"
          class="flex-1 flex flex-col items-center justify-center gap-2 p-gutter-lg text-center"
        >
          <span class="material-symbols-outlined text-primary text-[40px]" aria-hidden="true">neurology</span>
          <h2 class="font-headline text-headline-lg text-primary">BATNET listo para ayudarte</h2>
          <p class="font-body text-body-md text-on-surface-variant max-w-md">
            Escribe o dicta una orden para empezar. Los resultados aparecerán aquí en formato legible con trazabilidad de herramientas.
          </p>
        </div>

        <!-- Flujo completo de mensajes en Markdown legible -->
        <div
          v-if="!isEmptyChat"
          ref="streamRef"
          class="flex-1 min-h-0 overflow-y-auto px-gutter-md sm:px-gutter-xl py-gutter-lg"
        >
          <div class="max-w-4xl mx-auto flex flex-col gap-gutter-lg pb-8">
            <template v-for="msg in state.messages" :key="msg.id">
              <!-- Mensaje del operador -->
              <article
                v-if="msg.role === 'operator'"
                class="group flex flex-col gap-1.5 border-l-2 border-primary pl-gutter-md ml-auto w-full max-w-2xl bg-surface-container-low/60 py-gutter-sm pr-gutter-md rounded-r-sm"
              >
                <header class="flex items-center justify-between gap-2">
                  <span class="font-label text-[11px] text-primary uppercase">TÚ</span>
                  <div class="flex items-center gap-2">
                    <button
                      v-if="editingMsgId !== msg.id"
                      type="button"
                      class="opacity-0 group-hover:opacity-100 text-on-surface-variant hover:text-secondary transition-opacity cursor-pointer inline-flex items-center gap-0.5 font-label text-[10px] uppercase"
                      @click="startEdit(msg.id, msg.content)"
                    >
                      <span class="material-symbols-outlined text-[13px]" aria-hidden="true">edit</span>
                      <span>Editar</span>
                    </button>
                    <span class="font-mono text-[10px] text-on-surface-variant tabular-nums">
                      {{ msg.timestamp }}
                    </span>
                  </div>
                </header>

                <div v-if="editingMsgId === msg.id" class="flex flex-col gap-1.5">
                  <textarea
                    v-model="editingContent"
                    rows="3"
                    class="w-full bg-surface-container-lowest border border-primary rounded-sm p-gutter-sm font-body text-[14px] text-on-surface focus:outline-none"
                  />
                  <div class="flex justify-end gap-1.5">
                    <button
                      type="button"
                      class="px-gutter-sm py-0.5 border border-outline rounded-sm font-label text-label-sm text-on-surface-variant cursor-pointer"
                      @click="editingMsgId = null"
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
                <p v-else class="font-body text-[14px] leading-relaxed text-on-surface whitespace-pre-wrap break-words">
                  {{ msg.content }}
                </p>
              </article>

              <!-- Respuesta del asistente con Markdown real + chips discretos de tools -->
              <article
                v-else
                class="flex flex-col gap-gutter-sm bg-surface-container-low border border-outline-variant rounded-sm p-gutter-md sm:p-gutter-lg"
              >
                <header class="flex items-center justify-between gap-2 border-b border-outline-variant/60 pb-1.5">
                  <span class="font-label text-label-sm text-secondary uppercase tracking-wider">
                    BATNET
                  </span>
                  <span class="font-mono text-[11px] text-tertiary tabular-nums">
                    <template v-if="msg.usage">
                      {{ msg.usage.promptTokens + msg.usage.completionTokens }} tok · {{ (msg.usage.latencyMs / 1000).toFixed(1) }} s
                    </template>
                    <template v-else-if="msg.streaming">escribiendo...</template>
                    <template v-else>{{ msg.timestamp }}</template>
                  </span>
                </header>

                <!-- Trazabilidad discreta de herramientas ejecutadas -->
                <div v-if="msg.tools.length > 0" class="flex flex-wrap items-center gap-1.5">
                  <span
                    v-for="tool in msg.tools"
                    :key="tool.toolCallId"
                    class="inline-flex items-center gap-1 px-2 py-0.5 bg-surface-container border rounded-sm font-mono text-[11px]"
                    :class="
                      tool.category === 'write_file' || tool.category === 'edit_file'
                        ? 'border-secondary/60 text-secondary'
                        : tool.status === 'error'
                          ? 'border-error text-error'
                          : 'border-outline text-primary'
                    "
                    :title="tool.summary"
                  >
                    <span class="material-symbols-outlined text-[13px]" aria-hidden="true">
                      {{ toolIcon(tool.category) }}
                    </span>
                    <span>{{ tool.mcpServer }}.{{ tool.toolName }}</span>
                  </span>
                </div>

                <!-- Contenido Markdown sanitizado con bloques de código y botón Copiar -->
                <MarkdownMessage :content="msg.content" :streaming="msg.streaming" />
              </article>
            </template>

            <!-- Acordeón opcional de razonamiento en vivo -->
            <div
              v-if="state.visualState === 'reasoning' && state.reasoningChunk"
              class="bg-surface-container border border-outline-variant rounded-sm overflow-hidden"
            >
              <button
                type="button"
                class="w-full flex items-center justify-between px-gutter-md py-1.5 font-label text-label-sm text-on-surface-variant hover:text-primary cursor-pointer"
                @click="reasoningOpen = !reasoningOpen"
              >
                <span class="inline-flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
                  <span>Razonando ({{ state.reasoningTokens }} tok · {{ (state.reasoningElapsedMs / 1000).toFixed(1) }} s)</span>
                </span>
                <span class="material-symbols-outlined text-[15px]" aria-hidden="true">
                  {{ reasoningOpen ? 'expand_less' : 'expand_more' }}
                </span>
              </button>
              <p
                v-if="reasoningOpen"
                class="px-gutter-md pb-gutter-sm font-mono text-[12px] text-on-surface-variant whitespace-pre-wrap break-words"
              >
                {{ state.reasoningChunk }}
              </p>
            </div>
          </div>
        </div>

        <!-- Modal táctico de aprobación humana (siempre por encima del PiP) -->
        <ApprovalModal
          :approval="state.pendingApproval"
          @respond="(d) => respondApproval(d)"
        />
      </div>

      <!-- Barra de entrada fija en la parte inferior -->
      <CommandBar
        :busy="isBusy"
        @submit="(p) => submitCommand(p, 'tactical')"
        @cancel="cancelCommand"
        @toggle-voice="emit('toggle-voice')"
      />
    </section>
  </main>
</template>
