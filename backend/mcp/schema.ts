import type { McpServerConfig as StrandsMcpServerConfig } from '@strands-agents/sdk'
import { z } from 'zod'
import type { McpNodeStatus, McpServerConfig } from '../contracts/batnet-ws.js'

export const mcpServerConfigSchema = z.object({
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

export const mcpFileSchema = z.object({
  mcpServers: z.record(z.string().min(1), mcpServerConfigSchema),
})

/** Nodos locales integrados (herramientas propias registradas vía Strands). */
export const BUILTIN_MCP_NODES: McpNodeStatus[] = [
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

const BUILTIN_IDS = new Set(BUILTIN_MCP_NODES.map((n) => n.id))

export function isBuiltinNodeId(id: string): boolean {
  return BUILTIN_IDS.has(id)
}

/** Valida un mapa de servidores MCP externos provenientes de la UI o del disco. */
export function validateExternalMcpConfigs(
  rawServers: Record<string, unknown>
): { ok: true; servers: Record<string, McpServerConfig> } | { ok: false; message: string } {
  const servers: Record<string, McpServerConfig> = {}

  for (const [id, rawCfg] of Object.entries(rawServers)) {
    if (isBuiltinNodeId(id)) continue
    const parsed = mcpServerConfigSchema.safeParse(rawCfg)
    if (!parsed.success) {
      return {
        ok: false,
        message: `Servidor MCP "${id}" inválido: ${parsed.error.issues[0]?.message ?? 'esquema inválido'}`,
      }
    }

    const cfg = parsed.data
    if (cfg.enabled !== false) {
      if (cfg.transport === 'stdio' && !cfg.command) {
        return { ok: false, message: `Servidor MCP "${id}" (stdio) requiere el campo "command".` }
      }
      if ((cfg.transport === 'sse' || cfg.transport === 'http') && !cfg.url) {
        return { ok: false, message: `Servidor MCP "${id}" (${cfg.transport}) requiere el campo "url".` }
      }
    }
    servers[id] = cfg
  }

  return { ok: true, servers }
}

/** Traduce la configuración del contrato UI al formato nativo `McpClient.loadServers` de Strands. */
export function toStrandsMcpConfig(cfg: McpServerConfig): StrandsMcpServerConfig {
  return {
    transport: cfg.transport === 'http' ? 'streamable-http' : cfg.transport,
    ...(cfg.command ? { command: cfg.command } : {}),
    ...(cfg.args ? { args: cfg.args } : {}),
    ...(cfg.url ? { url: cfg.url } : {}),
    startupTimeout: cfg.timeoutMs ?? 15000,
    continueOnError: true,
    autoReconnect: true,
  }
}

/** Compara dos configuraciones para evitar reconectar servidores MCP sin cambios. */
export function areMcpConfigsEqual(a: McpServerConfig | undefined, b: McpServerConfig | undefined): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
}
