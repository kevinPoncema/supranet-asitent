import fs from 'node:fs/promises'
import path from 'node:path'
import type { McpServerConfig } from '../contracts/batnet-ws.js'
import { mcpFileSchema, validateExternalMcpConfigs } from './schema.js'

/**
 * Helper de persistencia atómica para `mcp_servers.json`.
 * Permite editar servidores MCP dinámicamente desde la UI sin riesgo de corrupción.
 */
export class McpConfigStore {
  private readonly filePath: string

  constructor(filePath: string) {
    this.filePath = filePath
  }

  async read(): Promise<{ ok: true; servers: Record<string, McpServerConfig> } | { ok: false; message: string }> {
    try {
      const raw = await fs.readFile(this.filePath, 'utf8')
      const json = JSON.parse(raw)
      const parsed = mcpFileSchema.safeParse(json)
      if (!parsed.success) {
        return {
          ok: false,
          message: `mcp_servers.json inválido: ${parsed.error.issues[0]?.message ?? 'error de esquema'}`,
        }
      }
      return validateExternalMcpConfigs(parsed.data.mcpServers)
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return { ok: true, servers: {} }
      }
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Error leyendo mcp_servers.json',
      }
    }
  }

  async write(servers: Record<string, McpServerConfig>): Promise<void> {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true })
    const tmpPath = `${this.filePath}.tmp`
    await fs.writeFile(tmpPath, JSON.stringify({ mcpServers: servers }, null, 2), 'utf8')
    await fs.rename(tmpPath, this.filePath)
  }
}
