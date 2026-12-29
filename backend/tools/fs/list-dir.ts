import fs from 'node:fs/promises'
import { tool } from '@strands-agents/sdk'
import { z } from 'zod'
import type { BatnetTool } from '../types.js'
import { isExcludedSegment, isSensitivePath, resolveReadPath } from './path-guard.js'

export const listDirTool: BatnetTool = {
  name: 'list_dir',
  mcpServer: 'fs-kernel',
  category: 'read_file',
  risk: 'low',
  description: 'Lista archivos y subdirectorios dentro de una carpeta del workspace.',
  requiresApproval: false,
  build: (ctx) =>
    tool({
      name: 'list_dir',
      description: 'Lista archivos y carpetas en cualquier ruta legible del equipo (bloquea secretos).',
      inputSchema: z.object({
        dirPath: z.string().default('.').describe('Ruta absoluta, ~/... o relativa al directorio de trabajo.'),
      }),
      callback: async ({ dirPath }) => {
        const { absPath, relPath } = await resolveReadPath(ctx.getWorkspaceRoot(), dirPath)
        const entries = await fs.readdir(absPath, { withFileTypes: true })
        const items = entries
          .filter((e) => !isExcludedSegment(e.name) && !isSensitivePath(e.name))
          .slice(0, 200)
          .map((e) => ({
            name: e.name,
            type: e.isDirectory() ? 'dir' : e.isSymbolicLink() ? 'symlink' : 'file',
          }))
          .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1))

        ctx.emitFileActivity({ action: 'LEER', path: relPath })
        return { path: relPath, count: items.length, entries: items }
      },
    }),
}
