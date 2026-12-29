import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ApprovalGate } from './agent/approval-gate.js'
import { BatnetAgentRunner } from './agent/runner.js'
import { loadEnv } from './config/env.js'
import { McpClientManager } from './mcp/client-manager.js'
import { ModelProviderService } from './providers/model-factory.js'
import { SessionStore } from './state/session-store.js'
import { ToolRegistryManager } from './tools/registry.js'
import { createBatnetWsServer } from './transport/ws-server.js'
import { createEnvelope } from './contracts/batnet-ws.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

async function main() {
  const env = loadEnv()
  const store = new SessionStore(env)
  const approvalGate = new ApprovalGate(env.APPROVAL_TIMEOUT_MS)
  const registry = new ToolRegistryManager()
  const mcpManager = new McpClientManager(path.join(__dirname, 'mcp/mcp_servers.json'))
  const providers = new ModelProviderService(env)

  // Detección inicial de Ollama local
  const initialModels = await providers.refreshOllama()
  store.setModels(initialModels.models, initialModels.ollama)
  store.appendLog(
    initialModels.ollama.available ? 'OK' : 'RAZONANDO',
    initialModels.ollama.available
      ? `Ollama detectado (${initialModels.ollama.models.length} modelos locales)`
      : `Ollama no detectado en ${env.OLLAMA_BASE_URL}`
  )

  const mcpStatus = await mcpManager.loadFromDisk()
  store.mcpNodes = mcpManager.getNodeStatuses()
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
    store,
    runner,
    approvalGate,
    mcpManager,
    providers,
    registry,
  })

  // Sondeo periódico de Ollama: si cambia el estado o la lista de modelos, avisar a la UI
  let lastOllamaSig = JSON.stringify({
    available: initialModels.ollama.available,
    ids: initialModels.ollama.models.map((m) => m.id),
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
  console.log(`[BATNET] Sandbox: ${env.WORKSPACE_ROOT_ABS}`)
  console.log(
    `[BATNET] OpenRouter: ${env.OPENROUTER_API_KEY ? 'CONFIGURADO' : 'PENDIENTE (define OPENROUTER_API_KEY en backend/.env)'}`
  )
  console.log(
    `[BATNET] Ollama: ${
      initialModels.ollama.available
        ? `EN LÍNEA (${initialModels.ollama.models.length} modelos)`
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
