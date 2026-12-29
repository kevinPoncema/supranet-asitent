import { exec } from 'node:child_process'
import { promisify } from 'node:util'
import { tool } from '@strands-agents/sdk'
import { z } from 'zod'
import type { BatnetTool } from '../types.js'
import { resolveSafePath } from '../fs/path-guard.js'
import { classifyShellCommand } from './allowlist.js'

const execAsync = promisify(exec)
const MAX_OUTPUT = 16 * 1024

export const runCommandTool: BatnetTool = {
  name: 'run_command',
  mcpServer: 'sec-audit',
  category: 'run_command',
  risk: 'critical',
  description: 'Ejecuta un comando shell dentro del workspace (aprobación automática solo para lectura segura).',
  requiresApproval: true,
  build: (ctx) =>
    tool({
      name: 'run_command',
      description:
        'Ejecuta un comando shell en el workspace. Comandos de solo lectura seguros corren directo; cualquier otro comando exige aprobación humana.',
      inputSchema: z.object({
        command: z.string().min(1).describe('Comando shell a ejecutar.'),
        cwd: z.string().default('.').describe('Directorio de trabajo relativo al workspace.'),
        reason: z.string().default('Ejecución de comando solicitada por el agente.'),
      }),
      callback: async ({ command, cwd, reason }, toolContext) => {
        const classification = classifyShellCommand(command)
        if (!classification.allowed) {
          throw new Error(classification.reason)
        }

        const safeCwd = await resolveSafePath(ctx.getWorkspaceRoot(), cwd)

        if (!classification.readOnly) {
          const decision = await ctx.requestApproval(
            {
              mcpServer: 'sec-audit',
              toolName: 'run_command',
              targetPath: safeCwd.relPath,
              summary: `${reason} — ${classification.reason}`,
              severity: 'critical',
              risk: 'critical',
              commandPreview: command,
              argsSummary: command.slice(0, 64),
            },
            toolContext?.cancelSignal
          )

          if (decision.decision !== 'approve') {
            ctx.emitLog('ERROR', `Comando rechazado: ${command.slice(0, 48)}`)
            return {
              ok: false,
              rejected: true,
              command,
              message: decision.comment || 'Ejecución rechazada por el operador.',
            }
          }
        }

        try {
          const { stdout, stderr } = await execAsync(command, {
            cwd: safeCwd.absPath,
            timeout: ctx.commandTimeoutMs,
            maxBuffer: 1024 * 1024,
            signal: toolContext?.cancelSignal,
          })
          ctx.emitLog('TOOL', `Comando ejecutado: ${command.slice(0, 48)}`)
          return {
            ok: true,
            command,
            readOnly: classification.readOnly,
            cwd: safeCwd.relPath,
            stdout: stdout.slice(0, MAX_OUTPUT),
            stderr: stderr.slice(0, MAX_OUTPUT),
          }
        } catch (err) {
          const execErr = err as { code?: number | string; stdout?: string; stderr?: string; message?: string }
          return {
            ok: false,
            command,
            code: execErr.code ?? 'ERROR',
            stdout: (execErr.stdout ?? '').slice(0, MAX_OUTPUT),
            stderr: (execErr.stderr ?? execErr.message ?? '').slice(0, MAX_OUTPUT),
          }
        }
      },
    }),
}
