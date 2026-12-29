import http from 'node:http'
import { WebSocket, WebSocketServer } from 'ws'
import { createEnvelope, type ClientWsMessage, type ServerWsEvent } from '../contracts/batnet-ws.js'
import type { AppEnv } from '../config/env.js'
import type { ApprovalGate } from '../agent/approval-gate.js'
import type { BatnetAgentRunner } from '../agent/runner.js'
import type { McpClientManager } from '../mcp/client-manager.js'
import type { ModelProviderService } from '../providers/model-factory.js'
import { STATE_META, SessionStore } from '../state/session-store.js'
import type { ToolRegistryManager } from '../tools/registry.js'

export interface BatnetWsServerHandle {
  server: http.Server
  wss: WebSocketServer
  broadcast: (event: ServerWsEvent) => void
  close: () => Promise<void>
}

export function createBatnetWsServer(deps: {
  env: AppEnv
  store: SessionStore
  runner: BatnetAgentRunner
  approvalGate: ApprovalGate
  mcpManager: McpClientManager
  providers: ModelProviderService
  registry: ToolRegistryManager
}): BatnetWsServerHandle {
  const { env, store, runner, approvalGate, mcpManager, providers, registry } = deps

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
        toolsCount: registry.listMetadata().length,
      })
      return
    }

    if (req.method === 'GET' && pathname === '/api/health') {
      sendJson(200, { status: 'ok', mode: 'live', engine: 'strands' })
      return
    }

    if (req.method === 'GET' && pathname === '/api/tools') {
      sendJson(200, { tools: registry.listMetadata() })
      return
    }

    if (req.method === 'GET' && pathname === '/api/models') {
      const { ollama, models } = await providers.refreshOllama()
      store.setModels(models, ollama)
      sendJson(200, { models, ollama, activeModelId: store.activeModelId })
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
    store.mcpNodes = mcpManager.getNodeStatuses()
    sendTo(
      ws,
      createEnvelope('connection.ready', store.sessionId, {
        protocolVersion: '1.0.0',
        mode: 'live',
      })
    )
    sendTo(ws, createEnvelope('snapshot.state', store.sessionId, store.toSnapshot()))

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
            ws,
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
          void runner.run({
            commandId: message.payload.commandId,
            prompt: message.payload.prompt,
            mode: message.payload.mode,
            modelId: message.payload.modelId,
            emit: broadcast,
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
              ws,
              createEnvelope('error.occurred', store.sessionId, {
                code: 'APPROVAL_NOT_FOUND',
                message: 'La solicitud de aprobación ya expiró o no existe.',
                recoverable: true,
              })
            )
          }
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
          const log = store.appendLog(
            'OK',
            `Modelo primario actualizado a ${message.payload.primaryModelId}`
          )
          broadcast(createEnvelope('log.append', store.sessionId, log))
          break
        }

        case 'config.ollama.refresh': {
          const { ollama, models } = await providers.refreshOllama()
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
            ollama.available ? 'OK' : 'ERROR',
            ollama.available
              ? `Ollama en línea: ${ollama.models.length} modelos detectados`
              : `Ollama no disponible en ${ollama.baseUrl}`
          )
          broadcast(createEnvelope('log.append', store.sessionId, log))
          break
        }

        case 'ui.mode.change': {
          const log = store.appendLog('OK', `Modo UI reportado: ${message.payload.mode}`)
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
    })
  })

  return {
    server,
    wss,
    broadcast,
    async close() {
      approvalGate.cancelAll('Servidor en cierre elegante.')
      runner.dispose()
      await mcpManager.disconnectAll()
      await new Promise<void>((resolve) => {
        wss.close(() => {
          server.close(() => resolve())
        })
      })
    },
  }
}
