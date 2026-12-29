<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { ChatSummary } from '../../types/batnet-ws'

const props = defineProps<{
  chats: ChatSummary[]
  activeChatId: string | null
}>()

const emit = defineEmits<{
  (e: 'create'): void
  (e: 'select', chatId: string): void
  (e: 'rename', chatId: string, title: string): void
  (e: 'delete', chatId: string): void
  (e: 'collapse'): void
}>()

const search = ref('')
const editingId = ref<string | null>(null)
const draftTitle = ref('')
const inputRef = ref<HTMLInputElement | null>(null)

const filteredChats = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return props.chats
  return props.chats.filter((c) => c.title.toLowerCase().includes(q))
})

function formatRelative(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000))
  if (diffSec < 60) return 'ahora'
  if (diffSec < 3600) return `hace ${Math.floor(diffSec / 60)}m`
  if (diffSec < 86400) return `hace ${Math.floor(diffSec / 3600)}h`
  return new Date(iso).toLocaleDateString('es-MX', { day: '2-digit', month: 'short' })
}

async function startRename(chat: ChatSummary) {
  editingId.value = chat.id
  draftTitle.value = chat.title
  await nextTick()
  inputRef.value?.focus()
  inputRef.value?.select()
}

function commitRename(chatId: string) {
  const clean = draftTitle.value.trim()
  if (clean) emit('rename', chatId, clean)
  editingId.value = null
}

function cancelRename() {
  editingId.value = null
}
</script>

<template>
  <aside class="h-full bg-surface-container-low border border-outline chamfer-panel p-gutter-sm flex flex-col gap-gutter-sm overflow-hidden">
    <!-- Cabecera -->
    <header class="flex items-center justify-between gap-1 border-b border-outline-variant pb-gutter-xs px-1 shrink-0">
      <div class="flex items-center gap-gutter-xs min-w-0">
        <span class="material-symbols-outlined text-primary text-headline-md shrink-0" aria-hidden="true">
          forum
        </span>
        <h2 class="font-title text-title-sm text-primary uppercase truncate">Chats</h2>
      </div>
      <div class="flex items-center gap-1 shrink-0">
        <button
          type="button"
          class="p-0.5 text-on-surface-variant hover:text-primary cursor-pointer"
          title="Ocultar barra de chats"
          aria-label="Ocultar barra de chats"
          @click="emit('collapse')"
        >
          <span class="material-symbols-outlined text-[16px]" aria-hidden="true">chevron_left</span>
        </button>
      </div>
    </header>

    <!-- Botón Nuevo Chat -->
    <button
      type="button"
      class="shrink-0 w-full inline-flex items-center justify-center gap-1.5 px-gutter-sm py-1.5 bg-surface-container-high border border-primary/60 hover:bg-primary hover:text-on-primary text-primary rounded-sm font-label text-label-sm uppercase cursor-pointer transition-colors"
      @click="emit('create')"
    >
      <span class="material-symbols-outlined text-label-lg" aria-hidden="true">add</span>
      <span>Nuevo chat</span>
    </button>

    <!-- Buscador compacto -->
    <div class="shrink-0 flex items-center gap-1.5 bg-surface-container-lowest border border-outline-variant rounded-sm px-gutter-sm py-1 focus-within:border-primary">
      <span class="material-symbols-outlined text-on-surface-variant text-[15px]" aria-hidden="true">search</span>
      <input
        v-model="search"
        type="text"
        placeholder="Buscar chat..."
        class="w-full bg-transparent border-0 p-0 font-mono text-label-sm text-on-surface placeholder:text-on-surface-variant focus:ring-0 focus:outline-none"
      />
    </div>

    <!-- Lista de sesiones -->
    <ul class="flex-1 min-h-0 overflow-y-auto flex flex-col gap-1 pr-0.5">
      <li
        v-for="chat in filteredChats"
        :key="chat.id"
        class="group bg-surface-container border rounded-sm px-gutter-sm py-2 flex items-center justify-between gap-1 transition-colors cursor-pointer"
        :class="
          activeChatId === chat.id
            ? 'border-primary bg-surface-container-high'
            : 'border-outline-variant hover:border-steel-blue'
        "
        @click="editingId !== chat.id && emit('select', chat.id)"
      >
        <input
          v-if="editingId === chat.id"
          ref="inputRef"
          v-model="draftTitle"
          type="text"
          class="flex-1 min-w-0 bg-surface-container-lowest border border-primary rounded-sm px-1.5 py-0.5 font-mono text-label-sm text-on-surface focus:outline-none"
          @click.stop
          @keydown.enter.prevent="commitRename(chat.id)"
          @keydown.esc.prevent="cancelRename"
          @blur="commitRename(chat.id)"
        />

        <template v-else>
          <div class="flex flex-col min-w-0 flex-1 gap-0.5" @dblclick.stop="startRename(chat)">
            <span
              class="font-body text-[13px] leading-snug truncate"
              :class="activeChatId === chat.id ? 'text-primary font-medium' : 'text-on-surface'"
              :title="chat.title"
            >
              {{ chat.title }}
            </span>
            <span class="font-mono text-[10px] text-on-surface-variant tabular-nums">
              {{ formatRelative(chat.updatedAt) }} · {{ chat.messageCount }} msg
            </span>
          </div>

          <div class="flex items-center gap-0.5 shrink-0 opacity-60 group-hover:opacity-100 transition-opacity">
            <button
              type="button"
              class="p-0.5 text-on-surface-variant hover:text-secondary cursor-pointer"
              title="Renombrar chat"
              aria-label="Renombrar chat"
              @click.stop="startRename(chat)"
            >
              <span class="material-symbols-outlined text-[14px]" aria-hidden="true">edit</span>
            </button>
            <button
              type="button"
              class="p-0.5 text-on-surface-variant hover:text-error cursor-pointer"
              title="Eliminar chat"
              aria-label="Eliminar chat"
              @click.stop="emit('delete', chat.id)"
            >
              <span class="material-symbols-outlined text-[14px]" aria-hidden="true">delete</span>
            </button>
          </div>
        </template>
      </li>

      <li v-if="filteredChats.length === 0" class="font-mono text-label-sm text-on-surface-variant px-2 py-4 text-center">
        {{ search ? 'Sin coincidencias.' : 'Aún no hay chats.' }}
      </li>
    </ul>
  </aside>
</template>
