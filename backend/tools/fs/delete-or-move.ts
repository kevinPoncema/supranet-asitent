import fs from 'node:fs/promises'
import path from 'node:path'
import { tool } from '@strands-agents/sdk'
import { z } from 'zod'
import type { BatnetTool } from '../types.js'
import { resolveSafePath } from './path-guard.js'

export const deleteOrMoveTool: BatnetTool = {
  name: 'delete_or_move',
  mcpServer: 'fs-kernel',
  category: 'write_file',
  risk: 'critical',
  description: 'Elimina o mueve un archivo/directorio dentro del workspace (requiere aprobación crítica).',
  requiresApproval: true,
  build: (ctx) =>
    tool({
      name: 'delete_or_move',
      description: 'Elimina o mueve una ruta dentro del workspace. Siempre requiere aprobación humana crítica.',
      inputSchema: z.object({
        action: z.enum(['delete', 'move']),
        sourcePath: z.string().min(1).describe('Ruta relativa de origen.'),
        destinationPath: z.string().optional().describe('Ruta relativa de destino (solo para move).'),
        reason: z.string().default('Operación destructiva solicitada por el agente.'),
      }),
      callback: async ({ action, sourcePath, destinationPath, reason }, toolContext) => {
        const src = await resolveSafePath(ctx.getWorkspaceRoot(), sourcePath)
        const dst =
          action === 'move'
            ? await resolveSafePath(ctx.getWorkspaceRoot(), destinationPath || '', { allowMissing: true })
            : null

        if (action === 'move' && !destinationPath) {
          throw new Error('Debes indicar destinationPath cuando action="move".')
        }

        const decision = await ctx.requestApproval(
          {
            mcpServer: 'sec-audit',
            toolName: 'delete_or_move',
            targetPath: dst ? `${src.relPath} → ${dst.relPath}` : src.relPath,
            summary: `${reason} (acción: ${action === 'delete' ? 'ELIMINAR' : 'MOVER'})`,
            severity: 'critical',
            risk: 'critical',
            argsSummary: `${action} ${src.relPath}`,
          },
          toolContext?.cancelSignal
        )

        if (decision.decision !== 'approve') {
          ctx.emitLog('ERROR', `Operación ${action} rechazada sobre ${src.relPath}`)
          return {
            ok: false,
            rejected: true,
            path: src.relPath,
            message: decision.comment || 'Operación rechazada por el operador.',
          }
        }

        if (action === 'delete') {
          await fs.rm(src.absPath, { recursive: true, force: false })
          ctx.emitFileActivity({ action: 'ESCRIBIR', path: src.relPath, added: 0, removed: 1 })
          ctx.emitLog('TOOL', `Eliminado: ${src.relPath}`)
          return { ok: true, action, path: src.relPath }
        }

        await fs.mkdir(path.dirname(dst!.absPath), { recursive: true })
        await fs.rename(src.absPath, dst!.absPath)
        ctx.emitFileActivity({ action: 'ESCRIBIR', path: dst!.relPath, added: 1, removed: 1 })
        ctx.emitLog('TOOL', `Movido: ${src.relPath} → ${dst!.relPath}`)
        return { ok: true, action, from: src.relPath, to: dst!.relPath }
      },
    }),
}
