import { Agent, Message, SlidingWindowConversationManager, TextBlock, type Tool } from '@strands-agents/sdk'
import { createEnvelope, type ChatMessage, type ChatToolChip, type ServerWsEvent } from '../contracts/batnet-ws.js'
import type { AppEnv } from '../config/env.js'
import type { McpClientManager } from '../mcp/client-manager.js'
import type { ModelProviderService } from '../providers/model-factory.js'
import type { ChatService } from '../services/chat.service.js'
import { STATE_META, SessionStore, hhmmss } from '../state/session-store.js'
import type { ToolRegistryManager } from '../tools/registry.js'
import type { ToolExecutionContext } from '../tools/types.js'
import type { ApprovalGate } from './approval-gate.js'
import { createMappedStreamState, mapStrandsEvent } from './event-mapper.js'
import { buildBatnetSystemPrompt } from './prompts.js'

export interface RunCommandOptions {
  commandId: string
  prompt: string
  mode: 'tactical' | 'utility'
  modelId: string
  emit: (event: ServerWsEvent) => void
}

/**
 * Orquestador principal de BATNET basado 100% en Strands Agents (TypeScript).
 * - Instancia persistente de `Agent` con `SlidingWindowConversationManager`.
 * - Cambio dinámico de modelo entre OpenRouter y Ollama local.
 * - Lectura libre segura + escritura restringida al `workspaceRoot` dinámico.
 * - Recarga en caliente de herramientas MCP externas en `agent.toolRegistry`.
 */
export class BatnetAgentRunner {
  private readonly env: AppEnv
  private readonly store: SessionStore
  private readonly registry: ToolRegistryManager
  private readonly mcpManager: McpClientManager
  private readonly providers: ModelProviderService
  private readonly approvalGate: ApprovalGate
  private readonly chatService: ChatService

  private agent: Agent | null = null
  private externalToolNames = new Set<string>()
  private activeEmitter: ((event: ServerWsEvent) => void) | null = null
  private activeCommandId: string | null = null
  private activeController: AbortController | null = null
  private unsubMcp: (() => void) | null = null

  constructor(deps: {
    env: AppEnv
    store: SessionStore
    registry: ToolRegistryManager
    mcpManager: McpClientManager
    providers: ModelProviderService
    approvalGate: ApprovalGate
    chatService: ChatService
  }) {
    this.env = deps.env
    this.store = deps.store
    this.registry = deps.registry
    this.mcpManager = deps.mcpManager
    this.providers = deps.providers
    this.approvalGate = deps.approvalGate
    this.chatService = deps.chatService

    this.unsubMcp = this.mcpManager.onToolsChanged((nextTools) => {
      this.syncExternalMcpTools(nextTools)
    })
  }

  /** Actualiza el system prompt del agente persistente cuando cambia el directorio de escritura. */
  refreshWorkspacePrompt(): void {
    if (this.agent) {
      this.agent.systemPrompt = buildBatnetSystemPrompt(this.store.workspaceRoot)
    }
  }

  /** Rehidrata el historial del agente Strands al cambiar, crear, eliminar o editar un chat. */
  resetConversation(history: ChatMessage[]): void {
    if (!this.agent) return
    this.agent.messages = history.map(
      (m) =>
        new Message({
          role: m.role === 'operator' ? 'user' : 'assistant',
          content: [new TextBlock(m.content)],
        })
    )
  }

  private buildToolContext(): ToolExecutionContext {
    const emitCurrent = (event: ServerWsEvent) => {
      this.activeEmitter?.(event)
    }

    return {
      getWorkspaceRoot: () => this.store.workspaceRoot,
      dataDir: this.env.DATA_DIR_ABS,
      commandTimeoutMs: this.env.COMMAND_TIMEOUT_MS,
      webSearchApiKey: this.env.WEB_SEARCH_API_KEY,
      webSearchProvider: this.env.WEB_SEARCH_PROVIDER,
      requestApproval: async (proposal, signal) => {
        const sessionId = this.store.sessionId
        const commandId = this.activeCommandId ?? undefined
        const approvalId = `apr-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`
        const fullApproval = { approvalId, ...proposal }
        this.store.pendingApproval = fullApproval
        this.store.setState('approval_required', proposal.mcpServer)

        const controllerSignal = this.activeController?.signal
        const combinedSignal =
          controllerSignal && signal
            ? AbortSignal.any([controllerSignal, signal])
            : signal ?? controllerSignal

        return this.approvalGate.request(
          fullApproval,
          (apr) => {
            emitCurrent(
              createEnvelope(
                'state.changed',
                sessionId,
                {
                  state: 'approval_required',
                  ...STATE_META.approval_required,
                  targetNodeId: apr.mcpServer,
                },
                commandId
              )
            )
            emitCurrent(createEnvelope('approval.required', sessionId, apr, commandId))
            const log = this.store.appendLog(
              'ERROR',
              `Aprobación requerida: ${apr.mcpServer}.${apr.toolName} (${apr.targetPath})`
            )
            emitCurrent(createEnvelope('log.append', sessionId, log, commandId))
          },
          combinedSignal
        )
      },
      emitFileActivity: (item) => {
        const entry = this.store.recordFileActivity(item)
        emitCurrent(
          createEnvelope('file.activity', this.store.sessionId, entry, this.activeCommandId ?? undefined)
        )
      },
      emitLog: (level, message) => {
        const entry = this.store.appendLog(level, message)
        emitCurrent(
          createEnvelope('log.append', this.store.sessionId, entry, this.activeCommandId ?? undefined)
        )
      },
    }
  }

  private ensureAgent(modelId: string): Agent {
    const model = this.providers.resolveModel(modelId)

    if (!this.agent) {
      const localTools = this.registry.buildSdkTools(this.buildToolContext())
      const mcpTools = this.mcpManager.getLoadedTools()
      this.externalToolNames = new Set(mcpTools.map((t) => t.name))

      this.agent = new Agent({
        name: 'BATNET',
        model,
        systemPrompt: buildBatnetSystemPrompt(this.store.workspaceRoot),
        tools: [...localTools, ...mcpTools],
        conversationManager: new SlidingWindowConversationManager({ windowSize: 40 }),
        sortTools: true,
        printer: false,
      })
      return this.agent
    }

    this.agent.model = model
    this.agent.systemPrompt = buildBatnetSystemPrompt(this.store.workspaceRoot)
    return this.agent
  }

  private syncExternalMcpTools(nextTools: Tool[]): void {
    if (!this.agent) return
    const nextNames = new Set(nextTools.map((t) => t.name))

    for (const prevName of this.externalToolNames) {
      if (!nextNames.has(prevName)) {
        this.agent.toolRegistry.remove(prevName)
      }
    }
    if (nextTools.length > 0) {
      this.agent.toolRegistry.addOrReplace(nextTools)
    }
    this.externalToolNames = nextNames
  }

  cancel(commandId?: string): boolean {
    if (commandId && this.activeCommandId && this.activeCommandId !== commandId) {
      return false
    }
    if (this.activeController) {
      this.activeController.abort()
    }
    if (this.agent) {
      this.agent.cancel()
    }
    return Boolean(this.activeController)
  }

  dispose(): void {
    this.cancel()
    this.unsubMcp?.()
    this.unsubMcp = null
  }

  async run(options: RunCommandOptions): Promise<void> {
    const { commandId, prompt, modelId, emit } = options
    const targetModelId = modelId || this.store.activeModelId
    const sessionId = this.store.sessionId
    const messageId = `asst-${Date.now()}`
    const startedAt = Date.now()

    const opMsg: ChatMessage = {
      id: `op-${Date.now()}`,
      role: 'operator',
      content: prompt,
      timestamp: hhmmss(),
      tools: [],
    }
    this.store.appendMessage(opMsg)
    const activeChatId =
      this.chatService.getActiveChatId() ?? this.chatService.ensureActiveChat(targetModelId).id
    this.chatService.recordMessage(activeChatId, opMsg)

    const availability = this.providers.canRunModel(targetModelId)
    if (!availability.ok) {
      const msg = availability.reason ?? 'El proveedor de modelo seleccionado no está disponible.'
      emit(
        createEnvelope(
          'error.occurred',
          sessionId,
          { code: 'PROVIDER_UNAVAILABLE', message: msg, recoverable: true },
          commandId
        )
      )
      const log = this.store.appendLog('ERROR', msg)
      emit(createEnvelope('log.append', sessionId, log, commandId))
      this.store.setState('error_fallback', null)
      emit(
        createEnvelope(
          'state.changed',
          sessionId,
          { state: 'error_fallback', ...STATE_META.error_fallback, targetNodeId: null },
          commandId
        )
      )
      return
    }

    const controller = new AbortController()
    this.activeEmitter = emit
    this.activeCommandId = commandId
    this.activeController = controller

    this.store.setState('reasoning', null)
    emit(
      createEnvelope(
        'state.changed',
        sessionId,
        { state: 'reasoning', ...STATE_META.reasoning, targetNodeId: null },
        commandId
      )
    )
    const startLog = this.store.appendLog(
      'RAZONANDO',
      `[${this.providers.isLocalModel(targetModelId) ? 'OLLAMA' : 'OPENROUTER'}] ${prompt.slice(0, 56)}`
    )
    emit(createEnvelope('log.append', sessionId, startLog, commandId))

    const acc = createMappedStreamState()
    let assistantText = ''
    const executedTools: ChatToolChip[] = []

    try {
      const agent = this.ensureAgent(targetModelId)
      const stream = agent.stream(prompt, { cancelSignal: controller.signal })

      for await (const rawEvent of stream) {
        const mapped = mapStrandsEvent(
          rawEvent,
          { sessionId, commandId, messageId, startedAt, registry: this.registry },
          acc
        )
        for (const wsEvent of mapped) {
          if (wsEvent.type === 'assistant.delta') {
            assistantText += wsEvent.payload.chunk
          }
          if (wsEvent.type === 'tool.start') {
            executedTools.push({
              toolCallId: wsEvent.payload.toolCallId,
              mcpServer: wsEvent.payload.mcpServer,
              toolName: wsEvent.payload.toolName,
              category: wsEvent.payload.category,
              status: 'running',
              summary: wsEvent.payload.argsSummary,
            })
          }
          if (wsEvent.type === 'tool.end') {
            const found = executedTools.find((t) => t.toolCallId === wsEvent.payload.toolCallId)
            if (found) {
              found.status = wsEvent.payload.status
              found.summary = wsEvent.payload.resultSummary
            }
          }
          if (wsEvent.type === 'state.changed') {
            this.store.setState(wsEvent.payload.state, wsEvent.payload.targetNodeId ?? null)
          }
          emit(wsEvent)
        }
      }

      const latencyMs = acc.lastLatencyMs || Date.now() - startedAt
      const { costUsd } = this.store.recordUsage(
        targetModelId,
        acc.promptTokens,
        acc.completionTokens,
        acc.cachedTokens
      )

      const tokPerSec =
        latencyMs > 0 ? Math.round((acc.completionTokens / Math.max(100, latencyMs)) * 1000) : 0
      const point = { timestamp: new Date().toISOString(), latencyMs, tokensPerSec: tokPerSec }
      this.store.recordTelemetry(point)

      if (assistantText) {
        const asstMsg: ChatMessage = {
          id: messageId,
          role: 'assistant',
          content: assistantText,
          timestamp: hhmmss(),
          streaming: false,
          tools: executedTools,
          usage: {
            promptTokens: acc.promptTokens,
            completionTokens: acc.completionTokens,
            cachedTokens: acc.cachedTokens,
            costUsd,
            latencyMs,
          },
        }
        this.store.appendMessage(asstMsg)
        this.chatService.recordMessage(activeChatId, asstMsg)
      }

      emit(
        createEnvelope(
          'assistant.done',
          sessionId,
          {
            messageId,
            usage: {
              promptTokens: acc.promptTokens,
              completionTokens: acc.completionTokens,
              cachedTokens: acc.cachedTokens,
              costUsd,
              latencyMs,
            },
          },
          commandId
        )
      )

      // Refrescar saldo/gasto real desde OpenRouter si se usó un modelo OpenRouter
      if (!this.providers.isLocalModel(targetModelId)) {
        const realBilling = await this.providers.fetchRealBilling()
        this.store.setBillingSnapshot(realBilling)
      } else {
        this.store.setBillingSnapshot(this.store.billing)
      }
      emit(createEnvelope('billing.updated', sessionId, this.store.billing, commandId))

      emit(
        createEnvelope(
          'telemetry.tick',
          sessionId,
          {
            latencyMs,
            tokensPerSec: tokPerSec,
            cacheHitRate: this.store.cacheHitRate,
            cacheStatus: this.store.cacheStatus,
            seriesPoint: point,
          },
          commandId
        )
      )
      this.store.setState('idle', null)
      emit(
        createEnvelope(
          'state.changed',
          sessionId,
          { state: 'idle', ...STATE_META.idle, targetNodeId: null },
          commandId
        )
      )
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error inesperado ejecutando el agente Strands.'
      this.store.setState('error_fallback', null)
      emit(
        createEnvelope(
          'error.occurred',
          sessionId,
          {
            code: controller.signal.aborted ? 'COMMAND_CANCELLED' : 'AGENT_EXECUTION_ERROR',
            message,
            recoverable: true,
            fallbackModel: this.store.fallbackModelId,
            retryInMs: 2000,
          },
          commandId
        )
      )
      const errLog = this.store.appendLog('ERROR', message)
      emit(createEnvelope('log.append', sessionId, errLog, commandId))
      emit(
        createEnvelope(
          'state.changed',
          sessionId,
          { state: 'error_fallback', ...STATE_META.error_fallback, targetNodeId: null },
          commandId
        )
      )
    } finally {
      if (this.activeCommandId === commandId) {
        this.activeCommandId = null
        this.activeController = null
        this.activeEmitter = null
      }
    }
  }
}
