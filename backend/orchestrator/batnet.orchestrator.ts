import { createEnvelope, type ClientWsMessage, type ServerWsEvent } from '../contracts/batnet-ws.js'
import type { ApprovalGate } from '../agent/approval-gate.js'
import type { BatnetAgentRunner } from '../agent/runner.js'
import type { FileActivityRepository } from '../db/repositories/file-activity.repository.js'
import type { McpClientManager } from '../mcp/client-manager.js'
import type { ModelProviderService } from '../providers/model-factory.js'
import type { ChatService } from '../services/chat.service.js'
import type { ToolLoggerService } from '../services/tool-logger.service.js'
import type { WorkspaceService } from '../services/workspace.service.js'
import { STATE_META, SessionStore } from '../state/session-store.js'

export interface OrchestratorDeps {
  store: SessionStore
  runner: BatnetAgentRunner
  approvalGate: ApprovalGate
  mcpManager: McpClientManager
  providers: ModelProviderService
  chatService: ChatService
  toolLogger: ToolLoggerService
  workspaceService: WorkspaceService
  fileRepo: FileActivityRepository
  broadcast: (event: ServerWsEvent) => void
  sendTo: (event: ServerWsEvent) => void
}

/**
 * Patrón Orquestador:
 * Único punto de coordinación entre el transporte WebSocket y los servicios de dominio
 * (chats SQLite, logs de tools en disco/SQLite, Strands runner, MCPs, proveedores y workspace).
 */
export class BatnetOrchestrator {
  private toolMetaByCallId = new Map<string, { mcpServer: string; toolName: string; category: string }>()

  constructor(private readonly deps: Omit<OrchestratorDeps, 'sendTo'>) {}

  buildHydrationSnapshot() {
    const { store, mcpManager, chatService, fileRepo } = this.deps
    store.mcpNodes = mcpManager.getNodeStatuses()
    store.chats = chatService.listChats()
    store.activeChatId = chatService.getActiveChatId()
    store.messages = chatService.getActiveMessages()
    store.files = fileRepo.listRecent(15)
    return store.toSnapshot()
  }

  async handleMessage(
    message: ClientWsMessage,
    sendTo: (event: ServerWsEvent) => void
  ): Promise<void> {
    const {
      store,
      runner,
      approvalGate,
      mcpManager,
      providers,
      chatService,
      workspaceService,
      broadcast,
    } = this.deps

    switch (message.type) {
      case 'session.init': {
        const log = store.appendLog(
          'OK',
          `Cliente conectado: ${message.payload.client} v${message.payload.version}`
        )
        broadcast(createEnvelope('log.append', store.sessionId, log))
        break
      }

      case 'session.ping': {
        sendTo(
          createEnvelope('telemetry.tick', store.sessionId, {
            latencyMs: store.latencyMs,
            tokensPerSec: store.tokensPerSec,
            cacheHitRate: store.cacheHitRate,
            cacheStatus: store.cacheStatus,
            seriesPoint: {
              timestamp: new Date().toISOString(),
              latencyMs: store.latencyMs,
              tokensPerSec: store.tokensPerSec,
            },
          })
        )
        break
      }

      case 'command.submit': {
        const activeChatId =
          chatService.getActiveChatId() ?? chatService.ensureActiveChat(store.activeModelId).id

        const emittingWithPersistence = (event: ServerWsEvent) => {
          this.handleRunnerEventPersistence(activeChatId, event)
          broadcast(event)
        }

        void runner.run({
          commandId: message.payload.commandId,
          prompt: message.payload.prompt,
          mode: message.payload.mode,
          modelId: message.payload.modelId,
          emit: emittingWithPersistence,
        })
        break
      }

      case 'command.cancel': {
        runner.cancel(message.payload.commandId)
        store.setState('idle', null)
        broadcast(
          createEnvelope(
            'state.changed',
            store.sessionId,
            { state: 'idle', ...STATE_META.idle, targetNodeId: null },
            message.payload.commandId
          )
        )
        break
      }

      case 'approval.respond': {
        const ok = approvalGate.respond(
          message.payload.approvalId,
          message.payload.decision,
          message.payload.comment
        )
        if (!ok) {
          sendTo(
            createEnvelope('error.occurred', store.sessionId, {
              code: 'APPROVAL_NOT_FOUND',
              message: 'La solicitud de aprobación ya expiró o no existe.',
              recoverable: true,
            })
          )
        }
        break
      }

      case 'chat.create': {
        const created = chatService.createChat(message.payload.title, message.payload.modelId ?? store.activeModelId)
        runner.resetConversation([])
        store.chats = chatService.listChats()
        store.activeChatId = created.id
        store.messages = []
        broadcast(createEnvelope('chats.updated', store.sessionId, { chats: store.chats, activeChatId: created.id }))
        broadcast(
          createEnvelope('chat.messages', store.sessionId, {
            chatId: created.id,
            messages: [] as import('../contracts/batnet-ws.js').ChatMessage[],
          })
        )
        const log = store.appendLog('OK', `Nuevo chat creado: ${created.title}`)
        broadcast(createEnvelope('log.append', store.sessionId, log))
        break
      }

      case 'chat.select': {
        const found = chatService.selectChat(message.payload.chatId)
        if (!found) {
          sendTo(
            createEnvelope('error.occurred', store.sessionId, {
              code: 'CHAT_NOT_FOUND',
              message: 'El chat seleccionado no existe.',
              recoverable: true,
            })
          )
          return
        }
        runner.resetConversation(found.messages)
        store.chats = chatService.listChats()
        store.activeChatId = found.chat.id
        store.messages = found.messages
        broadcast(createEnvelope('chats.updated', store.sessionId, { chats: store.chats, activeChatId: found.chat.id }))
        broadcast(createEnvelope('chat.messages', store.sessionId, { chatId: found.chat.id, messages: found.messages }))
        break
      }

      case 'chat.rename': {
        const renamed = chatService.renameChat(message.payload.chatId, message.payload.title)
        if (!renamed) return
        store.chats = chatService.listChats()
        broadcast(
          createEnvelope('chats.updated', store.sessionId, {
            chats: store.chats,
            activeChatId: chatService.getActiveChatId(),
          })
        )
        const log = store.appendLog('OK', `Chat renombrado a "${renamed.title}"`)
        broadcast(createEnvelope('log.append', store.sessionId, log))
        break
      }

      case 'chat.delete': {
        const result = chatService.deleteChat(message.payload.chatId, store.activeModelId)
        runner.resetConversation(result.messages)
        store.chats = result.chats
        store.activeChatId = result.activeChatId
        store.messages = result.messages
        broadcast(
          createEnvelope('chats.updated', store.sessionId, {
            chats: result.chats,
            activeChatId: result.activeChatId,
          })
        )
        broadcast(
          createEnvelope('chat.messages', store.sessionId, {
            chatId: result.activeChatId,
            messages: result.messages,
          })
        )
        const log = store.appendLog('OK', 'Chat eliminado de SQLite')
        broadcast(createEnvelope('log.append', store.sessionId, log))
        break
      }

      case 'chat.message.edit': {
        const updatedMessages = chatService.editMessage(
          message.payload.chatId,
          message.payload.messageId,
          message.payload.content
        )
        if (!updatedMessages) return
        if (chatService.getActiveChatId() === message.payload.chatId) {
          store.messages = updatedMessages
          runner.resetConversation(updatedMessages)
        }
        store.chats = chatService.listChats()
        broadcast(
          createEnvelope('chat.messages', store.sessionId, {
            chatId: message.payload.chatId,
            messages: updatedMessages,
          })
        )
        const log = store.appendLog('OK', 'Mensaje editado en SQLite')
        broadcast(createEnvelope('log.append', store.sessionId, log))
        break
      }

      case 'config.mcp.update': {
        const validation = await mcpManager.applyConfigs(message.payload.servers, true)
        store.mcpNodes = mcpManager.getNodeStatuses()
        broadcast(
          createEnvelope('mcp.status', store.sessionId, {
            servers: store.mcpNodes,
            validation,
          })
        )
        const log = store.appendLog(validation.valid ? 'OK' : 'ERROR', validation.message)
        broadcast(createEnvelope('log.append', store.sessionId, log))
        break
      }

      case 'config.model.select': {
        store.activeModelId = message.payload.primaryModelId
        if (message.payload.fallbackModelId) {
          store.fallbackModelId = message.payload.fallbackModelId
        }
        workspaceService.setModels(store.activeModelId, message.payload.fallbackModelId)
        const activeChatId = chatService.getActiveChatId()
        if (activeChatId) chatService.updateChatModel(activeChatId, store.activeModelId)
        const log = store.appendLog(
          'OK',
          `Modelo activo cambiado a ${message.payload.primaryModelId}`
        )
        broadcast(createEnvelope('log.append', store.sessionId, log))
        break
      }

      case 'config.ollama.refresh': {
        await Promise.all([providers.refreshOpenRouterModels(), providers.refreshOllama()])
        const ollama = providers.getOllamaStatus()
        const models = providers.getAllModels()
        store.setModels(models, ollama)
        broadcast(
          createEnvelope('models.updated', store.sessionId, {
            models,
            ollama,
            activeModelId: store.activeModelId,
            fallbackModelId: store.fallbackModelId,
          })
        )
        const log = store.appendLog(
          ollama.available ? 'OK' : 'RAZONANDO',
          ollama.available
            ? `Ollama en línea: ${ollama.models.length} modelos · OpenRouter: ${models.length - ollama.models.length}`
            : `Ollama no disponible en ${ollama.baseUrl}`
        )
        broadcast(createEnvelope('log.append', store.sessionId, log))
        break
      }

      case 'billing.refresh': {
        const realBilling = await providers.fetchRealBilling()
        store.setBillingSnapshot(realBilling)
        broadcast(createEnvelope('billing.updated', store.sessionId, store.billing))
        const log = store.appendLog(
          realBilling.source === 'openrouter' ? 'OK' : 'ERROR',
          realBilling.source === 'openrouter'
            ? 'Créditos y consumo sincronizados desde OpenRouter'
            : realBilling.error || 'No se pudo consultar OpenRouter'
        )
        broadcast(createEnvelope('log.append', store.sessionId, log))
        break
      }

      case 'config.workspace.update': {
        const result = await workspaceService.updateWorkspaceRoot(message.payload.workspaceRoot)
        if (result.valid) {
          store.setWorkspaceRoot(result.workspaceRoot)
          runner.refreshWorkspacePrompt()
          broadcast(
            createEnvelope('workspace.updated', store.sessionId, {
              workspaceRoot: result.workspaceRoot,
              readAccess: store.readAccess,
              valid: true,
              message: result.message,
            })
          )
          const log = store.appendLog('OK', `Directorio de escritura actualizado: ${result.workspaceRoot}`)
          broadcast(createEnvelope('log.append', store.sessionId, log))
        } else {
          sendTo(
            createEnvelope('workspace.updated', store.sessionId, {
              workspaceRoot: result.workspaceRoot,
              readAccess: store.readAccess,
              valid: false,
              message: result.message,
            })
          )
          const log = store.appendLog('ERROR', `Directorio inválido: ${result.message}`)
          broadcast(createEnvelope('log.append', store.sessionId, log))
        }
        break
      }

      case 'ui.mode.change': {
        const log = store.appendLog('OK', `Modo UI: ${message.payload.mode}`)
        broadcast(createEnvelope('log.append', store.sessionId, log))
        break
      }

      case 'debug.trigger_state': {
        store.setState(message.payload.state, message.payload.targetNodeId ?? null)
        broadcast(
          createEnvelope('state.changed', store.sessionId, {
            state: message.payload.state,
            ...STATE_META[message.payload.state],
            targetNodeId: message.payload.targetNodeId ?? null,
          })
        )
        break
      }
    }
  }

  private handleRunnerEventPersistence(chatId: string, event: ServerWsEvent): void {
    const { store, toolLogger, fileRepo, chatService, broadcast } = this.deps

    if (event.type === 'tool.start') {
      this.toolMetaByCallId.set(event.payload.toolCallId, {
        mcpServer: event.payload.mcpServer,
        toolName: event.payload.toolName,
        category: event.payload.category,
      })
      void toolLogger.logStart({
        chatId,
        commandId: event.commandId ?? null,
        toolCallId: event.payload.toolCallId,
        mcpServer: event.payload.mcpServer,
        toolName: event.payload.toolName,
        category: event.payload.category,
        argsSummary: event.payload.argsSummary,
      })
    } else if (event.type === 'tool.end') {
      const meta = this.toolMetaByCallId.get(event.payload.toolCallId) ?? {
        mcpServer: 'mcp',
        toolName: 'tool',
        category: 'generic',
      }
      this.toolMetaByCallId.delete(event.payload.toolCallId)
      void toolLogger.logEnd({
        chatId,
        commandId: event.commandId ?? null,
        toolCallId: event.payload.toolCallId,
        mcpServer: meta.mcpServer,
        toolName: meta.toolName,
        category: meta.category,
        status: event.payload.status,
        durationMs: event.payload.durationMs,
        resultSummary: event.payload.resultSummary,
        diff: event.payload.diff,
      })
    } else if (event.type === 'file.activity') {
      try {
        fileRepo.append(chatId, event.payload)
      } catch (err) {
        console.error('[BATNET] Error guardando file_activity en SQLite:', err)
      }
    } else if (event.type === 'assistant.done') {
      store.chats = chatService.listChats()
      broadcast(
        createEnvelope('chats.updated', store.sessionId, {
          chats: store.chats,
          activeChatId: chatService.getActiveChatId(),
        })
      )
    }
  }
}
