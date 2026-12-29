import fs from 'node:fs/promises'
import { tool } from '@strands-agents/sdk'
import { z } from 'zod'
import type { BatnetTool } from '../types.js'
import { resolveReadPath } from './path-guard.js'

const MAX_BYTES = 120 * 1024

export const readFileTool: BatnetTool = {
  name: 'read_file',
  mcpServer: 'fs-kernel',
  category: 'read_file',
  risk: 'low',
  description: 'Lee el contenido de un archivo de texto dentro del workspace.',
  requiresApproval: false,
  build: (ctx) =>
    tool({
      name: 'read_file',
      description: 'Lee cualquier archivo de texto legible (absoluto, ~/... o relativo; bloquea secretos).',
      inputSchema: z.object({
        filePath: z.string().min(1).describe('Ruta absoluta, ~/... o relativa del archivo.'),
        startLine: z.number().int().min(1).optional().describe('Línea inicial (1-indexada).'),
        endLine: z.number().int().min(1).optional().describe('Línea final inclusiva (1-indexada).'),
      }),
      callback: async ({ filePath, startLine, endLine }) => {
        const { absPath, relPath } = await resolveReadPath(ctx.getWorkspaceRoot(), filePath)
        const stat = await fs.stat(absPath)
        if (!stat.isFile()) {
          throw new Error(`La ruta "${relPath}" no es un archivo regular.`)
        }
        if (stat.size > MAX_BYTES * 4) {
          throw new Error(`El archivo "${relPath}" supera el límite de lectura (${stat.size} bytes).`)
        }

        const raw = await fs.readFile(absPath, 'utf8')
        const lines = raw.split('\n')
        const from = startLine ? Math.max(1, startLine) : 1
        const to = endLine ? Math.min(lines.length, endLine) : lines.length
        const selected = lines.slice(from - 1, to).join('\n').slice(0, MAX_BYTES)

        ctx.emitFileActivity({ action: 'LEER', path: relPath })
        return {
          path: relPath,
          totalLines: lines.length,
          range: { from, to },
          content: selected,
        }
      },
    }),
}
