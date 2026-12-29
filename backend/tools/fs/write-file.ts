import fs from 'node:fs/promises'
import path from 'node:path'
import { tool } from '@strands-agents/sdk'
import { z } from 'zod'
import { countLineDiff, type BatnetTool } from '../types.js'
import { resolveSafePath } from './path-guard.js'

export const writeFileTool: BatnetTool = {
  name: 'write_file',
  mcpServer: 'fs-kernel',
  category: 'write_file',
  risk: 'high',
  description: 'Crea o sobrescribe un archivo dentro del workspace (requiere aprobación humana).',
  requiresApproval: true,
  build: (ctx) =>
    tool({
      name: 'write_file',
      description: 'Crea o sobrescribe un archivo dentro del workspace. Requiere aprobación humana.',
      inputSchema: z.object({
        filePath: z.string().min(1).describe('Ruta relativa del archivo a crear o sobrescribir.'),
        content: z.string().describe('Contenido completo a escribir.'),
        reason: z.string().default('Escritura solicitada por el agente.'),
      }),
      callback: async ({ filePath, content, reason }, toolContext) => {
        const { absPath, relPath } = await resolveSafePath(ctx.getWorkspaceRoot(), filePath, {
          allowMissing: true,
        })

        let before = ''
        let exists = false
        try {
          before = await fs.readFile(absPath, 'utf8')
          exists = true
        } catch {
          exists = false
        }

        const diff = countLineDiff(before, content)
        const decision = await ctx.requestApproval(
          {
            mcpServer: 'fs-kernel',
            toolName: 'write_file',
            targetPath: relPath,
            summary: `${reason} (${exists ? 'sobrescribir' : 'crear'} · +${diff.added} / -${diff.removed})`,
            severity: exists ? 'critical' : 'high',
            risk: exists ? 'critical' : 'high',
            argsSummary: `${relPath} (+${diff.added}/-${diff.removed})`,
          },
          toolContext?.cancelSignal
        )

        if (decision.decision !== 'approve') {
          ctx.emitLog('ERROR', `Escritura rechazada en ${relPath}`)
          return {
            ok: false,
            rejected: true,
            path: relPath,
            message: decision.comment || 'Operación rechazada por el operador.',
          }
        }

        await fs.mkdir(path.dirname(absPath), { recursive: true })
        await fs.writeFile(absPath, content, 'utf8')
        ctx.emitFileActivity({ action: 'ESCRIBIR', path: relPath, added: diff.added, removed: diff.removed })
        ctx.emitLog('TOOL', `${relPath} guardado (+${diff.added}/-${diff.removed})`)

        return { ok: true, path: relPath, created: !exists, diff }
      },
    }),
}
