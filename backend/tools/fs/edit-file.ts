import fs from 'node:fs/promises'
import { tool } from '@strands-agents/sdk'
import { z } from 'zod'
import { countLineDiff, type BatnetTool } from '../types.js'
import { resolveSafePath } from './path-guard.js'

export const editFileTool: BatnetTool = {
  name: 'edit_file',
  mcpServer: 'fs-kernel',
  category: 'edit_file',
  risk: 'high',
  description: 'Aplica un parche exacto reemplazando texto en un archivo (requiere aprobación humana).',
  requiresApproval: true,
  build: (ctx) =>
    tool({
      name: 'edit_file',
      description: 'Reemplaza una coincidencia exacta de texto en un archivo existente. Requiere aprobación humana.',
      inputSchema: z.object({
        filePath: z.string().min(1).describe('Ruta relativa del archivo a editar.'),
        target: z.string().min(1).describe('Texto exacto existente que se reemplazará.'),
        replacement: z.string().describe('Nuevo texto de reemplazo.'),
        reason: z.string().default('Edición solicitada por el agente.').describe('Motivo del cambio.'),
      }),
      callback: async ({ filePath, target, replacement, reason }, toolContext) => {
        const { absPath, relPath } = await resolveSafePath(ctx.getWorkspaceRoot(), filePath)
        const before = await fs.readFile(absPath, 'utf8')
        if (!before.includes(target)) {
          throw new Error(`No se encontró el bloque exacto a reemplazar en "${relPath}".`)
        }
        const after = before.replace(target, replacement)
        const diff = countLineDiff(before, after)

        const decision = await ctx.requestApproval(
          {
            mcpServer: 'fs-kernel',
            toolName: 'edit_file',
            targetPath: relPath,
            summary: `${reason} (diff estimado: +${diff.added} / -${diff.removed})`,
            severity: 'high',
            risk: 'high',
            argsSummary: `${relPath} (+${diff.added}/-${diff.removed})`,
            diffPreview: `- ${target.slice(0, 180)}\n+ ${replacement.slice(0, 180)}`,
          },
          toolContext?.cancelSignal
        )

        if (decision.decision !== 'approve') {
          ctx.emitLog('ERROR', `Edición rechazada en ${relPath}`)
          return {
            ok: false,
            rejected: true,
            path: relPath,
            message: decision.comment || 'Operación rechazada por el operador.',
          }
        }

        await fs.writeFile(absPath, after, 'utf8')
        ctx.emitFileActivity({ action: 'ESCRIBIR', path: relPath, added: diff.added, removed: diff.removed })
        ctx.emitLog('TOOL', `${relPath} editado (+${diff.added}/-${diff.removed})`)

        return { ok: true, path: relPath, diff }
      },
    }),
}
