/**
 * Contrato formal WebSocket para BATNET // NEURAL CORE.
 *
 * Uniones discriminadas estrictas para mensajes bidireccionales entre la UI
 * (Vue 3 + TypeScript) y el backend (MockWebSocketTransport o servidor real
 * basado en Strands Agents + OpenRouter + MCP).
 */

export type AgentVisualState =
  | 'idle'
  | 'reasoning'
  | 'tool_call'
  | 'read_file'
  | 'write_file'
  | 'read_mail'
  | 'approval_required'
  | 'error_fallback'

/** Modos de experiencia de la aplicación */
export type UiExperienceMode = 'aura' | 'standard' | 'utility'

/** Sub-vistas disponibles dentro de Aura / Estándar */
export type TacticalRouteName = 'tactical' | 'command_center' | 'utility'

/** Modos reportados por el contrato WS */
export type WsUiMode = 'tactical' | 'command_center' | 'utility'

export type TransportMode = 'mock' | 'live'

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error'

export type FocusPanel = 'files' | 'comms' | 'mcp' | 'telemetry' | null

export type LogLevel = 'OK' | 'TOOL' | 'MAIL' | 'RAZONANDO' | 'ERROR'

export type ToolCategory =
  | 'generic'
  | 'read_file'
  | 'write_file'
  | 'edit_file'
  | 'read_mail'
  | 'run_command'
  | 'git'
  | 'system'
  | 'web'
  | 'memory'

export interface WsEnvelope<TType extends string, TPayload> {
  eventId: string
  sessionId: string
  commandId?: string
  timestamp: string
  type: TType
  payload: TPayload
}

// ============================================================
// Modelos de dominio compartidos
// ============================================================

export interface McpServerConfig {
  transport: 'stdio' | 'sse' | 'http'
  command?: string
  args?: string[]
  url?: string
  root?: string
  timeoutMs?: number
  readOnly?: boolean
  requireApproval?: boolean
  enabled?: boolean
}

export interface McpNodeStatus {
  id: string
  label: string
  transport: 'stdio' | 'sse' | 'http'
  status: 'ok' | 'degraded' | 'offline' | 'protected'
  latencyMs: number
  description: string
  config: McpServerConfig
}

export interface FileActivityItem {
  id: string
  action: 'LEER' | 'ESCRIBIR'
  path: string
  added?: number
  removed?: number
  relativeTime: string
  timestamp: string
}

export interface MailItem {
  id: string
  sender: string
  priority: 'ALTA' | 'MEDIA' | 'OK'
  subject: string
  preview: string
  timeLabel: string
  unread: boolean
}

export interface LogEntry {
  id: string
  level: LogLevel
  message: string
  timestamp: string
}

export interface TelemetryPoint {
  timestamp: string
  latencyMs: number
  tokensPerSec: number
}

export type ModelProviderId = 'openrouter' | 'ollama'

export interface ModelOption {
  id: string
  name: string
  provider: string
  providerId?: ModelProviderId
  isLocal?: boolean
  sizeLabel?: string
  role: 'PRIMARIO' | 'RÁPIDO' | 'FALLBACK' | 'LOCAL' | 'OPENROUTER'
  description: string
  latencyMs: number | null
  pricePerMillionUsd: number | null
  completionPricePerMillionUsd?: number | null
  contextWindow: string
}

export interface OllamaStatus {
  available: boolean
  baseUrl: string
  models: ModelOption[]
  checkedAt?: string
  error?: string
}

export interface BillingBreakdownItem {
  modelId: string
  label: string
  tokensLabel: string
  costUsd: number
}

export interface BillingSnapshot {
  source?: 'openrouter' | 'mock' | 'unavailable'
  balanceUsd: number | null
  totalCreditsUsd?: number | null
  totalUsageUsd?: number | null
  monthlySpendUsd: number | null
  dailySpendUsd?: number | null
  monthlyLimitUsd: number | null
  autoReloadUsd: number | null
  cacheSavingsUsd: number | null
  error?: string
  updatedAt?: string
  breakdown: BillingBreakdownItem[]
  dailyUsd: Array<{ day: string; amount: number }>
}

export interface PendingApproval {
  approvalId: string
  mcpServer: string
  toolName: string
  targetPath: string
  summary: string
  severity: 'high' | 'critical'
  risk?: 'low' | 'medium' | 'high' | 'critical'
  argsSummary?: string
  diffPreview?: string
  commandPreview?: string
}

export interface ChatToolChip {
  toolCallId: string
  mcpServer: string
  toolName: string
  category: ToolCategory
  status: 'running' | 'ok' | 'error'
  summary: string
}

export interface ChatSummary {
  id: string
  title: string
  modelId?: string | null
  messageCount: number
  createdAt: string
  updatedAt: string
}

export interface ChatMessage {
  id: string
  role: 'operator' | 'assistant'
  content: string
  timestamp: string
  streaming?: boolean
  tools: ChatToolChip[]
  usage?: {
    promptTokens: number
    completionTokens: number
    cachedTokens: number
    costUsd: number
    latencyMs: number
  }
}

export interface AgentSnapshot {
  sessionId: string
  visualState: AgentVisualState
  stateLabel: string
  stateDescription: string
  focusPanel: FocusPanel
  targetNodeId: string | null
  activeModelId: string
  fallbackModelId: string
  models: ModelOption[]
  cacheStatus: 'HIT' | 'MISS'
  cacheHitRate: number
  latencyMs: number
  tokensPerSec: number
  telemetrySeries: TelemetryPoint[]
  mcpNodes: McpNodeStatus[]
  files: FileActivityItem[]
  emails: MailItem[]
  highlightedMailId: string | null
  logs: LogEntry[]
  billing: BillingSnapshot
  pendingApproval: PendingApproval | null
  messages: ChatMessage[]
  chats?: ChatSummary[]
  activeChatId?: string | null
  ollama?: OllamaStatus
  workspaceRoot?: string
  readAccess?: 'unrestricted_except_secrets' | 'workspace_only'
}

// ============================================================
// Cliente → Servidor (ClientWsMessage)
// ============================================================

export type ClientWsMessage =
  | WsEnvelope<
      'session.init',
      {
        client: string
        version: string
        mode: WsUiMode
      }
    >
  | WsEnvelope<'session.ping', { sentAt: number }>
  | WsEnvelope<
      'command.submit',
      {
        commandId: string
        prompt: string
        mode: 'tactical' | 'utility'
        modelId: string
      }
    >
  | WsEnvelope<'command.cancel', { commandId: string }>
  | WsEnvelope<
      'approval.respond',
      {
        approvalId: string
        decision: 'approve' | 'reject'
        comment?: string
      }
    >
  | WsEnvelope<
      'config.mcp.update',
      {
        source: 'simple' | 'json'
        servers: Record<string, McpServerConfig>
      }
    >
  | WsEnvelope<
      'config.model.select',
      {
        primaryModelId: string
        fallbackModelId?: string
      }
    >
  | WsEnvelope<'config.ollama.refresh', Record<string, never>>
  | WsEnvelope<'billing.refresh', Record<string, never>>
  | WsEnvelope<'config.workspace.update', { workspaceRoot: string }>
  | WsEnvelope<'chat.create', { title?: string; modelId?: string }>
  | WsEnvelope<'chat.select', { chatId: string }>
  | WsEnvelope<'chat.rename', { chatId: string; title: string }>
  | WsEnvelope<'chat.delete', { chatId: string }>
  | WsEnvelope<'chat.message.edit', { chatId: string; messageId: string; content: string }>
  | WsEnvelope<'ui.mode.change', { mode: WsUiMode }>
  | WsEnvelope<
      'debug.trigger_state',
      {
        state: AgentVisualState
        targetNodeId?: string
      }
    >

// ============================================================
// Servidor → Cliente (ServerWsEvent)
// ============================================================

export type ServerWsEvent =
  | WsEnvelope<
      'connection.ready',
      {
        protocolVersion: string
        mode: TransportMode
      }
    >
  | WsEnvelope<'snapshot.state', AgentSnapshot>
  | WsEnvelope<
      'state.changed',
      {
        state: AgentVisualState
        label: string
        description: string
        focusPanel?: FocusPanel
        targetNodeId?: string | null
      }
    >
  | WsEnvelope<
      'reasoning.delta',
      {
        chunk: string
        elapsedMs: number
        reasoningTokens: number
      }
    >
  | WsEnvelope<
      'assistant.delta',
      {
        messageId: string
        chunk: string
      }
    >
  | WsEnvelope<
      'assistant.done',
      {
        messageId: string
        usage: {
          promptTokens: number
          completionTokens: number
          cachedTokens: number
          costUsd: number
          latencyMs: number
        }
      }
    >
  | WsEnvelope<
      'tool.start',
      {
        toolCallId: string
        mcpServer: string
        toolName: string
        category: ToolCategory
        argsSummary: string
      }
    >
  | WsEnvelope<
      'tool.end',
      {
        toolCallId: string
        status: 'ok' | 'error'
        durationMs: number
        resultSummary: string
        diff?: {
          path: string
          added: number
          removed: number
        }
      }
    >
  | WsEnvelope<'file.activity', FileActivityItem>
  | WsEnvelope<
      'mail.updated',
      {
        emails: MailItem[]
        highlightedId?: string | null
      }
    >
  | WsEnvelope<'approval.required', PendingApproval>
  | WsEnvelope<
      'mcp.status',
      {
        servers: McpNodeStatus[]
        validation?: {
          valid: boolean
          message: string
        }
      }
    >
  | WsEnvelope<
      'models.updated',
      {
        models: ModelOption[]
        ollama: OllamaStatus
        activeModelId: string
        fallbackModelId: string
      }
    >
  | WsEnvelope<
      'workspace.updated',
      {
        workspaceRoot: string
        readAccess: 'unrestricted_except_secrets' | 'workspace_only'
        valid: boolean
        message: string
      }
    >
  | WsEnvelope<'chats.updated', { chats: ChatSummary[]; activeChatId: string | null }>
  | WsEnvelope<'chat.messages', { chatId: string; messages: ChatMessage[] }>
  | WsEnvelope<
      'telemetry.tick',
      {
        latencyMs: number
        tokensPerSec: number
        cacheHitRate: number
        cacheStatus: 'HIT' | 'MISS'
        seriesPoint: TelemetryPoint
      }
    >
  | WsEnvelope<'billing.updated', BillingSnapshot>
  | WsEnvelope<
      'log.append',
      {
        level: LogLevel
        message: string
        timestamp: string
      }
    >
  | WsEnvelope<
      'error.occurred',
      {
        code: string
        message: string
        recoverable: boolean
        fallbackModel?: string
        retryInMs?: number
      }
    >

export function createEnvelope<const TType extends string, const TPayload>(
  type: TType,
  sessionId: string,
  payload: TPayload,
  commandId?: string
): WsEnvelope<TType, TPayload> {
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2, 10)}`
  return {
    eventId: id,
    sessionId,
    ...(commandId ? { commandId } : {}),
    timestamp: new Date().toISOString(),
    type,
    payload,
  }
}
