import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ApprovalGate } from './agent/approval-gate.js'
import { BatnetAgentRunner } from './agent/runner.js'
import { loadEnv } from './config/env.js'
import { SettingsStore } from './config/settings-store.js'
import { createEnvelope } from './contracts/batnet-ws.js'
import { McpClientManager } from './mcp/client-manager.js'
import { ModelProviderService } from './providers/model-factory.js'
import { SessionStore } from './state/session-store.js'
import { ToolRegistryManager } from './tools/registry.js'
import { createBatnetWsServer } from './transport/ws-server.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

async function main() {
  const env = loadEnv()
  const settings = new SettingsStore(env.DATA_DIR_ABS)
  const saved = await settings.read()

  const store = new SessionStore(env)
  if (saved.workspaceRoot) store.setWorkspaceRoot(saved.workspaceRoot)
  if (saved.activeModelId) store.activeModelId = saved.activeModelId
  if (saved.fallbackModelId) store.fallbackModelId = saved.fallbackModelId

  const approvalGate = new ApprovalGate(env.APPROVAL_TIMEOUT_MS)
  const registry = new ToolRegistryManager()
  const mcpManager = new McpClientManager(path.join(__dirname, 'mcp/mcp_servers.json'))
  const providers = new ModelProviderService(env)

  // Cargar datos REALES al arranque (OpenRouter /models + créditos + Ollama local)
  const [orModelsResult, ollamaResult, billingResult, mcpStatus] = await Promise.all([
    providers.refreshOpenRouterModels(),
    providers.refreshOllama(),
    providers.fetchRealBilling(),
    mcpManager.loadFromDisk(),
  ])

  store.setModels(providers.getAllModels(), ollamaResult.ollama)
  store.setBillingSnapshot(billingResult)
  store.mcpNodes = mcpManager.getNodeStatuses()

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
      ? `Créditos reales sincronizados desde OpenRouter`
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
  })

  const wsServer = createBatnetWsServer({
    env,
    settings,
    store,
    runner,
    approvalGate,
    mcpManager,
    providers,
    registry,
  })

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
  console.log(`[BATNET] HTTP API: http://${env.WS_HOST}:${env.PORT}/api/health`)
  console.log(`[BATNET] WebSocket: ws://${env.WS_HOST}:${env.PORT}${env.WS_PATH}`)
  console.log(`[BATNET] Lectura: LIBRE (bloqueando secretos) · Escritura: ${store.workspaceRoot}`)
  console.log(
    `[BATNET] OpenRouter: ${env.OPENROUTER_API_KEY ? 'CONFIGURADO' : 'PENDIENTE (define OPENROUTER_API_KEY en backend/.env)'}`
  )
  console.log(
    `[BATNET] Ollama: ${
      ollamaResult.ollama.available
        ? `EN LÍNEA (${ollamaResult.ollama.models.length} modelos)`
        : `OFFLINE (${env.OLLAMA_BASE_URL})`
    }`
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
