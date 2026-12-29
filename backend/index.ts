import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ApprovalGate } from './agent/approval-gate.js'
import { BatnetAgentRunner } from './agent/runner.js'
import { loadEnv } from './config/env.js'
import { createEnvelope } from './contracts/batnet-ws.js'
import { BatnetDatabase } from './db/database.js'
import { ChatRepository } from './db/repositories/chat.repository.js'
import { FileActivityRepository } from './db/repositories/file-activity.repository.js'
import { MessageRepository } from './db/repositories/message.repository.js'
import { SettingsRepository } from './db/repositories/settings.repository.js'
import { ToolLogRepository } from './db/repositories/tool-log.repository.js'
import { McpClientManager } from './mcp/client-manager.js'
import { BatnetOrchestrator } from './orchestrator/batnet.orchestrator.js'
import { ModelProviderService } from './providers/model-factory.js'
import { ChatService } from './services/chat.service.js'
import { ToolLoggerService } from './services/tool-logger.service.js'
import { WorkspaceService } from './services/workspace.service.js'
import { SessionStore } from './state/session-store.js'
import { ToolRegistryManager } from './tools/registry.js'
import { createBatnetWsServer } from './transport/ws-server.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

async function main() {
  const env = loadEnv()

  // 1. Capa de persistencia SQLite (Repository Pattern)
  const database = new BatnetDatabase(env.DB_PATH_ABS)
  const chatRepo = new ChatRepository(database.db)
  const messageRepo = new MessageRepository(database.db)
  const toolLogRepo = new ToolLogRepository(database.db)
  const fileRepo = new FileActivityRepository(database.db)
  const settingsRepo = new SettingsRepository(database.db)

  // 2. Capa de servicios (Service Pattern)
  const chatService = new ChatService(chatRepo, messageRepo)
  const toolLogger = new ToolLoggerService(toolLogRepo, env.LOGS_DIR_ABS)
  const workspaceService = new WorkspaceService(settingsRepo, env.WORKSPACE_ROOT_ABS)

  const store = new SessionStore(env)
  store.setWorkspaceRoot(workspaceService.getWorkspaceRoot())
  store.activeModelId = workspaceService.getActiveModelId(env.OPENROUTER_DEFAULT_MODEL)
  store.fallbackModelId = workspaceService.getFallbackModelId(env.OPENROUTER_FALLBACK_MODEL)

  const initialChat = chatService.ensureActiveChat(store.activeModelId)
  store.chats = chatService.listChats()
  store.activeChatId = initialChat.id
  store.messages = chatService.getActiveMessages()
  store.files = fileRepo.listRecent(15)

  const approvalGate = new ApprovalGate(env.APPROVAL_TIMEOUT_MS)
  const registry = new ToolRegistryManager()
  const mcpManager = new McpClientManager(path.join(__dirname, 'mcp/mcp_servers.json'))
  const providers = new ModelProviderService(env)

  // Cargar datos REALES al arranque (OpenRouter /models + créditos + Ollama + MCPs)
  const [orModelsResult, ollamaResult, billingResult, mcpStatus] = await Promise.all([
    providers.refreshOpenRouterModels(),
    providers.refreshOllama(),
    providers.fetchRealBilling(),
    mcpManager.loadFromDisk(),
  ])

  store.setModels(providers.getAllModels(), ollamaResult.ollama)
  store.setBillingSnapshot(billingResult)
  store.mcpNodes = mcpManager.getNodeStatuses()

  store.appendLog('OK', `SQLite activo: ${env.DB_PATH_ABS}`)
  store.appendLog('OK', `Logs de herramientas: ${env.LOGS_DIR_ABS}`)
  store.appendLog(
    orModelsResult.error ? 'ERROR' : 'OK',
    orModelsResult.error
      ? `OpenRouter /models: ${orModelsResult.error}`
      : `OpenRouter catálogo cargado (${orModelsResult.models.length - ollamaResult.ollama.models.length} modelos)`
  )
  store.appendLog(
    ollamaResult.ollama.available ? 'OK' : 'RAZONANDO',
    ollamaResult.ollama.available
      ? `Ollama detectado (${ollamaResult.ollama.models.length} modelos locales)`
      : `Ollama no detectado en ${env.OLLAMA_BASE_URL}`
  )
  store.appendLog(
    billingResult.source === 'openrouter' ? 'OK' : 'ERROR',
    billingResult.source === 'openrouter'
      ? 'Créditos reales sincronizados desde OpenRouter'
      : billingResult.error || 'Sin datos de facturación OpenRouter'
  )
  store.appendLog(mcpStatus.valid ? 'OK' : 'ERROR', mcpStatus.message)

  const runner = new BatnetAgentRunner({
    env,
    store,
    registry,
    mcpManager,
    providers,
    approvalGate,
    chatService,
  })

  // 3. Transporte WebSocket + Patrón Orquestador
  const wsServer = createBatnetWsServer({
    env,
    store,
    providers,
    chatService,
    toolLogger,
    registry,
    async onShutdown() {
      approvalGate.cancelAll('Servidor en cierre elegante.')
      runner.dispose()
      await mcpManager.disconnectAll()
      database.close()
    },
  })

  const orchestrator = new BatnetOrchestrator({
    store,
    runner,
    approvalGate,
    mcpManager,
    providers,
    chatService,
    toolLogger,
    workspaceService,
    fileRepo,
    broadcast: wsServer.broadcast,
  })
  wsServer.attachOrchestrator(orchestrator)

  // Sondeo periódico de Ollama
  let lastOllamaSig = JSON.stringify({
    available: ollamaResult.ollama.available,
    ids: ollamaResult.ollama.models.map((m) => m.id),
  })
  const ollamaPoll = setInterval(async () => {
    const next = await providers.refreshOllama()
    const nextSig = JSON.stringify({
      available: next.ollama.available,
      ids: next.ollama.models.map((m) => m.id),
    })
    if (nextSig !== lastOllamaSig) {
      lastOllamaSig = nextSig
      store.setModels(next.models, next.ollama)
      wsServer.broadcast(
        createEnvelope('models.updated', store.sessionId, {
          models: next.models,
          ollama: next.ollama,
          activeModelId: store.activeModelId,
          fallbackModelId: store.fallbackModelId,
        })
      )
    }
  }, env.OLLAMA_POLL_INTERVAL_MS)

  await new Promise<void>((resolve) => {
    wsServer.server.listen(env.PORT, env.WS_HOST, () => resolve())
  })

  console.log(`[BATNET] Motor: @strands-agents/sdk`)
  console.log(`[BATNET] SQLite: ${env.DB_PATH_ABS}`)
  console.log(`[BATNET] Tool Logs: ${env.LOGS_DIR_ABS}`)
  console.log(`[BATNET] HTTP API: http://${env.WS_HOST}:${env.PORT}/api/health`)
  console.log(`[BATNET] WebSocket: ws://${env.WS_HOST}:${env.PORT}${env.WS_PATH}`)
  console.log(`[BATNET] Lectura: LIBRE (sin secretos) · Escritura: ${store.workspaceRoot}`)
  console.log(
    `[BATNET] OpenRouter: ${env.OPENROUTER_API_KEY ? 'CONFIGURADO' : 'PENDIENTE (define OPENROUTER_API_KEY en backend/.env)'}`
  )

  let shuttingDown = false
  const shutdown = async (signal: string) => {
    if (shuttingDown) return
    shuttingDown = true
    clearInterval(ollamaPoll)
    console.log(`\n[BATNET] Señal ${signal} recibida. Cerrando conexiones...`)
    await wsServer.close()
    process.exit(0)
  }

  process.on('SIGINT', () => void shutdown('SIGINT'))
  process.on('SIGTERM', () => void shutdown('SIGTERM'))
}

main().catch((err) => {
  console.error('[BATNET] Error fatal al iniciar el servidor:', err)
  process.exit(1)
})
