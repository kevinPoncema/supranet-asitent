import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { tool } from '@strands-agents/sdk'
import { z } from 'zod'
import type { BatnetTool } from '../types.js'

const execFileAsync = promisify(execFile)

async function runGit(cwd: string, args: string[], signal?: AbortSignal): Promise<string> {
  const { stdout } = await execFileAsync('git', args, {
    cwd,
    timeout: 10000,
    maxBuffer: 1024 * 1024,
    signal,
  })
  return stdout.slice(0, 16 * 1024)
}

export const gitStatusTool: BatnetTool = {
  name: 'git_status',
  mcpServer: 'git-vault',
  category: 'git',
  risk: 'low',
  description: 'Muestra el estado actual del repositorio Git (solo lectura).',
  requiresApproval: false,
  build: (ctx) =>
    tool({
      name: 'git_status',
      description: 'Devuelve rama actual y archivos modificados/sin seguimiento en Git.',
      inputSchema: z.object({}),
      callback: async (_input, toolContext) => {
        const output = await runGit(ctx.getWorkspaceRoot(), ['status', '--short', '--branch'], toolContext?.cancelSignal)
        return { ok: true, status: output }
      },
    }),
}

export const gitDiffTool: BatnetTool = {
  name: 'git_diff',
  mcpServer: 'git-vault',
  category: 'git',
  risk: 'low',
  description: 'Obtiene el diff actual en Git (solo lectura).',
  requiresApproval: false,
  build: (ctx) =>
    tool({
      name: 'git_diff',
      description: 'Muestra los cambios pendientes (staged o sin stage) del repositorio Git.',
      inputSchema: z.object({
        staged: z.boolean().default(false),
        filePath: z.string().optional(),
      }),
      callback: async ({ staged, filePath }, toolContext) => {
        const args = ['diff']
        if (staged) args.push('--staged')
        if (filePath) args.push('--', filePath)
        const diff = await runGit(ctx.getWorkspaceRoot(), args, toolContext?.cancelSignal)
        return { ok: true, staged, diff: diff || '(sin cambios)' }
      },
    }),
}

export const gitLogTool: BatnetTool = {
  name: 'git_log',
  mcpServer: 'git-vault',
  category: 'git',
  risk: 'low',
  description: 'Lista los últimos commits del repositorio Git (solo lectura).',
  requiresApproval: false,
  build: (ctx) =>
    tool({
      name: 'git_log',
      description: 'Devuelve el historial reciente de commits en formato compacto.',
      inputSchema: z.object({
        limit: z.number().int().min(1).max(50).default(10),
      }),
      callback: async ({ limit }, toolContext) => {
        const log = await runGit(
          ctx.getWorkspaceRoot(),
          ['log', '-n', String(limit), '--oneline', '--decorate'],
          toolContext?.cancelSignal
        )
        return { ok: true, log }
      },
    }),
}
