<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useBatnetSocket } from '../../composables/useBatnetSocket'
import type { McpServerConfig } from '../../types/batnet-ws'

defineProps<{
  insideAura?: boolean
}>()

const { state, healthyMcpCount, updateMcpConfig, selectModel, refreshOllamaModels } = useBatnetSocket()

const openRouterModels = computed(() =>
  state.models.filter((m) => m.providerId !== 'ollama' && !m.isLocal)
)

const ollamaModels = computed(() =>
  state.ollama.models.length > 0
    ? state.ollama.models
    : state.models.filter((m) => m.providerId === 'ollama' || m.isLocal)
)

const activeTab = ref<'mcp' | 'models' | 'billing'>('mcp')
const mcpMode = ref<'simple' | 'json'>('simple')

// Estado editable en modo simple
const simpleDraft = ref<Record<string, McpServerConfig>>({})
const jsonEditorText = ref('')
const jsonStatus = ref<{ text: string; tone: 'ok' | 'warn' | 'err' }>({
  text: 'JSON VÁLIDO',
  tone: 'ok',
})

function syncDraftFromStore() {
  const map: Record<string, McpServerConfig> = {}
  for (const node of state.mcpNodes) {
    map[node.id] = { ...node.config }
  }
  simpleDraft.value = map
  jsonEditorText.value = JSON.stringify({ mcpServers: map }, null, 2)
}

watch(() => state.mcpNodes, syncDraftFromStore, { immediate: true, deep: true })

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

function applyJson() {
  const servers = validateJson()
  if (!servers) return
  updateMcpConfig('json', servers)
}

function applySimple() {
  updateMcpConfig('simple', simpleDraft.value)
}

const maxDailyAmount = computed(() => {
  const values = state.billing.dailyUsd.map((d) => d.amount)
  return Math.max(1, ...values)
})
</script>

<template>
  <main class="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-gutter-sm animate-batnet-enter">
    <!-- Panel izquierdo: resumen operativo / arquitectura de escritorio -->
    <section
      class="lg:col-span-5 min-h-0 bg-surface-container-lowest border border-outline chamfer-panel p-gutter-md flex flex-col gap-gutter-md overflow-y-auto"
    >
      <header class="flex items-center justify-between border-b border-outline-variant pb-gutter-xs">
        <div class="flex items-center gap-gutter-xs">
          <span class="material-symbols-outlined text-primary text-headline-md" aria-hidden="true">
            dns
          </span>
          <h1 class="font-title text-title-sm text-primary uppercase">
            Centro de Mando // Estado del Núcleo
          </h1>
        </div>
        <span class="font-label text-label-sm text-tertiary uppercase">
          {{ state.transportMode === 'mock' ? 'SIMULADO' : 'EN VIVO' }}
        </span>
      </header>

      <div class="grid grid-cols-2 gap-gutter-sm">
        <div class="bg-surface-container border border-outline-variant rounded-sm p-gutter-md flex flex-col gap-gutter-xs">
          <span class="font-label text-label-sm text-on-surface-variant uppercase">Nodos MCP</span>
          <span class="font-headline text-headline-lg text-tertiary tabular-nums">
            {{ healthyMcpCount }}/{{ state.mcpNodes.length }}
          </span>
          <span class="font-body text-body-sm text-on-surface-variant">Locales / Remotos</span>
        </div>

        <div class="bg-surface-container border border-outline-variant rounded-sm p-gutter-md flex flex-col gap-gutter-xs">
          <span class="font-label text-label-sm text-on-surface-variant uppercase">Latencia API</span>
          <span class="font-headline text-headline-lg text-primary tabular-nums">
            {{ state.latencyMs }} ms
          </span>
          <span class="font-body text-body-sm text-on-surface-variant">Caché {{ state.cacheStatus }} {{ state.cacheHitRate }}%</span>
        </div>
      </div>

      <div class="bg-surface-container border border-outline-variant rounded-sm p-gutter-md flex flex-col gap-gutter-sm">
        <span class="font-label text-label-sm text-secondary uppercase">TOPOLOGÍA DE ESCRITORIO</span>
        <p class="font-body text-body-sm text-on-surface">
          Asistente agéntico ejecutado en estación local conectado por WebSocket a <strong>OpenRouter</strong>
          (DeepSeek / Claude) y servidores <strong>MCP</strong> vía <code>stdio</code>, <code>sse</code> y <code>http</code>.
        </p>
        <div class="flex flex-wrap gap-gutter-xs">
          <span class="px-gutter-sm py-0.5 bg-surface-container-high border border-steel-blue rounded-sm font-label text-label-sm text-primary">
            Strands Agents Ready
          </span>
          <span class="px-gutter-sm py-0.5 bg-surface-container-high border border-outline rounded-sm font-label text-label-sm text-tertiary">
            WS Contract v1.0
          </span>
          <span class="px-gutter-sm py-0.5 bg-surface-container-high border border-secondary rounded-sm font-label text-label-sm text-secondary">
            {{ insideAura ? 'Montado en Monitor 3D' : 'Vista Estándar' }}
          </span>
        </div>
      </div>

      <!-- Vista previa de nodos sincronizados -->
      <div class="flex flex-col gap-gutter-xs">
        <span class="font-label text-label-sm text-on-surface-variant uppercase">Enlaces MCP activos</span>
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
                    ? 'bg-alert-critical'
                    : 'bg-tertiary'
              "
            />
            <span class="font-label text-label-md text-on-surface truncate">{{ node.id }}</span>
          </div>
          <span class="font-label text-label-sm text-on-surface-variant uppercase">
            {{ node.transport }} · {{ node.latencyMs }} ms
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
          :class="
            activeTab === 'mcp'
              ? 'border-primary text-primary'
              : 'border-transparent text-on-surface-variant hover:text-on-surface'
          "
          @click="activeTab = 'mcp'"
        >
          Config. MCP
        </button>
        <button
          type="button"
          class="px-gutter-md py-gutter-sm border-b-2 font-label text-label-lg uppercase cursor-pointer transition-colors"
          :class="
            activeTab === 'models'
              ? 'border-primary text-primary'
              : 'border-transparent text-on-surface-variant hover:text-on-surface'
          "
          @click="activeTab = 'models'"
        >
          Modelos IA
        </button>
        <button
          type="button"
          class="px-gutter-md py-gutter-sm border-b-2 font-label text-label-lg uppercase cursor-pointer transition-colors"
          :class="
            activeTab === 'billing'
              ? 'border-primary text-primary'
              : 'border-transparent text-on-surface-variant hover:text-on-surface'
          "
          @click="activeTab = 'billing'"
        >
          Facturación
        </button>
      </nav>

      <div class="flex-1 min-h-0 overflow-y-auto p-gutter-md flex flex-col gap-gutter-md">
        <!-- TAB 1: CONFIGURACIÓN MCP -->
        <section v-if="activeTab === 'mcp'" class="flex flex-col gap-gutter-md">
          <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 class="font-headline text-headline-md text-on-surface">Servidores MCP Conectados</h2>
              <p class="font-body text-body-sm text-on-surface-variant">
                Alterna entre vista guiada o edición directa en JSON y aplica los cambios al núcleo 3D.
              </p>
            </div>
            <div class="flex items-center bg-surface-container-lowest border border-outline rounded-sm p-0.5">
              <button
                type="button"
                class="px-gutter-sm py-gutter-xs rounded-sm font-label text-label-sm uppercase cursor-pointer transition-colors"
                :class="mcpMode === 'simple' ? 'bg-primary text-on-primary' : 'text-on-surface hover:text-primary'"
                @click="mcpMode = 'simple'"
              >
                Simple
              </button>
              <button
                type="button"
                class="px-gutter-sm py-gutter-xs rounded-sm font-label text-label-sm uppercase cursor-pointer transition-colors"
                :class="mcpMode === 'json' ? 'bg-primary text-on-primary' : 'text-on-surface hover:text-primary'"
                @click="mcpMode = 'json'"
              >
                Avanzado JSON
              </button>
            </div>
          </div>

          <!-- Modo Simple -->
          <div v-if="mcpMode === 'simple'" class="flex flex-col gap-gutter-sm">
            <article
              v-for="(cfg, id) in simpleDraft"
              :key="id"
              class="bg-surface-container border border-outline-variant rounded-sm p-gutter-md flex flex-col gap-gutter-sm"
            >
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-gutter-sm">
                  <span
                    class="w-2 h-2 rounded-full"
                    :class="cfg.requireApproval ? 'bg-secondary' : 'bg-tertiary'"
                  />
                  <span class="font-label text-label-lg text-primary">{{ id }}</span>
                </div>
                <span
                  class="font-label text-label-sm px-gutter-sm py-0.5 rounded-sm border uppercase"
                  :class="
                    cfg.requireApproval
                      ? 'text-secondary border-secondary bg-surface-container-high'
                      : 'text-tertiary border-tertiary bg-surface-container-high'
                  "
                >
                  {{ cfg.requireApproval ? 'PROTEGIDO' : 'ACTIVO' }} · {{ cfg.transport }}
                </span>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                <label v-if="cfg.transport === 'stdio'" class="flex flex-col gap-gutter-xs">
                  <span class="font-label text-label-sm text-on-surface-variant uppercase">Ruta raíz / comando</span>
                  <input
                    v-model="cfg.root"
                    type="text"
                    placeholder="/workspace/batnet"
                    class="bg-surface-container-lowest border border-outline rounded-sm px-gutter-sm py-gutter-xs font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
                  />
                </label>
                <label v-else class="flex flex-col gap-gutter-xs">
                  <span class="font-label text-label-sm text-on-surface-variant uppercase">Endpoint</span>
                  <input
                    v-model="cfg.url"
                    type="text"
                    class="bg-surface-container-lowest border border-outline rounded-sm px-gutter-sm py-gutter-xs font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
                  />
                </label>

                <label class="flex flex-col gap-gutter-xs">
                  <span class="font-label text-label-sm text-on-surface-variant uppercase">Timeout (ms)</span>
                  <input
                    v-model.number="cfg.timeoutMs"
                    type="number"
                    class="bg-surface-container-lowest border border-outline rounded-sm px-gutter-sm py-gutter-xs font-mono text-body-sm text-on-surface tabular-nums focus:border-primary focus:outline-none"
                  />
                </label>
              </div>
            </article>

            <div class="flex justify-end">
              <button
                type="button"
                class="px-gutter-md py-gutter-xs bg-secondary text-on-secondary border border-secondary hover:bg-amber-pulse rounded-sm font-label text-label-lg uppercase cursor-pointer transition-colors"
                @click="applySimple"
              >
                Aplicar al Núcleo 3D
              </button>
            </div>
          </div>

          <!-- Modo Avanzado JSON -->
          <div v-else class="flex flex-col gap-gutter-sm">
            <div class="flex items-center justify-between bg-surface-container px-gutter-sm py-gutter-xs border border-outline rounded-sm">
              <span class="font-label text-label-sm text-primary uppercase">mcp_servers.json</span>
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

            <textarea
              v-model="jsonEditorText"
              rows="14"
              spellcheck="false"
              class="w-full bg-surface-container-lowest border border-outline rounded-sm p-gutter-md font-mono text-body-sm text-primary focus:border-primary focus:outline-none leading-relaxed"
            />

            <div class="flex items-center justify-end gap-gutter-sm">
              <button
                type="button"
                class="px-gutter-md py-gutter-xs bg-surface-container text-primary border border-outline hover:border-primary rounded-sm font-label text-label-sm uppercase cursor-pointer transition-colors"
                @click="validateJson"
              >
                Validar JSON
              </button>
              <button
                type="button"
                class="px-gutter-md py-gutter-xs bg-secondary text-on-secondary border border-secondary hover:bg-amber-pulse rounded-sm font-label text-label-lg uppercase cursor-pointer transition-colors"
                @click="applyJson"
              >
                Aplicar al Núcleo 3D
              </button>
            </div>
          </div>
        </section>

        <!-- TAB 2: MODELOS IA -->
        <section v-else-if="activeTab === 'models'" class="flex flex-col gap-gutter-md">
          <div>
            <h2 class="font-headline text-headline-md text-on-surface">Enrutamiento de Modelos IA</h2>
            <p class="font-body text-body-sm text-on-surface-variant">
              Proveedores Strands Agents: <strong>OpenRouter</strong> y <strong>Ollama</strong> local.
            </p>
          </div>

          <!-- Proveedor 1: OpenRouter -->
          <div class="flex flex-col gap-gutter-xs">
            <span class="font-label text-label-sm text-on-surface-variant uppercase">OpenRouter // API</span>
            <div class="flex flex-col gap-gutter-sm">
              <article
                v-for="model in openRouterModels"
                :key="model.id"
                class="bg-surface-container rounded-sm p-gutter-md flex flex-col gap-gutter-xs cursor-pointer transition-colors"
                :class="
                  state.activeModelId === model.id
                    ? 'border-2 border-primary'
                    : 'border border-outline-variant hover:border-steel-blue'
                "
                @click="selectModel(model.id)"
              >
                <div class="flex items-center justify-between gap-gutter-sm">
                  <span
                    class="font-label text-label-lg"
                    :class="state.activeModelId === model.id ? 'text-primary' : 'text-on-surface'"
                  >
                    {{ model.name }}
                  </span>
                  <span
                    class="font-label text-label-sm px-gutter-sm py-0.5 rounded-sm uppercase border"
                    :class="
                      state.activeModelId === model.id
                        ? 'bg-primary text-on-primary border-primary'
                        : model.role === 'RÁPIDO'
                          ? 'text-secondary border-secondary'
                          : 'text-on-surface-variant border-outline'
                    "
                  >
                    {{ state.activeModelId === model.id ? 'ACTIVO' : model.role }}
                  </span>
                </div>
                <p class="font-body text-body-sm text-on-surface-variant">{{ model.description }}</p>
                <div class="flex items-center justify-between pt-gutter-xs border-t border-outline-variant font-label text-label-sm">
                  <span class="text-tertiary tabular-nums">LATENCIA: {{ model.latencyMs }} ms</span>
                  <span class="text-secondary tabular-nums">${{ model.pricePerMillionUsd.toFixed(2) }} / 1M tok</span>
                </div>
              </article>
            </div>
          </div>

          <!-- Proveedor 2: Ollama (sección minimalista, solo lista modelos si está corriendo) -->
          <div class="pt-gutter-sm border-t border-outline-variant flex flex-col gap-gutter-xs">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-gutter-xs">
                <span
                  class="w-2 h-2 rounded-full"
                  :class="state.ollama.available ? 'bg-tertiary' : 'bg-outline'"
                />
                <span class="font-label text-label-sm text-on-surface uppercase">Ollama // Local</span>
                <span
                  class="font-label text-label-sm uppercase"
                  :class="state.ollama.available ? 'text-tertiary' : 'text-on-surface-variant'"
                >
                  {{ state.ollama.available ? `${ollamaModels.length} modelos` : 'inactivo' }}
                </span>
              </div>

              <button
                type="button"
                class="inline-flex items-center gap-1 px-gutter-xs py-0.5 rounded-sm border border-outline-variant text-on-surface-variant hover:text-primary hover:border-primary font-label text-label-sm uppercase cursor-pointer transition-colors"
                title="Volver a detectar modelos locales en Ollama"
                @click="refreshOllamaModels"
              >
                <span class="material-symbols-outlined text-label-lg" aria-hidden="true">refresh</span>
                <span>Detectar</span>
              </button>
            </div>

            <div v-if="state.ollama.available && ollamaModels.length > 0" class="flex flex-col gap-1">
              <button
                v-for="model in ollamaModels"
                :key="model.id"
                type="button"
                class="w-full flex items-center justify-between bg-surface-container-lowest border rounded-sm px-gutter-sm py-gutter-xs cursor-pointer transition-colors text-left"
                :class="
                  state.activeModelId === model.id
                    ? 'border-tertiary text-tertiary'
                    : 'border-outline-variant text-on-surface hover:border-primary'
                "
                @click="selectModel(model.id)"
              >
                <div class="flex items-center gap-gutter-xs min-w-0">
                  <span
                    class="w-1.5 h-1.5 rounded-full shrink-0"
                    :class="state.activeModelId === model.id ? 'bg-tertiary' : 'bg-primary'"
                  />
                  <span class="font-mono text-body-sm truncate">{{ model.name }}</span>
                </div>
                <div class="flex items-center gap-gutter-sm shrink-0 font-label text-label-sm tabular-nums">
                  <span v-if="model.sizeLabel" class="text-on-surface-variant">{{ model.sizeLabel }}</span>
                  <span class="text-tertiary">{{ state.activeModelId === model.id ? 'ACTIVO' : '$0.00' }}</span>
                </div>
              </button>
            </div>

            <p v-else class="font-mono text-label-sm text-on-surface-variant px-1 py-1">
              {{
                state.ollama.available
                  ? 'Ollama está en línea pero sin modelos descargados (usa `ollama pull`).'
                  : `Sin conexión con ${state.ollama.baseUrl}`
              }}
            </p>
          </div>
        </section>

        <!-- TAB 3: FACTURACIÓN -->
        <section v-else class="flex flex-col gap-gutter-md">
          <div>
            <h2 class="font-headline text-headline-md text-on-surface">Facturación y Consumo</h2>
            <p class="font-body text-body-sm text-on-surface-variant">
              Créditos disponibles en OpenRouter, ahorro por caché y gasto diario actualizado en vivo.
            </p>
          </div>

          <div class="grid grid-cols-2 gap-gutter-sm">
            <div class="bg-surface-container border border-outline rounded-sm p-gutter-md flex flex-col gap-gutter-xs">
              <span class="font-label text-label-sm text-on-surface-variant uppercase">SALDO DISPONIBLE</span>
              <span class="font-headline text-headline-lg text-primary tabular-nums">
                ${{ state.billing.balanceUsd.toFixed(2) }}
              </span>
              <span class="font-label text-label-sm text-tertiary">
                Auto-recarga: ${{ state.billing.autoReloadUsd.toFixed(2) }}
              </span>
            </div>
            <div class="bg-surface-container border border-outline rounded-sm p-gutter-md flex flex-col gap-gutter-xs">
              <span class="font-label text-label-sm text-on-surface-variant uppercase">GASTO MENSUAL</span>
              <span class="font-headline text-headline-lg text-secondary tabular-nums">
                ${{ state.billing.monthlySpendUsd.toFixed(2) }}
              </span>
              <span class="font-label text-label-sm text-on-surface-variant">
                Límite: ${{ state.billing.monthlyLimitUsd.toFixed(2) }} / mes
              </span>
            </div>
          </div>

          <div class="bg-surface-container border border-outline-variant rounded-sm p-gutter-md flex flex-col gap-gutter-sm">
            <span class="font-label text-label-sm text-primary uppercase">DESGLOSE DEL CICLO ACTUAL</span>
            <div
              v-for="row in state.billing.breakdown"
              :key="row.modelId"
              class="flex items-center justify-between text-body-sm border-b border-outline-variant pb-gutter-xs"
            >
              <span class="text-on-surface">{{ row.label }} ({{ row.tokensLabel }})</span>
              <span class="font-label text-on-surface tabular-nums">${{ row.costUsd.toFixed(2) }}</span>
            </div>
            <div class="flex items-center justify-between text-body-sm">
              <span class="text-tertiary">Ahorro por Caché HIT ({{ state.cacheHitRate }}%)</span>
              <span class="font-label text-tertiary tabular-nums">-${{ state.billing.cacheSavingsUsd.toFixed(2) }}</span>
            </div>
          </div>

          <div class="bg-surface-container-lowest border border-outline-variant rounded-sm p-gutter-md flex flex-col gap-gutter-sm">
            <span class="font-label text-label-sm text-on-surface-variant uppercase">
              CONSUMO ÚLTIMOS 7 DÍAS (USD)
            </span>
            <div class="grid grid-cols-7 gap-2 items-end h-24 pt-2">
              <div
                v-for="day in state.billing.dailyUsd"
                :key="day.day"
                class="flex flex-col items-center gap-1 h-full justify-end"
              >
                <div
                  class="w-full rounded-t-xs transition-all duration-300"
                  :class="day.day === 'Hoy' ? 'bg-secondary' : 'bg-steel-blue'"
                  :style="{ height: `${Math.max(12, Math.round((day.amount / maxDailyAmount) * 100))}%` }"
                  :title="`${day.day}: $${day.amount.toFixed(2)}`"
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
