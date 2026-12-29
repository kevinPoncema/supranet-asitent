import fs from 'node:fs/promises'
import path from 'node:path'
import { McpClient, type McpServerConfig as StrandsMcpServerConfig } from '@strands-agents/sdk'
import { z } from 'zod'
import type { McpNodeStatus, McpServerConfig } from '../contracts/batnet-ws.js'

const mcpServerConfigSchema = z.object({
  transport: z.enum(['stdio', 'sse', 'http']).default('stdio'),
  command: z.string().min(1).optional(),
  args: z.array(z.string()).optional(),
  url: z.string().url().optional(),
  root: z.string().optional(),
  timeoutMs: z.number().int().min(500).max(120000).optional(),
  readOnly: z.boolean().optional(),
  requireApproval: z.boolean().optional(),
  enabled: z.boolean().optional(),
})

const mcpFileSchema = z.object({
  mcpServers: z.record(z.string().min(1), mcpServerConfigSchema),
})

/**
 * Nodos locales integrados dentro del propio servidor BATNET.
 * Siempre aparecen saludables en el grafo táctico del frontend junto a
 * cualquier servidor MCP externo configurado en `mcp_servers.json`.
 */
const BUILTIN_NODES: McpNodeStatus[] = [
  {
    id: 'fs-kernel',
    label: 'fs-kernel',
    transport: 'stdio',
    status: 'ok',
    latencyMs: 4,
    description: 'Herramientas locales de archivos con sandbox y aprobación de escritura',
    config: { transport: 'stdio', root: './', timeoutMs: 5000, enabled: true },
  },
  {
    id: 'git-vault',
    label: 'git-vault',
    transport: 'stdio',
    status: 'ok',
    latencyMs: 8,
    description: 'Consultas Git de solo lectura (status, diff, log)',
    config: { transport: 'stdio', timeoutMs: 10000, readOnly: true, enabled: true },
  },
  {
    id: 'web-oracle',
    label: 'web-oracle',
    transport: 'http',
    status: 'ok',
    latencyMs: 16,
    description: 'Consulta de URLs públicas (anti-SSRF) y búsqueda web opcional',
    config: { transport: 'http', timeoutMs: 12000, enabled: true },
  },
  {
    id: 'sec-audit',
    label: 'sec-audit',
    transport: 'stdio',
    status: 'protected',
    latencyMs: 3,
    description: 'Control de shell, eliminación/movimiento y puerta de aprobación humana',
    config: { transport: 'stdio', requireApproval: true, timeoutMs: 30000, enabled: true },
  },
  {
    id: 'telemetry',
    label: 'telemetry',
    transport: 'stdio',
    status: 'ok',
    latencyMs: 2,
    description: 'Métricas reales del equipo (CPU/RAM/disco) y memoria local JSON',
    config: { transport: 'stdio', timeoutMs: 3000, enabled: true },
  },
]

export class McpClientManager {
  private readonly configPath: string
  private externalConfigs: Record<string, McpServerConfig> = {}
  private externalClients: McpClient[] = []
  private externalStatuses: McpNodeStatus[] = []

  constructor(configPath = path.resolve(process.cwd(), 'mcp/mcp_servers.json')) {
    this.configPath = configPath
  }

  getActiveClients(): McpClient[] {
    return this.externalClients
  }

  getExternalConfigs(): Record<string, McpServerConfig> {
    return { ...this.externalConfigs }
  }

  getNodeStatuses(): McpNodeStatus[] {
    return [...BUILTIN_NODES, ...this.externalStatuses]
  }

  async loadFromDisk(): Promise<{ valid: boolean; message: string }> {
    try {
      const raw = await fs.readFile(this.configPath, 'utf8')
      const parsed = JSON.parse(raw)
      const validated = mcpFileSchema.safeParse(parsed)
      if (!validated.success) {
        return {
          valid: false,
          message: `mcp_servers.json inválido: ${validated.error.issues[0]?.message ?? 'error de esquema'}`,
        }
      }
      return this.applyConfigs(validated.data.mcpServers, false)
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        this.externalConfigs = {}
        this.externalStatuses = []
        return { valid: true, message: 'Sin MCP externos configurados (usando herramientas locales).' }
      }
      return {
        valid: false,
        message: err instanceof Error ? err.message : 'Error al leer mcp_servers.json',
      }
    }
  }

  async applyConfigs(
    servers: Record<string, McpServerConfig>,
    persist = true
  ): Promise<{ valid: boolean; message: string }> {
    // Filtrar los nodos built-in si la UI reenvía todo el mapa
    const builtinIds = new Set(BUILTIN_NODES.map((n) => n.id))
    const externalOnly: Record<string, McpServerConfig> = {}

    for (const [id, cfg] of Object.entries(servers)) {
      if (builtinIds.has(id)) continue
      const parsed = mcpServerConfigSchema.safeParse(cfg)
      if (!parsed.success) {
        return {
          valid: false,
          message: `Servidor MCP "${id}" inválido: ${parsed.error.issues[0]?.message ?? 'esquema inválido'}`,
        }
      }
      if (parsed.data.transport === 'stdio' && parsed.data.enabled !== false && !parsed.data.command) {
        return {
          valid: false,
          message: `Servidor MCP "${id}" (stdio) requiere el campo "command".`,
        }
      }
      if (
        (parsed.data.transport === 'sse' || parsed.data.transport === 'http') &&
        parsed.data.enabled !== false &&
        !parsed.data.url
      ) {
        return {
          valid: false,
          message: `Servidor MCP "${id}" (${parsed.data.transport}) requiere el campo "url".`,
        }
      }
      externalOnly[id] = parsed.data
    }

    await this.disconnectAll()
    this.externalConfigs = externalOnly

    if (persist) {
      await fs.mkdir(path.dirname(this.configPath), { recursive: true })
      await fs.writeFile(
        this.configPath,
        JSON.stringify({ mcpServers: externalOnly }, null, 2),
        'utf8'
      )
    }

    const strandsMap: Record<string, StrandsMcpServerConfig> = {}
    const statuses: McpNodeStatus[] = []

    for (const [id, cfg] of Object.entries(externalOnly)) {
      if (cfg.enabled === false) {
        statuses.push({
          id,
          label: id,
          transport: cfg.transport,
          status: 'offline',
          latencyMs: 0,
          description: 'Servidor MCP externo deshabilitado en configuración',
          config: cfg,
        })
        continue
      }

      strandsMap[id] = {
        transport: cfg.transport === 'http' ? 'streamable-http' : cfg.transport,
        ...(cfg.command ? { command: cfg.command } : {}),
        ...(cfg.args ? { args: cfg.args } : {}),
        ...(cfg.url ? { url: cfg.url } : {}),
        startupTimeout: cfg.timeoutMs ?? 15000,
        continueOnError: true,
        autoReconnect: true,
      }
      statuses.push({
        id,
        label: id,
        transport: cfg.transport,
        status: cfg.requireApproval ? 'protected' : 'ok',
        latencyMs: 0,
        description: `Servidor MCP externo (${cfg.transport})`,
        config: cfg,
      })
    }

    if (Object.keys(strandsMap).length > 0) {
      try {
        this.externalClients = await McpClient.loadServers(
          strandsMap,
          { continueOnError: true },
          { prefixWithServerName: true }
        )
        // Actualizar estado real según connectionState
        this.externalClients.forEach((client, idx) => {
          const entry = statuses.filter((s) => s.config.enabled !== false)[idx]
          if (!entry) return
          if (client.connectionState === 'failed') {
            entry.status = 'degraded'
            entry.description = 'No se pudo conectar al servidor MCP externo (continueOnError activo).'
          }
        })
      } catch (err) {
        this.externalStatuses = statuses.map((s) =>
          s.config.enabled !== false ? { ...s, status: 'degraded' as const } : s
        )
        return {
          valid: false,
          message: err instanceof Error ? err.message : 'Error al inicializar clientes MCP externos.',
        }
      }
    }

    this.externalStatuses = statuses
    const enabledCount = Object.values(externalOnly).filter((c) => c.enabled !== false).length
    return {
      valid: true,
      message: `MCP sincronizado (${BUILTIN_NODES.length} locales + ${enabledCount} externos activos).`,
    }
  }

  async disconnectAll(): Promise<void> {
    const clients = this.externalClients
    this.externalClients = []
    await Promise.allSettled(clients.map((c) => c.disconnect()))
  }
}
