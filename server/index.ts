import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ApprovalGate } from './agent/approval-gate.js'
import { BatnetAgentRunner } from './agent/runner.js'
import { loadEnv } from './config/env.js'
import { McpClientManager } from './mcp/client-manager.js'
import { SessionStore } from './state/session-store.js'
import { ToolRegistryManager } from './tools/registry.js'
import { createBatnetWsServer } from './transport/ws-server.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

async function main() {
  const env = loadEnv()
  const store = new SessionStore(env)
  const approvalGate = new ApprovalGate(env.APPROVAL_TIMEOUT_MS)
  const registry = new ToolRegistryManager()
  const mcpManager = new McpClientManager(path.join(__dirname, 'mcp/mcp_servers.json'))

  const mcpStatus = await mcpManager.loadFromDisk()
  store.mcpNodes = mcpManager.getNodeStatuses()
  store.appendLog(mcpStatus.valid ? 'OK' : 'ERROR', mcpStatus.message)

  const runner = new BatnetAgentRunner({
    env,
    store,
    registry,
    mcpManager,
    approvalGate,
  })

  const wsServer = createBatnetWsServer({
    env,
    store,
    runner,
    approvalGate,
    mcpManager,
    registry,
  })

  await new Promise<void>((resolve) => {
    wsServer.server.listen(env.PORT, env.WS_HOST, () => resolve())
  })

  console.log(`[BATNET] HTTP API: http://${env.WS_HOST}:${env.PORT}/api/health`)
  console.log(`[BATNET] WebSocket: ws://${env.WS_HOST}:${env.PORT}${env.WS_PATH}`)
  console.log(`[BATNET] Sandbox: ${env.WORKSPACE_ROOT_ABS}`)
  console.log(`[BATNET] OpenRouter: ${env.OPENROUTER_API_KEY ? 'CONFIGURADO' : 'PENDIENTE (define OPENROUTER_API_KEY en server/.env)'}`)

  let shuttingDown = false
  const shutdown = async (signal: string) => {
    if (shuttingDown) return
    shuttingDown = true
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
