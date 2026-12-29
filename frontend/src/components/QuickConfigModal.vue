<script setup lang="ts">
import { ref, watch } from 'vue'
import { useBatnetSocket } from '../composables/useBatnetSocket'
import type { McpServerConfig } from '../types/batnet-ws'

const props = defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
}>()

const { state, updateMcpConfig, updateWorkspaceRoot } = useBatnetSocket()

const workspaceDraft = ref('')
const jsonText = ref('')
const jsonStatus = ref<{ text: string; tone: 'ok' | 'warn' | 'err' }>({
  text: 'JSON VÁLIDO',
  tone: 'ok',
})

function syncDrafts() {
  workspaceDraft.value = state.workspaceRoot || ''
  const external: Record<string, McpServerConfig> = {}
  const builtin = new Set(['fs-kernel', 'git-vault', 'web-oracle', 'sec-audit', 'telemetry'])
  for (const node of state.mcpNodes) {
    if (!builtin.has(node.id)) {
      external[node.id] = { ...node.config }
    }
  }
  jsonText.value = JSON.stringify({ mcpServers: external }, null, 2)
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) syncDrafts()
  }
)

watch(
  () => state.mcpValidation,
  (val) => {
    if (!val) return
    jsonStatus.value = { text: val.message, tone: val.valid ? 'warn' : 'err' }
  }
)

function parseMcpJson(): Record<string, McpServerConfig> | null {
  try {
    const parsed = JSON.parse(jsonText.value) as { mcpServers?: Record<string, McpServerConfig> }
    const servers = parsed.mcpServers ?? (parsed as unknown as Record<string, McpServerConfig>)
    if (!servers || typeof servers !== 'object' || Array.isArray(servers)) {
      jsonStatus.value = { text: 'Formato inválido (usa { "mcpServers": { ... } })', tone: 'err' }
      return null
    }
    jsonStatus.value = { text: 'JSON VÁLIDO', tone: 'ok' }
    return servers
  } catch {
    jsonStatus.value = { text: 'ERROR DE SINTAXIS JSON', tone: 'err' }
    return null
  }
}

function addTemplate(kind: 'stdio' | 'sse') {
  const current = parseMcpJson() ?? {}
  const key = kind === 'stdio' ? 'mi-mcp-local' : 'mi-mcp-remoto'
  current[key] =
    kind === 'stdio'
      ? {
          transport: 'stdio',
          command: 'npx',
          args: ['-y', '@modelcontextprotocol/server-filesystem', workspaceDraft.value || '.'],
          timeoutMs: 15000,
          enabled: true,
        }
      : {
          transport: 'sse',
          url: 'https://ejemplo.local/sse',
          timeoutMs: 10000,
          enabled: true,
        }
  jsonText.value = JSON.stringify({ mcpServers: current }, null, 2)
  jsonStatus.value = { text: 'Plantilla añadida — edítala y pulsa Guardar', tone: 'warn' }
}

function saveMcp() {
  const servers = parseMcpJson()
  if (!servers) return
  updateMcpConfig('json', servers)
}

function saveWorkspace() {
  if (!workspaceDraft.value.trim()) return
  updateWorkspaceRoot(workspaceDraft.value.trim())
}
</script>

<template>
  <transition
    enter-active-class="transition duration-150 ease-out"
    enter-from-class="opacity-0"
    enter-to-class="opacity-100"
    leave-active-class="transition duration-150 ease-in"
    leave-from-class="opacity-100"
    leave-to-class="opacity-0"
  >
    <div
      v-if="open"
      class="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 p-gutter-md backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-cfg-title"
      @click.self="emit('close')"
    >
      <div class="bg-surface-container border border-primary/60 chamfer-panel w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        <header class="shrink-0 bg-surface-container-low border-b border-outline px-gutter-lg py-gutter-sm flex items-center justify-between">
          <div class="flex items-center gap-gutter-sm">
            <span class="material-symbols-outlined text-primary text-headline-md" aria-hidden="true">tune</span>
            <h2 id="quick-cfg-title" class="font-title text-title-sm text-primary uppercase">
              Configuración rápida // MCP &amp; Directorio
            </h2>
          </div>
          <button
            type="button"
            class="text-on-surface-variant hover:text-primary cursor-pointer p-1"
            aria-label="Cerrar"
            @click="emit('close')"
          >
            <span class="material-symbols-outlined text-headline-md" aria-hidden="true">close</span>
          </button>
        </header>

        <div class="flex-1 min-h-0 overflow-y-auto p-gutter-lg flex flex-col gap-gutter-lg">
          <!-- 1. Directorio de Trabajo (Escritura) -->
          <section class="flex flex-col gap-gutter-xs">
            <div class="flex items-center justify-between">
              <span class="font-label text-label-lg text-secondary uppercase">Directorio de Trabajo (Escritura)</span>
              <span class="font-label text-label-sm text-tertiary uppercase">Lectura libre segura</span>
            </div>
            <p class="font-body text-body-sm text-on-surface-variant">
              BATNET puede leer archivos en cualquier carpeta (bloqueando <code>.env</code>, <code>.ssh</code> y llaves).
              Solo podrá crear, editar o borrar archivos dentro de esta ruta:
            </p>
            <div class="flex flex-wrap sm:flex-nowrap gap-gutter-xs">
              <input
                v-model="workspaceDraft"
                type="text"
                placeholder="~/Documentos/batnet"
                class="flex-1 min-w-[200px] bg-surface-container-lowest border border-outline rounded-sm px-gutter-md py-gutter-xs font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
              />
              <button
                type="button"
                class="px-gutter-md py-gutter-xs bg-primary text-on-primary border border-primary rounded-sm font-label text-label-sm uppercase cursor-pointer hover:bg-on-primary-container transition-colors"
                @click="saveWorkspace"
              >
                Guardar ruta
              </button>
            </div>
            <p
              v-if="state.workspaceFeedback"
              class="font-label text-label-sm"
              :class="state.workspaceFeedback.valid ? 'text-tertiary' : 'text-error'"
            >
              {{ state.workspaceFeedback.message }}
            </p>
          </section>

          <hr class="border-outline-variant" />

          <!-- 2. Editor JSON de MCP -->
          <section class="flex flex-col gap-gutter-xs">
            <div class="flex flex-wrap items-center justify-between gap-gutter-xs">
              <span class="font-label text-label-lg text-primary uppercase">Editor JSON de Servidores MCP</span>
              <span
                class="font-label text-label-sm uppercase"
                :class="
                  jsonStatus.tone === 'ok'
                    ? 'text-tertiary'
                    : jsonStatus.tone === 'warn'
                      ? 'text-secondary'
                      : 'text-error'
                "
              >
                {{ jsonStatus.text }}
              </span>
            </div>

            <div class="flex flex-wrap items-center gap-gutter-xs">
              <button
                type="button"
                class="px-gutter-sm py-0.5 bg-surface-container-high border border-outline hover:border-primary rounded-sm font-label text-label-sm text-on-surface cursor-pointer"
                @click="addTemplate('stdio')"
              >
                + Añadir stdio
              </button>
              <button
                type="button"
                class="px-gutter-sm py-0.5 bg-surface-container-high border border-outline hover:border-primary rounded-sm font-label text-label-sm text-on-surface cursor-pointer"
                @click="addTemplate('sse')"
              >
                + Añadir SSE
              </button>
              <span class="font-label text-label-sm text-on-surface-variant ml-auto">
                Archivo: <code>backend/mcp/mcp_servers.json</code>
              </span>
            </div>

            <textarea
              v-model="jsonText"
              rows="12"
              spellcheck="false"
              class="w-full bg-surface-container-lowest border border-outline rounded-sm p-gutter-md font-mono text-body-sm text-primary focus:border-primary focus:outline-none leading-relaxed"
            />

            <div class="flex items-center justify-end gap-gutter-xs pt-gutter-xs">
              <button
                type="button"
                class="px-gutter-md py-gutter-xs bg-surface-container text-primary border border-outline hover:border-primary rounded-sm font-label text-label-sm uppercase cursor-pointer"
                @click="parseMcpJson"
              >
                Validar JSON
              </button>
              <button
                type="button"
                class="px-gutter-md py-gutter-xs bg-secondary text-on-secondary border border-secondary hover:bg-amber-pulse rounded-sm font-label text-label-lg uppercase cursor-pointer"
                @click="saveMcp"
              >
                Guardar y Aplicar MCP
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  </transition>
</template>
