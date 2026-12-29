import { computed, reactive, ref } from 'vue'
import {
  createEnvelope,
  type AgentVisualState,
  type BillingSnapshot,
  type ChatMessage,
  type ChatSummary,
  type ConnectionStatus,
  type FileActivityItem,
  type FocusPanel,
  type LogEntry,
  type MailItem,
  type McpNodeStatus,
  type McpServerConfig,
  type ModelOption,
  type OllamaStatus,
  type PendingApproval,
  type ServerWsEvent,
  type TacticalRouteName,
  type TelemetryPoint,
  type TransportMode,
  type UiExperienceMode,
  type WsUiMode,
} from '../types/batnet-ws'
import { createBatnetTransport } from '../services/ws/createTransport'
import { MockWebSocketTransport } from '../services/ws/MockWebSocketTransport'
import type { BatnetTransport } from '../services/ws/BatnetTransport'

const transport: BatnetTransport = createBatnetTransport()

const state = reactive({
  initialized: false,
  sessionId: 'sim-session-094',
  transportMode: transport.mode as TransportMode,
  connectionStatus: 'disconnected' as ConnectionStatus,
  experienceMode: 'aura' as UiExperienceMode,
  activeRoute: 'tactical' as TacticalRouteName,
  visualState: 'idle' as AgentVisualState,
  stateLabel: 'REPOSO (IDLE)',
  stateDescription: 'Rotación orbital lenta en azul acero. Paneles laterales atenuados al 65% de opacidad.',
  focusPanel: null as FocusPanel,
  targetNodeId: null as string | null,
  workspaceRoot: '',
  readAccess: 'unrestricted_except_secrets' as 'unrestricted_except_secrets' | 'workspace_only',
  workspaceFeedback: null as { valid: boolean; message: string } | null,
  activeModelId: 'deepseek/deepseek-r1',
  fallbackModelId: 'anthropic/claude-3.7-sonnet',
  models: [] as ModelOption[],
  ollama: {
    available: false,
    baseUrl: 'http://127.0.0.1:11434',
    models: [],
  } as OllamaStatus,
  cacheStatus: 'MISS' as 'HIT' | 'MISS',
  cacheHitRate: 0,
  latencyMs: 0,
  tokensPerSec: 0,
  telemetrySeries: [] as TelemetryPoint[],
  mcpNodes: [] as McpNodeStatus[],
  mcpValidation: null as { valid: boolean; message: string } | null,
  files: [] as FileActivityItem[],
  emails: [] as MailItem[],
  highlightedMailId: null as string | null,
  logs: [] as LogEntry[],
  billing: {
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
  } as BillingSnapshot,
  pendingApproval: null as PendingApproval | null,
  lastError: null as { code: string; message: string; fallbackModel?: string; retryInMs?: number } | null,
  reasoningTokens: 0,
  reasoningElapsedMs: 0,
  reasoningChunk: '',
  activeCommandId: null as string | null,
  messages: [] as ChatMessage[],
  chats: [] as ChatSummary[],
  activeChatId: null as string | null,
  pulseBoost: 0,
})

const started = ref(false)
let unsubEvent: (() => void) | null = null
let unsubStatus: (() => void) | null = null

function hhmmss(date = new Date()): string {
  return date.toTimeString().slice(0, 8)
}

function handleServerEvent(event: ServerWsEvent): void {
  state.sessionId = event.sessionId

  switch (event.type) {
    case 'connection.ready':
      state.transportMode = event.payload.mode
      break

    case 'snapshot.state':
      state.visualState = event.payload.visualState
      state.stateLabel = event.payload.stateLabel
      state.stateDescription = event.payload.stateDescription
      state.focusPanel = event.payload.focusPanel
      state.targetNodeId = event.payload.targetNodeId
      if (event.payload.workspaceRoot) {
        state.workspaceRoot = event.payload.workspaceRoot
      }
      if (event.payload.readAccess) {
        state.readAccess = event.payload.readAccess
      }
      state.activeModelId = event.payload.activeModelId
      state.fallbackModelId = event.payload.fallbackModelId
      state.models = event.payload.models
      if (event.payload.ollama) {
        state.ollama = event.payload.ollama
      }
      state.cacheStatus = event.payload.cacheStatus
      state.cacheHitRate = event.payload.cacheHitRate
      state.latencyMs = event.payload.latencyMs
      state.tokensPerSec = event.payload.tokensPerSec
      state.telemetrySeries = event.payload.telemetrySeries
      state.mcpNodes = event.payload.mcpNodes
      state.files = event.payload.files
      state.emails = event.payload.emails
      state.highlightedMailId = event.payload.highlightedMailId
      state.logs = event.payload.logs
      state.billing = event.payload.billing
      state.pendingApproval = event.payload.pendingApproval
      state.messages = event.payload.messages
      if (event.payload.chats) {
        state.chats = event.payload.chats
      }
      if (event.payload.activeChatId !== undefined) {
        state.activeChatId = event.payload.activeChatId
      }
      state.initialized = true
      break

    case 'state.changed':
      state.visualState = event.payload.state
      state.stateLabel = event.payload.label
      state.stateDescription = event.payload.description
      state.focusPanel = event.payload.focusPanel ?? null
      state.targetNodeId = event.payload.targetNodeId ?? null
      if (event.payload.state !== 'approval_required') {
        state.pendingApproval = null
      }
      if (event.payload.state === 'reasoning') {
        state.reasoningTokens = 0
        state.reasoningElapsedMs = 0
        state.reasoningChunk = ''
      }
      if (event.payload.state !== 'error_fallback') {
        state.lastError = null
      }
      if (event.payload.state === 'idle') {
        state.activeCommandId = null
      }
      break

    case 'reasoning.delta':
      state.reasoningChunk = event.payload.chunk
      state.reasoningElapsedMs = event.payload.elapsedMs
      state.reasoningTokens = event.payload.reasoningTokens
      break

    case 'tool.start': {
      const targetMsg = ensureStreamingAssistantMessage()
      targetMsg.tools.push({
        toolCallId: event.payload.toolCallId,
        mcpServer: event.payload.mcpServer,
        toolName: event.payload.toolName,
        category: event.payload.category,
        status: 'running',
        summary: event.payload.argsSummary,
      })
      break
    }

    case 'tool.end': {
      for (let i = state.messages.length - 1; i >= 0; i -= 1) {
        const chip = state.messages[i].tools.find((t) => t.toolCallId === event.payload.toolCallId)
        if (chip) {
          chip.status = event.payload.status
          chip.summary = event.payload.diff
            ? `${event.payload.diff.path} (+${event.payload.diff.added}/-${event.payload.diff.removed})`
            : event.payload.resultSummary
          break
        }
      }
      break
    }

    case 'assistant.delta': {
      let msg = state.messages.find((m) => m.id === event.payload.messageId)
      if (!msg) {
        msg = state.messages.find((m) => m.role === 'assistant' && m.streaming)
        if (msg) {
          msg.id = event.payload.messageId
        } else {
          msg = {
            id: event.payload.messageId,
            role: 'assistant',
            content: '',
            timestamp: hhmmss(),
            streaming: true,
            tools: [],
          }
          state.messages.push(msg)
        }
      }
      msg.content += event.payload.chunk
      break
    }

    case 'assistant.done': {
      const msg = state.messages.find((m) => m.id === event.payload.messageId)
      if (msg) {
        msg.streaming = false
        msg.usage = event.payload.usage
      }
      break
    }

    case 'file.activity':
      state.files = [event.payload, ...state.files.filter((f) => f.id !== event.payload.id)].slice(0, 8)
      break

    case 'mail.updated':
      // Panel COMMS // CORREO retirado de la UI; ignorar silenciosamente eventos heredados.
      break

    case 'approval.required':
      state.pendingApproval = event.payload
      break

    case 'mcp.status':
      state.mcpNodes = event.payload.servers
      state.mcpValidation = event.payload.validation ?? null
      if (event.payload.validation?.valid) {
        state.pulseBoost = Date.now()
      }
      break

    case 'models.updated':
      state.models = event.payload.models
      state.ollama = event.payload.ollama
      state.activeModelId = event.payload.activeModelId
      state.fallbackModelId = event.payload.fallbackModelId
      break

    case 'workspace.updated':
      state.workspaceRoot = event.payload.workspaceRoot
      state.readAccess = event.payload.readAccess
      state.workspaceFeedback = {
        valid: event.payload.valid,
        message: event.payload.message,
      }
      break

    case 'chats.updated':
      state.chats = event.payload.chats
      state.activeChatId = event.payload.activeChatId
      break

    case 'chat.messages':
      if (state.activeChatId === event.payload.chatId || !state.activeChatId) {
        state.activeChatId = event.payload.chatId
        state.messages = event.payload.messages
      }
      break

    case 'telemetry.tick':
      state.latencyMs = event.payload.latencyMs
      state.tokensPerSec = event.payload.tokensPerSec
      state.cacheHitRate = event.payload.cacheHitRate
      state.cacheStatus = event.payload.cacheStatus
      state.telemetrySeries = [...state.telemetrySeries.slice(-15), event.payload.seriesPoint]
      break

    case 'billing.updated':
      state.billing = event.payload
      break

    case 'log.append':
      state.logs = [
        {
          id: event.eventId,
          level: event.payload.level,
          message: event.payload.message,
          timestamp: event.payload.timestamp,
        },
        ...state.logs,
      ].slice(0, 30)
      break

    case 'error.occurred':
      state.lastError = {
        code: event.payload.code,
        message: event.payload.message,
        fallbackModel: event.payload.fallbackModel,
        retryInMs: event.payload.retryInMs,
      }
      break
  }
}

function ensureStreamingAssistantMessage(): ChatMessage {
  const existing = [...state.messages].reverse().find((m) => m.role === 'assistant' && m.streaming)
  if (existing) return existing

  const created: ChatMessage = {
    id: `asst-pending-${Date.now()}`,
    role: 'assistant',
    content: '',
    timestamp: hhmmss(),
    streaming: true,
    tools: [],
  }
  state.messages.push(created)
  return created
}

function initConnection(): void {
  if (started.value) return
  started.value = true

  unsubStatus = transport.onStatusChange((status) => {
    state.connectionStatus = status
  })
  unsubEvent = transport.onEvent(handleServerEvent)

  void transport.connect().then(() => {
    transport.send(
      createEnvelope('session.init', state.sessionId, {
        client: 'batnet-vue3-ui',
        version: '1.0.0',
        mode: state.activeRoute,
      })
    )
  })
}

function submitCommand(rawPrompt: string, mode?: 'tactical' | 'utility'): void {
  const prompt = rawPrompt.trim()
  if (!prompt) return

  const commandId = `cmd-${Date.now()}`
  const effectiveMode: 'tactical' | 'utility' =
    mode ?? (state.experienceMode === 'utility' ? 'utility' : 'tactical')

  state.activeCommandId = commandId
  state.messages.push({
    id: `op-${Date.now()}`,
    role: 'operator',
    content: prompt,
    timestamp: hhmmss(),
    tools: [],
  })

  transport.send(
    createEnvelope(
      'command.submit',
      state.sessionId,
      {
        commandId,
        prompt,
        mode: effectiveMode,
        modelId: state.activeModelId,
      },
      commandId
    )
  )
}

function cancelCommand(): void {
  const commandId = state.activeCommandId ?? `cmd-cancel-${Date.now()}`
  for (const msg of state.messages) {
    if (msg.streaming) msg.streaming = false
  }
  transport.send(createEnvelope('command.cancel', state.sessionId, { commandId }, commandId))
}

function respondApproval(decision: 'approve' | 'reject', comment?: string): void {
  if (!state.pendingApproval) return
  transport.send(
    createEnvelope('approval.respond', state.sessionId, {
      approvalId: state.pendingApproval.approvalId,
      decision,
      comment,
    })
  )
}

function triggerDebugState(nextState: AgentVisualState, targetNodeId?: string): void {
  transport.send(
    createEnvelope('debug.trigger_state', state.sessionId, {
      state: nextState,
      targetNodeId,
    })
  )
}

function updateMcpConfig(source: 'simple' | 'json', servers: Record<string, McpServerConfig>): void {
  transport.send(
    createEnvelope('config.mcp.update', state.sessionId, {
      source,
      servers,
    })
  )
}

function selectModel(primaryModelId: string, fallbackModelId?: string): void {
  state.activeModelId = primaryModelId
  if (fallbackModelId) state.fallbackModelId = fallbackModelId
  transport.send(
    createEnvelope('config.model.select', state.sessionId, {
      primaryModelId,
      fallbackModelId,
    })
  )
}

function refreshOllamaModels(): void {
  transport.send(createEnvelope('config.ollama.refresh', state.sessionId, {}))
}

function refreshBilling(): void {
  transport.send(createEnvelope('billing.refresh', state.sessionId, {}))
}

function updateWorkspaceRoot(workspaceRoot: string): void {
  state.workspaceFeedback = null
  transport.send(createEnvelope('config.workspace.update', state.sessionId, { workspaceRoot }))
}

function createChat(title?: string): void {
  transport.send(
    createEnvelope('chat.create', state.sessionId, {
      title,
      modelId: state.activeModelId,
    })
  )
}

function selectChat(chatId: string): void {
  transport.send(createEnvelope('chat.select', state.sessionId, { chatId }))
}

function renameChat(chatId: string, title: string): void {
  transport.send(createEnvelope('chat.rename', state.sessionId, { chatId, title }))
}

function deleteChat(chatId: string): void {
  transport.send(createEnvelope('chat.delete', state.sessionId, { chatId }))
}

function editMessage(chatId: string, messageId: string, content: string): void {
  transport.send(
    createEnvelope('chat.message.edit', state.sessionId, { chatId, messageId, content })
  )
}

function notifyUiModeChange(mode: WsUiMode): void {
  state.activeRoute = mode
  transport.send(createEnvelope('ui.mode.change', state.sessionId, { mode }))
}

function setExperienceMode(mode: UiExperienceMode): void {
  state.experienceMode = mode
  if (mode === 'utility') {
    notifyUiModeChange('utility')
  } else if (state.activeRoute === 'utility') {
    notifyUiModeChange('tactical')
  }
}

function toggleCacheStatus(): void {
  if (transport instanceof MockWebSocketTransport) {
    transport.toggleCacheStatus()
  }
}

function disposeConnection(): void {
  unsubEvent?.()
  unsubStatus?.()
  unsubEvent = null
  unsubStatus = null
  transport.disconnect()
  started.value = false
}

export function useBatnetSocket() {
  const activeModel = computed(() =>
    state.models.find((m) => m.id === state.activeModelId) ?? state.models[0] ?? null
  )
  const healthyMcpCount = computed(
    () => state.mcpNodes.filter((n) => n.status === 'ok' || n.status === 'protected').length
  )
  const isBusy = computed(
    () => state.visualState !== 'idle' && state.visualState !== 'error_fallback'
  )

  return {
    state,
    activeModel,
    healthyMcpCount,
    isBusy,
    initConnection,
    disposeConnection,
    submitCommand,
    cancelCommand,
    respondApproval,
    triggerDebugState,
    updateMcpConfig,
    selectModel,
    refreshOllamaModels,
    refreshBilling,
    updateWorkspaceRoot,
    createChat,
    selectChat,
    renameChat,
    deleteChat,
    editMessage,
    notifyUiModeChange,
    setExperienceMode,
    toggleCacheStatus,
  }
}
