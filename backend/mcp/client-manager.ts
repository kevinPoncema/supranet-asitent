import path from 'node:path'
import { McpClient, type Tool } from '@strands-agents/sdk'
import type { McpNodeStatus, McpServerConfig } from '../contracts/batnet-ws.js'
import { McpConfigStore } from './config-store.js'
import {
  BUILTIN_MCP_NODES,
  areMcpConfigsEqual,
  toStrandsMcpConfig,
  validateExternalMcpConfigs,
} from './schema.js'

interface ManagedMcpEntry {
  id: string
  config: McpServerConfig
  client: McpClient | null
  status: McpNodeStatus
  loadedTools: Tool[]
}

export type McpToolsChangeHandler = (tools: Tool[]) => void | Promise<void>

/**
 * Servicio dinámico de ciclo de vida MCP apoyado en Strands `McpClient`.
 * - Persiste cambios en `mcp_servers.json` mediante `McpConfigStore`.
 * - Calcula diferencias y solo reconecta los servidores añadidos/modificados.
 * - Expone `loadAllTools()` y notifica `onToolsChanged` para recarga en caliente en el agente.
 */
export class McpClientManager {
  private readonly configStore: McpConfigStore
  private entries = new Map<string, ManagedMcpEntry>()
  private onToolsChangedHandlers = new Set<McpToolsChangeHandler>()

  constructor(configPath = path.resolve(process.cwd(), 'mcp/mcp_servers.json')) {
    this.configStore = new McpConfigStore(configPath)
  }

  onToolsChanged(handler: McpToolsChangeHandler): () => void {
    this.onToolsChangedHandlers.add(handler)
    return () => this.onToolsChangedHandlers.delete(handler)
  }

  getActiveClients(): McpClient[] {
    const clients: McpClient[] = []
    for (const entry of this.entries.values()) {
      if (entry.client) clients.push(entry.client)
    }
    return clients
  }

  getLoadedTools(): Tool[] {
    const tools: Tool[] = []
    for (const entry of this.entries.values()) {
      tools.push(...entry.loadedTools)
    }
    return tools
  }

  getExternalConfigs(): Record<string, McpServerConfig> {
    const map: Record<string, McpServerConfig> = {}
    for (const [id, entry] of this.entries.entries()) {
      map[id] = entry.config
    }
    return map
  }

  getNodeStatuses(): McpNodeStatus[] {
    const external = [...this.entries.values()].map((e) => e.status)
    return [...BUILTIN_MCP_NODES, ...external]
  }

  async loadFromDisk(): Promise<{ valid: boolean; message: string }> {
    const readResult = await this.configStore.read()
    if (!readResult.ok) {
      return { valid: false, message: readResult.message }
    }
    return this.applyConfigs(readResult.servers, false)
  }

  async applyConfigs(
    rawServers: Record<string, McpServerConfig>,
    persist = true
  ): Promise<{ valid: boolean; message: string }> {
    const validated = validateExternalMcpConfigs(rawServers)
    if (!validated.ok) {
      return { valid: false, message: validated.message }
    }

    const nextConfigs = validated.servers
    const nextIds = new Set(Object.keys(nextConfigs))

    // 1. Desconectar servidores eliminados o cuya configuración cambió
    const toDisconnect: ManagedMcpEntry[] = []
    for (const [id, current] of this.entries.entries()) {
      if (!nextIds.has(id) || !areMcpConfigsEqual(current.config, nextConfigs[id])) {
        toDisconnect.push(current)
        this.entries.delete(id)
      }
    }
    await Promise.allSettled(toDisconnect.map((e) => e.client?.disconnect()))

    // 2. Conectar solo servidores nuevos/modificados usando Strands `McpClient.loadServers`
    const pendingToConnect: Array<[string, McpServerConfig]> = []
    for (const [id, cfg] of Object.entries(nextConfigs)) {
      if (this.entries.has(id)) continue // sin cambios
      if (cfg.enabled === false) {
        this.entries.set(id, {
          id,
          config: cfg,
          client: null,
          loadedTools: [],
          status: {
            id,
            label: id,
            transport: cfg.transport,
            status: 'offline',
            latencyMs: 0,
            description: 'Servidor MCP externo deshabilitado',
            config: cfg,
          },
        })
      } else {
        pendingToConnect.push([id, cfg])
      }
    }

    if (pendingToConnect.length > 0) {
      const strandsMap = Object.fromEntries(
        pendingToConnect.map(([id, cfg]) => [id, toStrandsMcpConfig(cfg)])
      )
      const clients = await McpClient.loadServers(
        strandsMap,
        { continueOnError: true },
        { prefixWithServerName: true }
      )

      for (let i = 0; i < pendingToConnect.length; i += 1) {
        const [id, cfg] = pendingToConnect[i]
        const client = clients[i] ?? null
        let loadedTools: Tool[] = []
        let status: McpNodeStatus['status'] = cfg.requireApproval ? 'protected' : 'ok'
        let description = `Servidor MCP externo (${cfg.transport})`

        if (client) {
          const startedAt = Date.now()
          try {
            loadedTools = await client.loadTools()
            const latency = Date.now() - startedAt
            if (client.connectionState === 'failed') {
              status = 'degraded'
              description = 'Conexión MCP fallida (continueOnError activo).'
            } else {
              description = `MCP conectado (${loadedTools.length} tools · ${latency} ms)`
            }
          } catch (err) {
            status = 'degraded'
            description = err instanceof Error ? err.message : 'Error listando herramientas MCP.'
          }
        }

        this.entries.set(id, {
          id,
          config: cfg,
          client,
          loadedTools,
          status: {
            id,
            label: id,
            transport: cfg.transport,
            status,
            latencyMs: 0,
            description,
            config: cfg,
          },
        })
      }
    }

    if (persist) {
      await this.configStore.write(nextConfigs)
    }

    await this.notifyToolsChanged()

    const enabledCount = [...this.entries.values()].filter((e) => e.config.enabled !== false).length
    const externalToolsCount = this.getLoadedTools().length
    return {
      valid: true,
      message: `MCP sincronizado (${BUILTIN_MCP_NODES.length} locales + ${enabledCount} externos · ${externalToolsCount} tools MCP).`,
    }
  }

  async disconnectAll(): Promise<void> {
    const clients = this.getActiveClients()
    this.entries.clear()
    await Promise.allSettled(clients.map((c) => c.disconnect()))
  }

  private async notifyToolsChanged(): Promise<void> {
    const tools = this.getLoadedTools()
    for (const handler of this.onToolsChangedHandlers) {
      await handler(tools)
    }
  }
}
