import http from 'node:http'
import { WebSocket, WebSocketServer } from 'ws'
import { createEnvelope, type ClientWsMessage, type ServerWsEvent } from '../contracts/batnet-ws.js'
import type { AppEnv } from '../config/env.js'
import type { BatnetOrchestrator } from '../orchestrator/batnet.orchestrator.js'
import type { ModelProviderService } from '../providers/model-factory.js'
import type { ChatService } from '../services/chat.service.js'
import type { ToolLoggerService } from '../services/tool-logger.service.js'
import type { SessionStore } from '../state/session-store.js'
import type { ToolRegistryManager } from '../tools/registry.js'

export interface BatnetWsServerHandle {
  server: http.Server
  wss: WebSocketServer
  broadcast: (event: ServerWsEvent) => void
  attachOrchestrator: (orchestrator: BatnetOrchestrator) => void
  close: () => Promise<void>
}

/**
 * Capa fina de transporte HTTP + WebSocket.
 * No contiene lógica de negocio: delega todos los mensajes al `BatnetOrchestrator`.
 */
export function createBatnetWsServer(deps: {
  env: AppEnv
  store: SessionStore
  providers: ModelProviderService
  chatService: ChatService
  toolLogger: ToolLoggerService
  registry: ToolRegistryManager
  onShutdown: () => Promise<void>
}): BatnetWsServerHandle {
  const { env, store, providers, chatService, toolLogger, registry, onShutdown } = deps
  let orchestrator: BatnetOrchestrator | null = null

  const server = http.createServer(async (req, res) => {
    const pathname = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`).pathname

    const sendJson = (code: number, body: unknown) => {
      const json = JSON.stringify(body)
      res.writeHead(code, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(json),
        'Access-Control-Allow-Origin': '*',
      })
      res.end(json)
    }

    if (req.method === 'GET' && (pathname === '/' || pathname === '/api/hola')) {
      sendJson(200, {
        message: 'Hola Mundo',
        service: 'BATNET // NEURAL CORE',
        engine: '@strands-agents/sdk',
        wsPath: env.WS_PATH,
        node: process.version,
        openRouterConfigured: Boolean(env.OPENROUTER_API_KEY),
        ollamaAvailable: providers.getOllamaStatus().available,
        workspaceRoot: store.workspaceRoot,
        readAccess: store.readAccess,
        toolsCount: registry.listMetadata().length,
      })
      return
    }

    if (req.method === 'GET' && pathname === '/api/health') {
      sendJson(200, { status: 'ok', mode: 'live', engine: 'strands', storage: 'sqlite' })
      return
    }

    if (req.method === 'GET' && pathname === '/api/tools') {
      sendJson(200, { tools: registry.listMetadata() })
      return
    }

    if (req.method === 'GET' && pathname === '/api/tool-logs') {
      sendJson(200, { logs: toolLogger.listRecent(50), logsDir: env.LOGS_DIR_ABS })
      return
    }

    if (req.method === 'GET' && pathname === '/api/chats') {
      sendJson(200, { chats: chatService.listChats(), activeChatId: chatService.getActiveChatId() })
      return
    }

    if (req.method === 'GET' && pathname === '/api/workspace') {
      sendJson(200, { workspaceRoot: store.workspaceRoot, readAccess: store.readAccess })
      return
    }

    if (req.method === 'GET' && pathname === '/api/models') {
      await Promise.all([providers.refreshOpenRouterModels(), providers.refreshOllama()])
      const models = providers.getAllModels()
      const ollama = providers.getOllamaStatus()
      store.setModels(models, ollama)
      sendJson(200, { models, ollama, activeModelId: store.activeModelId })
      return
    }

    if (req.method === 'GET' && pathname === '/api/billing') {
      const billing = await providers.fetchRealBilling()
      store.setBillingSnapshot(billing)
      sendJson(200, store.billing)
      return
    }

    sendJson(404, { error: 'Ruta no encontrada' })
  })

  const wss = new WebSocketServer({ server, path: env.WS_PATH })

  const broadcast = (event: ServerWsEvent) => {
    const serialized = JSON.stringify(event)
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized)
      }
    }
  }

  const sendTo = (ws: WebSocket, event: ServerWsEvent) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(event))
    }
  }

  wss.on('connection', (ws) => {
    sendTo(
      ws,
      createEnvelope('connection.ready', store.sessionId, {
        protocolVersion: '1.0.0',
        mode: 'live',
      })
    )
    const snapshot = orchestrator ? orchestrator.buildHydrationSnapshot() : store.toSnapshot()
    sendTo(ws, createEnvelope('snapshot.state', store.sessionId, snapshot))

    ws.on('message', async (raw) => {
      let message: ClientWsMessage
      try {
        message = JSON.parse(String(raw)) as ClientWsMessage
      } catch {
        sendTo(
          ws,
          createEnvelope('error.occurred', store.sessionId, {
            code: 'INVALID_JSON',
            message: 'Mensaje WebSocket inválido (no es JSON).',
            recoverable: true,
          })
        )
        return
      }

      if (!orchestrator) return
      await orchestrator.handleMessage(message, (event) => sendTo(ws, event))
    })
  })

  return {
    server,
    wss,
    broadcast,
    attachOrchestrator(instance) {
      orchestrator = instance
    },
    async close() {
      await onShutdown()
      await new Promise<void>((resolve) => {
        wss.close(() => {
          server.close(() => resolve())
        })
      })
    },
  }
}
