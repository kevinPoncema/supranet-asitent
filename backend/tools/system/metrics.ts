import fs from 'node:fs/promises'
import os from 'node:os'
import { tool } from '@strands-agents/sdk'
import { z } from 'zod'
import type { BatnetTool } from '../types.js'

export const systemMetricsTool: BatnetTool = {
  name: 'system_metrics',
  mcpServer: 'telemetry',
  category: 'system',
  risk: 'low',
  description: 'Obtiene métricas reales del equipo (CPU, RAM, disco y uptime).',
  requiresApproval: false,
  build: (ctx) =>
    tool({
      name: 'system_metrics',
      description: 'Consulta el uso real de CPU, memoria RAM, espacio en disco y tiempo activo del sistema.',
      inputSchema: z.object({}),
      callback: async () => {
        const totalMem = os.totalmem()
        const freeMem = os.freemem()
        const usedMem = totalMem - freeMem
        const load = os.loadavg()

        let disk: { totalGb: number; freeGb: number; usedPercent: number } | null = null
        try {
          const stats = await fs.statfs(ctx.getWorkspaceRoot())
          const totalBytes = Number(stats.blocks) * Number(stats.bsize)
          const freeBytes = Number(stats.bavail) * Number(stats.bsize)
          disk = {
            totalGb: Number((totalBytes / 1024 ** 3).toFixed(1)),
            freeGb: Number((freeBytes / 1024 ** 3).toFixed(1)),
            usedPercent: totalBytes > 0 ? Math.round(((totalBytes - freeBytes) / totalBytes) * 100) : 0,
          }
        } catch {
          disk = null
        }

        return {
          platform: `${os.platform()} ${os.arch()}`,
          hostname: os.hostname(),
          cpuCores: os.cpus().length,
          loadAvg1m5m15m: load.map((n) => Number(n.toFixed(2))),
          memory: {
            totalGb: Number((totalMem / 1024 ** 3).toFixed(2)),
            usedGb: Number((usedMem / 1024 ** 3).toFixed(2)),
            freeGb: Number((freeMem / 1024 ** 3).toFixed(2)),
            usedPercent: Math.round((usedMem / totalMem) * 100),
          },
          disk,
          uptimeMinutes: Math.round(os.uptime() / 60),
          nodeVersion: process.version,
        }
      },
    }),
}
