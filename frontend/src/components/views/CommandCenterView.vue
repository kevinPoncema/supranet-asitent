<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useBatnetSocket } from '../../composables/useBatnetSocket'
import type { McpServerConfig } from '../../types/batnet-ws'

defineProps<{
  insideAura?: boolean
}>()

const {
  state,
  healthyMcpCount,
  updateMcpConfig,
  selectModel,
  refreshOllamaModels,
  refreshBilling,
  updateWorkspaceRoot,
} = useBatnetSocket()

const activeTab = ref<'mcp' | 'models' | 'billing'>('mcp')
const mcpMode = ref<'json' | 'simple'>('json')
const modelFilter = ref('')
const workspaceDraft = ref('')

const simpleDraft = ref<Record<string, McpServerConfig>>({})
const jsonEditorText = ref('')
const jsonStatus = ref<{ text: string; tone: 'ok' | 'warn' | 'err' }>({
  text: 'JSON VÁLIDO',
  tone: 'ok',
})

const openRouterModels = computed(() => {
  const q = modelFilter.value.trim().toLowerCase()
  return state.models
    .filter((m) => m.providerId !== 'ollama' && !m.isLocal)
    .filter((m) => !q || m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q))
})

const ollamaModels = computed(() =>
  state.ollama.models.length > 0
    ? state.ollama.models
    : state.models.filter((m) => m.providerId === 'ollama' || m.isLocal)
)

function syncDraftFromStore() {
  const builtin = new Set(['fs-kernel', 'git-vault', 'web-oracle', 'sec-audit', 'telemetry'])
  const map: Record<string, McpServerConfig> = {}
  for (const node of state.mcpNodes) {
    if (!builtin.has(node.id)) {
      map[node.id] = { ...node.config }
    }
  }
  simpleDraft.value = map
  jsonEditorText.value = JSON.stringify({ mcpServers: map }, null, 2)
}

watch(() => state.mcpNodes, syncDraftFromStore, { immediate: true, deep: true })
watch(
  () => state.workspaceRoot,
  (val) => {
    if (val) workspaceDraft.value = val
  },
  { immediate: true }
)

watch(
  () => state.mcpValidation,
  (val) => {
    if (!val) return
    jsonStatus.value = {
      text: val.message,
      tone: val.valid ? 'warn' : 'err',
    }
  }
)

function validateJson(): Record<string, McpServerConfig> | null {
  try {
    const parsed = JSON.parse(jsonEditorText.value) as { mcpServers?: Record<string, McpServerConfig> }
    const servers = parsed.mcpServers ?? (parsed as unknown as Record<string, McpServerConfig>)
    if (!servers || typeof servers !== 'object' || Array.isArray(servers)) {
      jsonStatus.value = { text: 'Estructura inválida (usa mcpServers)', tone: 'err' }
      return null
    }
    jsonStatus.value = { text: 'JSON VÁLIDO', tone: 'ok' }
    return servers
  } catch {
    jsonStatus.value = { text: 'ERROR DE SINTAXIS JSON', tone: 'err' }
    return null
  }
}

function addMcpTemplate(kind: 'stdio' | 'sse') {
  const current = validateJson() ?? {}
  const id = kind === 'stdio' ? 'mi-mcp-local' : 'mi-mcp-remoto'
  current[id] =
    kind === 'stdio'
      ? {
          transport: 'stdio',
          command: 'npx',
          args: ['-y', '@modelcontextprotocol/server-filesystem', state.workspaceRoot || '.'],
          timeoutMs: 15000,
          enabled: true,
        }
      : {
          transport: 'sse',
          url: 'https://ejemplo.local/sse',
          timeoutMs: 10000,
          enabled: true,
        }
  jsonEditorText.value = JSON.stringify({ mcpServers: current }, null, 2)
  jsonStatus.value = { text: 'Plantilla añadida', tone: 'warn' }
}

function applyJson() {
  const servers = validateJson()
  if (!servers) return
  updateMcpConfig('json', servers)
}

function applySimple() {
  updateMcpConfig('simple', simpleDraft.value)
}

function saveWorkspace() {
  if (!workspaceDraft.value.trim()) return
  updateWorkspaceRoot(workspaceDraft.value.trim())
}

function fmtUsd(val: number | null | undefined, digits = 2): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—'
  return `$${val.toFixed(digits)}`
}

const maxDailyAmount = computed(() => {
  const values = state.billing.dailyUsd.map((d) => d.amount)
  return Math.max(0.01, ...values)
})
</script>

<template>
  <main class="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-gutter-sm animate-batnet-enter">
    <!-- Panel izquierdo: Directorio de trabajo (Escritura) + resumen real -->
    <section
      class="lg:col-span-5 min-h-0 bg-surface-container-lowest border border-outline chamfer-panel p-gutter-md flex flex-col gap-gutter-md overflow-y-auto"
    >
      <header class="flex items-center justify-between border-b border-outline-variant pb-gutter-xs">
        <div class="flex items-center gap-gutter-xs">
          <span class="material-symbols-outlined text-primary text-headline-md" aria-hidden="true">dns</span>
          <h1 class="font-title text-title-sm text-primary uppercase">Centro de Mando</h1>
        </div>
        <span class="font-label text-label-sm text-tertiary uppercase">
          {{ state.transportMode === 'mock' ? 'SIMULADO' : 'EN VIVO' }}
        </span>
      </header>

      <!-- Directorio de trabajo (Escritura) con lectura libre -->
      <div class="bg-surface-container border border-outline-variant rounded-sm p-gutter-md flex flex-col gap-gutter-xs">
        <div class="flex items-center justify-between">
          <span class="font-label text-label-sm text-secondary uppercase">Directorio de Escritura</span>
          <span class="font-label text-label-sm text-tertiary uppercase">Lectura libre</span>
        </div>
        <p class="font-body text-body-sm text-on-surface-variant">
          Puede leer cualquier carpeta (bloqueando secretos). Solo escribe/edita/borra dentro de esta ruta:
        </p>
        <div class="flex gap-gutter-xs pt-1">
          <input
            v-model="workspaceDraft"
            type="text"
            placeholder="~/Documentos"
            class="flex-1 min-w-0 bg-surface-container-lowest border border-outline rounded-sm px-gutter-sm py-gutter-xs font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
          />
          <button
            type="button"
            class="px-gutter-sm py-gutter-xs bg-primary text-on-primary rounded-sm font-label text-label-sm uppercase cursor-pointer shrink-0"
            @click="saveWorkspace"
          >
            Fijar
          </button>
        </div>
        <p
          v-if="state.workspaceFeedback"
          class="font-label text-label-sm"
          :class="state.workspaceFeedback.valid ? 'text-tertiary' : 'text-error'"
        >
          {{ state.workspaceFeedback.message }}
        </p>
      </div>

      <div class="grid grid-cols-2 gap-gutter-sm">
        <div class="bg-surface-container border border-outline-variant rounded-sm p-gutter-md flex flex-col gap-gutter-xs">
          <span class="font-label text-label-sm text-on-surface-variant uppercase">Nodos MCP</span>
          <span class="font-headline text-headline-lg text-tertiary tabular-nums">
            {{ healthyMcpCount }}/{{ state.mcpNodes.length }}
          </span>
        </div>

        <div class="bg-surface-container border border-outline-variant rounded-sm p-gutter-md flex flex-col gap-gutter-xs">
          <span class="font-label text-label-sm text-on-surface-variant uppercase">Saldo OpenRouter</span>
          <span class="font-headline text-headline-lg text-secondary tabular-nums">
            {{ fmtUsd(state.billing.balanceUsd) }}
          </span>
        </div>
      </div>

      <!-- Lista real de nodos -->
      <div class="flex flex-col gap-gutter-xs">
        <span class="font-label text-label-sm text-on-surface-variant uppercase">Enlaces MCP registrados</span>
        <div
          v-for="node in state.mcpNodes"
          :key="node.id"
          class="flex items-center justify-between bg-surface-container border border-outline-variant rounded-sm px-gutter-sm py-gutter-xs"
        >
          <div class="flex items-center gap-gutter-xs min-w-0">
            <span
              class="w-2 h-2 rounded-full shrink-0"
              :class="
                node.status === 'protected'
                  ? 'bg-secondary'
                  : node.status === 'offline'
                    ? 'bg-outline'
                    : node.status === 'degraded'
                      ? 'bg-alert-critical'
                      : 'bg-tertiary'
              "
            />
            <span class="font-label text-label-md text-on-surface truncate">{{ node.id }}</span>
          </div>
          <span class="font-label text-label-sm text-on-surface-variant uppercase">
            {{ node.status }} · {{ node.transport }}
          </span>
        </div>
      </div>
    </section>

    <!-- Panel derecho: Pestañas MCP / Modelos IA / Facturación -->
    <aside
      class="lg:col-span-7 min-h-0 bg-surface-container-low border border-outline chamfer-panel flex flex-col overflow-hidden"
    >
      <nav
        class="shrink-0 bg-surface-container border-b border-outline px-gutter-md pt-gutter-sm flex items-center gap-gutter-xs"
        role="tablist"
        aria-label="Secciones de configuración"
      >
        <button
          type="button"
          class="px-gutter-md py-gutter-sm border-b-2 font-label text-label-lg uppercase cursor-pointer transition-colors"
          :class="activeTab === 'mcp' ? 'border-primary text-primary' : 'border-transparent text-on-surface-variant hover:text-on-surface'"
          @click="activeTab = 'mcp'"
        >
          Editor MCP
        </button>
        <button
          type="button"
          class="px-gutter-md py-gutter-sm border-b-2 font-label text-label-lg uppercase cursor-pointer transition-colors"
          :class="activeTab === 'models' ? 'border-primary text-primary' : 'border-transparent text-on-surface-variant hover:text-on-surface'"
          @click="activeTab = 'models'"
        >
          Modelos IA
        </button>
        <button
          type="button"
          class="px-gutter-md py-gutter-sm border-b-2 font-label text-label-lg uppercase cursor-pointer transition-colors"
          :class="activeTab === 'billing' ? 'border-primary text-primary' : 'border-transparent text-on-surface-variant hover:text-on-surface'"
          @click="activeTab = 'billing'"
        >
          Facturación
        </button>
      </nav>

      <div class="flex-1 min-h-0 overflow-y-auto p-gutter-md flex flex-col gap-gutter-md">
        <!-- TAB 1: EDITOR MCP (JSON visible por defecto) -->
        <section v-if="activeTab === 'mcp'" class="flex flex-col gap-gutter-sm">
          <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 class="font-headline text-headline-md text-on-surface">Servidores MCP externos</h2>
              <p class="font-body text-body-sm text-on-surface-variant">
                Edita el JSON directamente y aplica en caliente al agente Strands.
              </p>
            </div>
            <div class="flex items-center bg-surface-container-lowest border border-outline rounded-sm p-0.5">
              <button
                type="button"
                class="px-gutter-sm py-gutter-xs rounded-sm font-label text-label-sm uppercase cursor-pointer"
                :class="mcpMode === 'json' ? 'bg-primary text-on-primary' : 'text-on-surface hover:text-primary'"
                @click="mcpMode = 'json'"
              >
                JSON
              </button>
              <button
                type="button"
                class="px-gutter-sm py-gutter-xs rounded-sm font-label text-label-sm uppercase cursor-pointer"
                :class="mcpMode === 'simple' ? 'bg-primary text-on-primary' : 'text-on-surface hover:text-primary'"
                @click="mcpMode = 'simple'"
              >
                Simple
              </button>
            </div>
          </div>

          <div v-if="mcpMode === 'json'" class="flex flex-col gap-gutter-sm">
            <div class="flex flex-wrap items-center justify-between gap-gutter-xs bg-surface-container px-gutter-sm py-gutter-xs border border-outline rounded-sm">
              <div class="flex items-center gap-gutter-xs">
                <span class="font-label text-label-sm text-primary uppercase">mcp_servers.json</span>
                <button
                  type="button"
                  class="px-gutter-xs py-0.5 border border-outline hover:border-primary rounded-sm font-label text-label-sm text-on-surface cursor-pointer"
                  @click="addMcpTemplate('stdio')"
                >
                  + stdio
                </button>
                <button
                  type="button"
                  class="px-gutter-xs py-0.5 border border-outline hover:border-primary rounded-sm font-label text-label-sm text-on-surface cursor-pointer"
                  @click="addMcpTemplate('sse')"
                >
                  + sse
                </button>
              </div>
              <span
                class="font-label text-label-sm uppercase"
                :class="jsonStatus.tone === 'ok' ? 'text-tertiary' : jsonStatus.tone === 'warn' ? 'text-secondary' : 'text-error'"
              >
                {{ jsonStatus.text }}
              </span>
            </div>

            <textarea
              v-model="jsonEditorText"
              rows="14"
              spellcheck="false"
              class="w-full bg-surface-container-lowest border border-outline rounded-sm p-gutter-md font-mono text-body-sm text-primary focus:border-primary focus:outline-none leading-relaxed"
            />

            <div class="flex items-center justify-end gap-gutter-sm">
              <button
                type="button"
                class="px-gutter-md py-gutter-xs bg-surface-container text-primary border border-outline hover:border-primary rounded-sm font-label text-label-sm uppercase cursor-pointer"
                @click="validateJson"
              >
                Validar JSON
              </button>
              <button
                type="button"
                class="px-gutter-md py-gutter-xs bg-secondary text-on-secondary border border-secondary hover:bg-amber-pulse rounded-sm font-label text-label-lg uppercase cursor-pointer"
                @click="applyJson"
              >
                Aplicar al Núcleo
              </button>
            </div>
          </div>

          <div v-else class="flex flex-col gap-gutter-sm">
            <p v-if="Object.keys(simpleDraft).length === 0" class="font-mono text-body-sm text-on-surface-variant p-gutter-md border border-outline-variant rounded-sm">
              No hay servidores MCP externos configurados aún. Cambia a la pestaña <strong>JSON</strong> y pulsa <code>+ stdio</code> o <code>+ sse</code>.
            </p>
            <article
              v-for="(cfg, id) in simpleDraft"
              :key="id"
              class="bg-surface-container border border-outline-variant rounded-sm p-gutter-md flex flex-col gap-gutter-sm"
            >
              <div class="flex items-center justify-between">
                <span class="font-label text-label-lg text-primary">{{ id }}</span>
                <label class="inline-flex items-center gap-1 font-label text-label-sm text-on-surface">
                  <input v-model="cfg.enabled" type="checkbox" class="accent-primary" />
                  <span>Activo</span>
                </label>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                <label v-if="cfg.transport === 'stdio'" class="flex flex-col gap-gutter-xs">
                  <span class="font-label text-label-sm text-on-surface-variant uppercase">Comando</span>
                  <input
                    v-model="cfg.command"
                    type="text"
                    class="bg-surface-container-lowest border border-outline rounded-sm px-gutter-sm py-gutter-xs font-mono text-body-sm text-on-surface"
                  />
                </label>
                <label v-else class="flex flex-col gap-gutter-xs">
                  <span class="font-label text-label-sm text-on-surface-variant uppercase">URL</span>
                  <input
                    v-model="cfg.url"
                    type="text"
                    class="bg-surface-container-lowest border border-outline rounded-sm px-gutter-sm py-gutter-xs font-mono text-body-sm text-on-surface"
                  />
                </label>
                <label class="flex flex-col gap-gutter-xs">
                  <span class="font-label text-label-sm text-on-surface-variant uppercase">Timeout (ms)</span>
                  <input
                    v-model.number="cfg.timeoutMs"
                    type="number"
                    class="bg-surface-container-lowest border border-outline rounded-sm px-gutter-sm py-gutter-xs font-mono text-body-sm text-on-surface tabular-nums"
                  />
                </label>
              </div>
            </article>
            <div v-if="Object.keys(simpleDraft).length > 0" class="flex justify-end">
              <button
                type="button"
                class="px-gutter-md py-gutter-xs bg-secondary text-on-secondary border border-secondary rounded-sm font-label text-label-lg uppercase cursor-pointer"
                @click="applySimple"
              >
                Aplicar al Núcleo
              </button>
            </div>
          </div>
        </section>

        <!-- TAB 2: MODELOS IA (datos reales de OpenRouter + sección minimalista de Ollama) -->
        <section v-else-if="activeTab === 'models'" class="flex flex-col gap-gutter-md">
          <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 class="font-headline text-headline-md text-on-surface">Modelos IA</h2>
              <p class="font-body text-body-sm text-on-surface-variant">
                Catálogo en vivo desde <strong>OpenRouter</strong> y <strong>Ollama</strong> local.
              </p>
            </div>
            <button
              type="button"
              class="inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-sm border border-outline text-primary hover:border-primary font-label text-label-sm uppercase cursor-pointer"
              @click="refreshOllamaModels"
            >
              <span class="material-symbols-outlined text-label-lg" aria-hidden="true">refresh</span>
              <span>Actualizar</span>
            </button>
          </div>

          <!-- OpenRouter -->
          <div class="flex flex-col gap-gutter-xs">
            <div class="flex items-center justify-between gap-gutter-sm">
              <span class="font-label text-label-sm text-on-surface-variant uppercase">
                OpenRouter // {{ openRouterModels.length }} modelos
              </span>
              <input
                v-model="modelFilter"
                type="text"
                placeholder="Filtrar modelo..."
                class="w-48 bg-surface-container-lowest border border-outline-variant rounded-sm px-gutter-sm py-0.5 font-mono text-label-sm text-on-surface focus:border-primary focus:outline-none"
              />
            </div>

            <div v-if="openRouterModels.length > 0" class="flex flex-col gap-gutter-xs max-h-64 overflow-y-auto pr-1">
              <button
                v-for="model in openRouterModels"
                :key="model.id"
                type="button"
                class="w-full text-left bg-surface-container rounded-sm px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm cursor-pointer transition-colors"
                :class="
                  state.activeModelId === model.id
                    ? 'border-2 border-primary'
                    : 'border border-outline-variant hover:border-steel-blue'
                "
                @click="selectModel(model.id)"
              >
                <div class="min-w-0">
                  <div class="font-label text-label-md truncate" :class="state.activeModelId === model.id ? 'text-primary' : 'text-on-surface'">
                    {{ model.name }}
                  </div>
                  <div class="font-mono text-label-sm text-on-surface-variant truncate">
                    {{ model.id }} · ctx {{ model.contextWindow }}
                  </div>
                </div>
                <div class="shrink-0 text-right font-label text-label-sm tabular-nums">
                  <div class="text-secondary">
                    {{ model.pricePerMillionUsd !== null ? `$${model.pricePerMillionUsd.toFixed(2)}/1M` : '—' }}
                  </div>
                  <div v-if="state.activeModelId === model.id" class="text-primary">ACTIVO</div>
                </div>
              </button>
            </div>
            <p v-else class="font-mono text-label-sm text-on-surface-variant">
              No se pudieron cargar modelos desde OpenRouter. Pulsa <strong>Actualizar</strong>.
            </p>
          </div>

          <!-- Ollama (sección minimalista) -->
          <div class="pt-gutter-sm border-t border-outline-variant flex flex-col gap-gutter-xs">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-gutter-xs">
                <span class="w-2 h-2 rounded-full" :class="state.ollama.available ? 'bg-tertiary' : 'bg-outline'" />
                <span class="font-label text-label-sm text-on-surface uppercase">Ollama // Local</span>
                <span class="font-label text-label-sm uppercase" :class="state.ollama.available ? 'text-tertiary' : 'text-on-surface-variant'">
                  {{ state.ollama.available ? `${ollamaModels.length} modelos` : 'inactivo' }}
                </span>
              </div>
            </div>

            <div v-if="state.ollama.available && ollamaModels.length > 0" class="flex flex-col gap-1">
              <button
                v-for="model in ollamaModels"
                :key="model.id"
                type="button"
                class="w-full flex items-center justify-between bg-surface-container-lowest border rounded-sm px-gutter-sm py-gutter-xs cursor-pointer transition-colors text-left"
                :class="state.activeModelId === model.id ? 'border-tertiary text-tertiary' : 'border-outline-variant text-on-surface hover:border-primary'"
                @click="selectModel(model.id)"
              >
                <span class="font-mono text-body-sm truncate">{{ model.name }}</span>
                <span class="font-label text-label-sm tabular-nums text-on-surface-variant">
                  {{ model.sizeLabel || 'local' }} · {{ state.activeModelId === model.id ? 'ACTIVO' : '$0.00' }}
                </span>
              </button>
            </div>

            <p v-else class="font-mono text-label-sm text-on-surface-variant">
              {{
                state.ollama.available
                  ? 'Ollama está en línea pero sin modelos descargados.'
                  : `Sin conexión con ${state.ollama.baseUrl}`
              }}
            </p>
          </div>
        </section>

        <!-- TAB 3: FACTURACIÓN (100% real desde OpenRouter) -->
        <section v-else class="flex flex-col gap-gutter-md">
          <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 class="font-headline text-headline-md text-on-surface">Facturación OpenRouter</h2>
              <p class="font-body text-body-sm text-on-surface-variant">
                Datos consultados directamente en <code>/credits</code> y <code>/key</code>. Sin estimaciones inventadas.
              </p>
            </div>
            <button
              type="button"
              class="inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-sm border border-outline text-primary hover:border-primary font-label text-label-sm uppercase cursor-pointer"
              @click="refreshBilling"
            >
              <span class="material-symbols-outlined text-label-lg" aria-hidden="true">refresh</span>
              <span>Actualizar</span>
            </button>
          </div>

          <p
            v-if="state.billing.source === 'unavailable'"
            class="font-mono text-body-sm text-secondary bg-surface-container border border-secondary/40 rounded-sm p-gutter-md"
          >
            {{ state.billing.error || 'No hay datos de facturación disponibles en este momento.' }}
          </p>

          <div class="grid grid-cols-2 gap-gutter-sm">
            <div class="bg-surface-container border border-outline rounded-sm p-gutter-md flex flex-col gap-gutter-xs">
              <span class="font-label text-label-sm text-on-surface-variant uppercase">SALDO DISPONIBLE</span>
              <span class="font-headline text-headline-lg text-primary tabular-nums">
                {{ fmtUsd(state.billing.balanceUsd) }}
              </span>
              <span class="font-label text-label-sm text-on-surface-variant">
                Créditos: {{ fmtUsd(state.billing.totalCreditsUsd) }}
              </span>
            </div>
            <div class="bg-surface-container border border-outline rounded-sm p-gutter-md flex flex-col gap-gutter-xs">
              <span class="font-label text-label-sm text-on-surface-variant uppercase">GASTO MENSUAL</span>
              <span class="font-headline text-headline-lg text-secondary tabular-nums">
                {{ fmtUsd(state.billing.monthlySpendUsd, 4) }}
              </span>
              <span class="font-label text-label-sm text-on-surface-variant">
                Límite: {{ fmtUsd(state.billing.monthlyLimitUsd) }}
              </span>
            </div>
            <div class="bg-surface-container border border-outline rounded-sm p-gutter-md flex flex-col gap-gutter-xs">
              <span class="font-label text-label-sm text-on-surface-variant uppercase">GASTO DE HOY</span>
              <span class="font-headline text-headline-md text-tertiary tabular-nums">
                {{ fmtUsd(state.billing.dailySpendUsd, 4) }}
              </span>
            </div>
            <div class="bg-surface-container border border-outline rounded-sm p-gutter-md flex flex-col gap-gutter-xs">
              <span class="font-label text-label-sm text-on-surface-variant uppercase">USO TOTAL</span>
              <span class="font-headline text-headline-md text-on-surface tabular-nums">
                {{ fmtUsd(state.billing.totalUsageUsd, 4) }}
              </span>
            </div>
          </div>

          <div
            v-if="state.billing.breakdown.length > 0"
            class="bg-surface-container border border-outline-variant rounded-sm p-gutter-md flex flex-col gap-gutter-sm"
          >
            <span class="font-label text-label-sm text-primary uppercase">CONSUMO DE ESTA SESIÓN</span>
            <div
              v-for="row in state.billing.breakdown"
              :key="row.modelId"
              class="flex items-center justify-between text-body-sm border-b border-outline-variant pb-gutter-xs last:border-b-0"
            >
              <span class="text-on-surface">{{ row.label }} ({{ row.tokensLabel }})</span>
              <span class="font-label text-on-surface tabular-nums">{{ fmtUsd(row.costUsd, 5) }}</span>
            </div>
          </div>

          <div
            v-if="state.billing.dailyUsd.length > 0"
            class="bg-surface-container-lowest border border-outline-variant rounded-sm p-gutter-md flex flex-col gap-gutter-sm"
          >
            <span class="font-label text-label-sm text-on-surface-variant uppercase">CONSUMO DIARIO (USD)</span>
            <div class="flex items-end gap-3 h-20 pt-2">
              <div
                v-for="day in state.billing.dailyUsd"
                :key="day.day"
                class="flex flex-col items-center gap-1 h-full justify-end min-w-[40px]"
              >
                <div
                  class="w-full rounded-t-xs bg-secondary"
                  :style="{ height: `${Math.max(12, Math.round((day.amount / maxDailyAmount) * 100))}%` }"
                />
                <span class="font-label text-label-sm text-on-surface-variant">{{ day.day }}</span>
              </div>
            </div>
          </div>
        </section>
      </div>
    </aside>
  </main>
</template>
