import type {
  AgentSnapshot,
  AgentVisualState,
  BillingSnapshot,
  ChatMessage,
  ChatSummary,
  FileActivityItem,
  FocusPanel,
  LogEntry,
  LogLevel,
  MailItem,
  McpNodeStatus,
  ModelOption,
  OllamaStatus,
  PendingApproval,
  TelemetryPoint,
} from '../contracts/batnet-ws.js'
import type { AppEnv } from '../config/env.js'

export function hhmmss(date = new Date()): string {
  return date.toTimeString().slice(0, 8)
}

export const STATE_META: Record<
  AgentVisualState,
  { label: string; description: string; focusPanel: FocusPanel }
> = {
  idle: {
    label: 'REPOSO (IDLE)',
    description: 'Núcleo en espera de órdenes del operador.',
    focusPanel: null,
  },
  reasoning: {
    label: 'RAZONAMIENTO (REASONING)',
    description: 'Inferencia activa con streaming en tiempo real (Strands Agents).',
    focusPanel: 'telemetry',
  },
  tool_call: {
    label: 'HERRAMIENTA (TOOL_CALL)',
    description: 'Ejecutando herramienta local o nodo satélite MCP.',
    focusPanel: 'mcp',
  },
  read_file: {
    label: 'LECTURA I/O (READ_FILE)',
    description: 'Leyendo archivo local (lectura libre sin secretos).',
    focusPanel: 'files',
  },
  write_file: {
    label: 'ESCRITURA I/O (WRITE_FILE)',
    description: 'Aplicando cambios dentro del directorio de trabajo.',
    focusPanel: 'files',
  },
  read_mail: {
    label: 'CORREO (READ_MAIL)',
    description: 'Consultando mensajes mediante servidor MCP de comunicaciones.',
    focusPanel: 'comms',
  },
  approval_required: {
    label: 'APROBACIÓN HUMANA',
    description: 'Ejecución pausada esperando autorización explícita del operador.',
    focusPanel: 'mcp',
  },
  error_fallback: {
    label: 'ERROR / FALLBACK',
    description: 'Incidencia detectada; revisa el log o cambia de modelo.',
    focusPanel: 'telemetry',
  },
}

/**
 * Estado central en memoria de la sesión BATNET.
 * Arranca completamente limpio: sin precios, créditos, correos ni métricas inventadas.
 */
export class SessionStore {
  readonly sessionId: string
  visualState: AgentVisualState = 'idle'
  focusPanel: FocusPanel = null
  targetNodeId: string | null = null
  workspaceRoot: string
  readonly readAccess: 'unrestricted_except_secrets' = 'unrestricted_except_secrets'
  activeModelId: string
  fallbackModelId: string
  models: ModelOption[] = []
  ollama: OllamaStatus
  cacheStatus: 'HIT' | 'MISS' = 'MISS'
  cacheHitRate = 0
  latencyMs = 0
  tokensPerSec = 0
  telemetrySeries: TelemetryPoint[] = []
  mcpNodes: McpNodeStatus[] = []
  files: FileActivityItem[] = []
  emails: MailItem[] = []
  highlightedMailId: string | null = null
  logs: LogEntry[] = []
  pendingApproval: PendingApproval | null = null
  messages: ChatMessage[] = []
  chats: ChatSummary[] = []
  activeChatId: string | null = null
  billing: BillingSnapshot

  private totalRequests = 0
  private totalCacheHits = 0
  private modelUsage = new Map<string, { tokens: number; costUsd: number }>()

  constructor(env: AppEnv, sessionId = 'batnet-live-001') {
    this.sessionId = sessionId
    this.workspaceRoot = env.WORKSPACE_ROOT_ABS
    this.activeModelId = env.OPENROUTER_DEFAULT_MODEL
    this.fallbackModelId = env.OPENROUTER_FALLBACK_MODEL
    this.ollama = {
      available: false,
      baseUrl: env.OLLAMA_BASE_URL,
      models: [],
    }

    this.billing = {
      source: 'unavailable',
      balanceUsd: null,
      totalCreditsUsd: null,
      totalUsageUsd: null,
      monthlySpendUsd: null,
      dailySpendUsd: null,
      monthlyLimitUsd: null,
      autoReloadUsd: null,
      cacheSavingsUsd: null,
      breakdown: [],
      dailyUsd: [],
    }

    this.appendLog('OK', 'Servidor BATNET iniciado (sin datos simulados)')
  }

  setModels(models: ModelOption[], ollama: OllamaStatus): void {
    this.models = models
    this.ollama = ollama
  }

  setWorkspaceRoot(nextRoot: string): void {
    this.workspaceRoot = nextRoot
  }

  setBillingSnapshot(next: BillingSnapshot): void {
    const breakdown = Array.from(this.modelUsage.entries()).map(([id, data]) => {
      const m = this.models.find((opt) => opt.id === id)
      return {
        modelId: id,
        label: m ? m.name : id,
        tokensLabel:
          data.tokens >= 1000 ? `${(data.tokens / 1000).toFixed(1)}K tokens` : `${data.tokens} tokens`,
        costUsd: Number(data.costUsd.toFixed(6)),
      }
    })
    this.billing = {
      ...next,
      breakdown: next.breakdown.length > 0 ? next.breakdown : breakdown,
    }
  }

  setState(state: AgentVisualState, targetNodeId: string | null = null): void {
    this.visualState = state
    this.focusPanel = STATE_META[state].focusPanel
    this.targetNodeId = targetNodeId
    if (state !== 'approval_required') {
      this.pendingApproval = null
    }
  }

  appendLog(level: LogLevel, message: string): LogEntry {
    const entry: LogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      level,
      message,
      timestamp: hhmmss(),
    }
    this.logs = [entry, ...this.logs].slice(0, 60)
    return entry
  }

  recordFileActivity(item: Omit<FileActivityItem, 'id' | 'relativeTime' | 'timestamp'>): FileActivityItem {
    const entry: FileActivityItem = {
      id: `file-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      ...item,
      relativeTime: 'ahora',
      timestamp: new Date().toISOString(),
    }
    this.files = [entry, ...this.files].slice(0, 20)
    return entry
  }

  recordTelemetry(point: TelemetryPoint): void {
    this.latencyMs = point.latencyMs
    this.tokensPerSec = point.tokensPerSec
    this.telemetrySeries = [...this.telemetrySeries.slice(-19), point]
  }

  /**
   * Calcula costo de sesión únicamente si OpenRouter informó el precio real del modelo.
   * Modelos locales de Ollama siempre cuestan $0.
   */
  recordUsage(modelId: string, promptTokens: number, completionTokens: number, cachedTokens: number): {
    costUsd: number
  } {
    this.totalRequests += 1
    if (cachedTokens > 0) {
      this.totalCacheHits += 1
      this.cacheStatus = 'HIT'
    } else {
      this.cacheStatus = 'MISS'
    }
    this.cacheHitRate = Math.round((this.totalCacheHits / Math.max(1, this.totalRequests)) * 100)

    let costUsd = 0
    if (!modelId.startsWith('ollama/')) {
      const model = this.models.find((m) => m.id === modelId)
      if (model?.pricePerMillionUsd !== null && model?.pricePerMillionUsd !== undefined) {
        const inputRate = model.pricePerMillionUsd / 1_000_000
        const outputRate =
          model.completionPricePerMillionUsd !== null && model.completionPricePerMillionUsd !== undefined
            ? model.completionPricePerMillionUsd / 1_000_000
            : inputRate
        costUsd = Number((promptTokens * inputRate + completionTokens * outputRate).toFixed(6))
      }
    }

    const prev = this.modelUsage.get(modelId) ?? { tokens: 0, costUsd: 0 }
    this.modelUsage.set(modelId, {
      tokens: prev.tokens + promptTokens + completionTokens,
      costUsd: prev.costUsd + costUsd,
    })

    return { costUsd }
  }

  appendMessage(message: ChatMessage): void {
    this.messages = [...this.messages, message].slice(-80)
  }

  toSnapshot(): AgentSnapshot {
    const meta = STATE_META[this.visualState]
    return {
      sessionId: this.sessionId,
      visualState: this.visualState,
      stateLabel: meta.label,
      stateDescription: meta.description,
      focusPanel: this.focusPanel,
      targetNodeId: this.targetNodeId,
      workspaceRoot: this.workspaceRoot,
      readAccess: this.readAccess,
      activeModelId: this.activeModelId,
      fallbackModelId: this.fallbackModelId,
      models: this.models,
      ollama: this.ollama,
      cacheStatus: this.cacheStatus,
      cacheHitRate: this.cacheHitRate,
      latencyMs: this.latencyMs,
      tokensPerSec: this.tokensPerSec,
      telemetrySeries: this.telemetrySeries,
      mcpNodes: this.mcpNodes,
      files: this.files,
      emails: this.emails,
      highlightedMailId: this.highlightedMailId,
      logs: this.logs,
      billing: this.billing,
      pendingApproval: this.pendingApproval,
      messages: this.messages,
      chats: this.chats,
      activeChatId: this.activeChatId,
    }
  }
}
