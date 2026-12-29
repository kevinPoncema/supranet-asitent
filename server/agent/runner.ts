import { Agent } from '@strands-agents/sdk'
import { OpenAIModel } from '@strands-agents/sdk/models/openai'
import { createEnvelope, type ServerWsEvent } from '../contracts/batnet-ws.js'
import type { AppEnv } from '../config/env.js'
import type { McpClientManager } from '../mcp/client-manager.js'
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
 * Adaptador fino hacia Strands Agents (TypeScript) + OpenRouter.
 * Encapsula la creación del modelo OpenAI-compatible, registro de herramientas locales
 * y clientes MCP, streaming de eventos y cancelación vía `AbortController`.
 */
export class BatnetAgentRunner {
  private readonly env: AppEnv
  private readonly store: SessionStore
  private readonly registry: ToolRegistryManager
  private readonly mcpManager: McpClientManager
  private readonly approvalGate: ApprovalGate
  private activeControllers = new Map<string, AbortController>()

  constructor(deps: {
    env: AppEnv
    store: SessionStore
    registry: ToolRegistryManager
    mcpManager: McpClientManager
    approvalGate: ApprovalGate
  }) {
    this.env = deps.env
    this.store = deps.store
    this.registry = deps.registry
    this.mcpManager = deps.mcpManager
    this.approvalGate = deps.approvalGate
  }

  cancel(commandId?: string): boolean {
    if (commandId) {
      const controller = this.activeControllers.get(commandId)
      if (!controller) return false
      controller.abort()
      this.activeControllers.delete(commandId)
      return true
    }
    let abortedAny = false
    for (const [id, controller] of this.activeControllers.entries()) {
      controller.abort()
      this.activeControllers.delete(id)
      abortedAny = true
    }
    return abortedAny
  }

  async run(options: RunCommandOptions): Promise<void> {
    const { commandId, prompt, mode, modelId, emit } = options
    const sessionId = this.store.sessionId
    const messageId = `asst-${Date.now()}`
    const startedAt = Date.now()

    this.store.appendMessage({
      id: `op-${Date.now()}`,
      role: 'operator',
      content: prompt,
      timestamp: hhmmss(),
      tools: [],
    })

    // Verificar clave de OpenRouter antes de invocar al modelo
    if (!this.env.OPENROUTER_API_KEY) {
      const msg =
        'Falta OPENROUTER_API_KEY en server/.env. Configúrala para conectar el agente real con OpenRouter (DeepSeek / Claude).'
      emit(
        createEnvelope(
          'error.occurred',
          sessionId,
          { code: 'MISSING_API_KEY', message: msg, recoverable: false },
          commandId
        )
      )
      emit(
        createEnvelope(
          'log.append',
          sessionId,
          { level: 'ERROR', message: msg, timestamp: hhmmss() },
          commandId
        )
      )
      this.store.setState('error_fallback', null)
      emit(
        createEnvelope(
          'state.changed',
          sessionId,
          {
            state: 'error_fallback',
            ...STATE_META.error_fallback,
            targetNodeId: null,
          },
          commandId
        )
      )
      return
    }

    const controller = new AbortController()
    this.activeControllers.set(commandId, controller)

    const toolCtx: ToolExecutionContext = {
      workspaceRoot: this.env.WORKSPACE_ROOT_ABS,
      dataDir: this.env.DATA_DIR_ABS,
      commandTimeoutMs: this.env.COMMAND_TIMEOUT_MS,
      webSearchApiKey: this.env.WEB_SEARCH_API_KEY,
      webSearchProvider: this.env.WEB_SEARCH_PROVIDER,
      requestApproval: async (proposal, signal) => {
        const approvalId = `apr-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`
        const fullApproval = { approvalId, ...proposal }
        this.store.pendingApproval = fullApproval
        this.store.setState('approval_required', proposal.mcpServer)

        const combinedSignal = signal
          ? AbortSignal.any([controller.signal, signal])
          : controller.signal

        return this.approvalGate.request(
          fullApproval,
          (apr) => {
            emit(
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
            emit(createEnvelope('approval.required', sessionId, apr, commandId))
            const log = this.store.appendLog(
              'ERROR',
              `Aprobación requerida: ${apr.mcpServer}.${apr.toolName} (${apr.targetPath})`
            )
            emit(createEnvelope('log.append', sessionId, log, commandId))
          },
          combinedSignal
        )
      },
      emitFileActivity: (item) => {
        const entry = this.store.recordFileActivity(item)
        emit(createEnvelope('file.activity', sessionId, entry, commandId))
      },
      emitLog: (level, message) => {
        const entry = this.store.appendLog(level, message)
        emit(createEnvelope('log.append', sessionId, entry, commandId))
      },
    }

    this.store.setState('reasoning', null)
    emit(
      createEnvelope(
        'state.changed',
        sessionId,
        { state: 'reasoning', ...STATE_META.reasoning, targetNodeId: null },
        commandId
      )
    )
    const startLog = this.store.appendLog('RAZONANDO', `Orden recibida: "${prompt.slice(0, 60)}"`)
    emit(createEnvelope('log.append', sessionId, startLog, commandId))

    const acc = createMappedStreamState()
    let assistantText = ''

    try {
      const model = new OpenAIModel({
        api: 'chat',
        apiKey: this.env.OPENROUTER_API_KEY,
        modelId: modelId || this.store.activeModelId,
        clientConfig: {
          baseURL: this.env.OPENROUTER_BASE_URL,
          defaultHeaders: {
            'HTTP-Referer': this.env.OPENROUTER_SITE_URL,
            'X-Title': this.env.OPENROUTER_APP_NAME,
          },
        },
      })

      const agent = new Agent({
        model,
        systemPrompt: buildBatnetSystemPrompt(this.env.WORKSPACE_ROOT_ABS, mode),
        tools: [...this.registry.buildSdkTools(toolCtx), ...this.mcpManager.getActiveClients()],
        printer: false,
      })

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
          if (wsEvent.type === 'state.changed') {
            this.store.setState(wsEvent.payload.state, wsEvent.payload.targetNodeId ?? null)
          }
          emit(wsEvent)
        }
      }

      const latencyMs = acc.lastLatencyMs || Date.now() - startedAt
      const { costUsd } = this.store.recordUsage(
        modelId || this.store.activeModelId,
        acc.promptTokens,
        acc.completionTokens,
        acc.cachedTokens
      )

      const tokPerSec =
        latencyMs > 0 ? Math.round((acc.completionTokens / Math.max(100, latencyMs)) * 1000) : 0
      const point = { timestamp: new Date().toISOString(), latencyMs, tokensPerSec: tokPerSec }
      this.store.recordTelemetry(point)

      if (assistantText) {
        this.store.appendMessage({
          id: messageId,
          role: 'assistant',
          content: assistantText,
          timestamp: hhmmss(),
          streaming: false,
          tools: [],
          usage: {
            promptTokens: acc.promptTokens,
            completionTokens: acc.completionTokens,
            cachedTokens: acc.cachedTokens,
            costUsd,
            latencyMs,
          },
        })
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
      const message = err instanceof Error ? err.message : 'Error inesperado ejecutando el agente.'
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
      this.activeControllers.delete(commandId)
    }
  }
}
