import type {
  AgentSnapshot,
  AgentVisualState,
  BillingSnapshot,
  ChatMessage,
  FileActivityItem,
  FocusPanel,
  LogEntry,
  LogLevel,
  MailItem,
  McpNodeStatus,
  ModelOption,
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
    description: 'Núcleo en espera de órdenes del operador. Paneles laterales atenuados.',
    focusPanel: null,
  },
  reasoning: {
    label: 'RAZONAMIENTO (REASONING)',
    description: 'Inferencia activa en OpenRouter con streaming en tiempo real.',
    focusPanel: 'telemetry',
  },
  tool_call: {
    label: 'HERRAMIENTA (TOOL_CALL)',
    description: 'Ejecutando herramienta local o nodo satélite MCP.',
    focusPanel: 'mcp',
  },
  read_file: {
    label: 'LECTURA I/O (READ_FILE)',
    description: 'Leyendo archivos dentro del sandbox del workspace.',
    focusPanel: 'files',
  },
  write_file: {
    label: 'ESCRITURA I/O (WRITE_FILE)',
    description: 'Aplicando cambios o parches en archivos del workspace.',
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
    description: 'Incidencia detectada; evaluando recuperación o modelo de respaldo.',
    focusPanel: 'telemetry',
  },
}

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Hoy']

/**
 * Estado central en memoria de la sesión BATNET.
 * Alimenta `snapshot.state` cuando un cliente WebSocket se conecta y registra
 * logs, actividad de archivos, uso de tokens y facturación real estimada.
 */
export class SessionStore {
  readonly sessionId: string
  visualState: AgentVisualState = 'idle'
  focusPanel: FocusPanel = null
  targetNodeId: string | null = null
  activeModelId: string
  fallbackModelId: string
  models: ModelOption[]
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
  billing: BillingSnapshot

  private totalRequests = 0
  private totalCacheHits = 0
  private modelCosts = new Map<string, { tokens: number; costUsd: number }>()

  constructor(env: AppEnv, sessionId = 'batnet-live-001') {
    this.sessionId = sessionId
    this.activeModelId = env.OPENROUTER_DEFAULT_MODEL
    this.fallbackModelId = env.OPENROUTER_FALLBACK_MODEL

    this.models = [
      {
        id: 'deepseek/deepseek-r1',
        name: 'DeepSeek-R1 // OpenRouter',
        provider: 'OpenRouter',
        role: 'PRIMARIO',
        description: 'Razonamiento profundo · Contexto 128K · Compatible con tools',
        latencyMs: 118,
        pricePerMillionUsd: 0.55,
        contextWindow: '128K',
      },
      {
        id: 'deepseek/deepseek-chat',
        name: 'DeepSeek-V3 // OpenRouter',
        provider: 'OpenRouter',
        role: 'RÁPIDO',
        description: 'Ejecución rápida de herramientas y Modo 💤 Utilitario',
        latencyMs: 74,
        pricePerMillionUsd: 0.27,
        contextWindow: '128K',
      },
      {
        id: 'anthropic/claude-3.7-sonnet',
        name: 'Claude 3.7 Sonnet // Fallback',
        provider: 'OpenRouter',
        role: 'FALLBACK',
        description: 'Respaldo automático ante errores o timeouts del proveedor primario',
        latencyMs: 146,
        pricePerMillionUsd: 3.0,
        contextWindow: '200K',
      },
    ]

    this.billing = {
      balanceUsd: env.BILLING_INITIAL_BALANCE_USD,
      monthlySpendUsd: 0,
      monthlyLimitUsd: env.BILLING_MONTHLY_LIMIT_USD,
      autoReloadUsd: env.BILLING_AUTO_RELOAD_USD,
      cacheSavingsUsd: 0,
      breakdown: [],
      dailyUsd: WEEKDAYS.map((day) => ({ day, amount: 0 })),
    }

    this.appendLog('OK', 'Servidor BATNET en vivo inicializado')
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

  estimateCostUsd(modelId: string, promptTokens: number, completionTokens: number, cachedTokens: number): {
    costUsd: number
    savingsUsd: number
  } {
    const model = this.models.find((m) => m.id === modelId)
    const inputRate = (model?.pricePerMillionUsd ?? 0.55) / 1_000_000
    const outputRate = inputRate * 2.2
    const uncachedPrompt = Math.max(0, promptTokens - cachedTokens)
    const costUsd = uncachedPrompt * inputRate + cachedTokens * inputRate * 0.1 + completionTokens * outputRate
    const savingsUsd = cachedTokens * inputRate * 0.9
    return {
      costUsd: Number(costUsd.toFixed(6)),
      savingsUsd: Number(savingsUsd.toFixed(6)),
    }
  }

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

    const { costUsd, savingsUsd } = this.estimateCostUsd(modelId, promptTokens, completionTokens, cachedTokens)
    const prev = this.modelCosts.get(modelId) ?? { tokens: 0, costUsd: 0 }
    this.modelCosts.set(modelId, {
      tokens: prev.tokens + promptTokens + completionTokens,
      costUsd: prev.costUsd + costUsd,
    })

    const breakdown = Array.from(this.modelCosts.entries()).map(([id, data]) => {
      const m = this.models.find((opt) => opt.id === id)
      return {
        modelId: id,
        label: m ? m.name.replace(' // OpenRouter', '').replace(' // Fallback', '') : id,
        tokensLabel:
          data.tokens >= 1000
            ? `${(data.tokens / 1000).toFixed(1)}K tokens`
            : `${data.tokens} tokens`,
        costUsd: Number(data.costUsd.toFixed(4)),
      }
    })

    const monthlySpend = Number((this.billing.monthlySpendUsd + costUsd).toFixed(4))
    const balance = Number(Math.max(0, this.billing.balanceUsd - costUsd).toFixed(4))
    const savings = Number((this.billing.cacheSavingsUsd + savingsUsd).toFixed(4))

    this.billing = {
      ...this.billing,
      balanceUsd: balance,
      monthlySpendUsd: monthlySpend,
      cacheSavingsUsd: savings,
      breakdown,
      dailyUsd: this.billing.dailyUsd.map((entry, idx, arr) =>
        idx === arr.length - 1
          ? { ...entry, amount: Number((entry.amount + costUsd).toFixed(4)) }
          : entry
      ),
    }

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
      activeModelId: this.activeModelId,
      fallbackModelId: this.fallbackModelId,
      models: this.models,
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
    }
  }
}
