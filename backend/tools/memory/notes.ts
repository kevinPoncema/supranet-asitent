import fs from 'node:fs/promises'
import path from 'node:path'
import { tool } from '@strands-agents/sdk'
import { z } from 'zod'
import type { BatnetTool } from '../types.js'

interface MemoryRecord {
  key: string
  value: string
  tags: string[]
  updatedAt: string
}

async function readMemoryStore(dataDir: string): Promise<Record<string, MemoryRecord>> {
  const filePath = path.join(dataDir, 'memory.json')
  try {
    const raw = await fs.readFile(filePath, 'utf8')
    return JSON.parse(raw) as Record<string, MemoryRecord>
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return {}
    throw err
  }
}

async function writeMemoryStore(dataDir: string, store: Record<string, MemoryRecord>): Promise<void> {
  await fs.mkdir(dataDir, { recursive: true })
  const filePath = path.join(dataDir, 'memory.json')
  await fs.writeFile(filePath, JSON.stringify(store, null, 2), 'utf8')
}

export const memoryReadTool: BatnetTool = {
  name: 'memory_read',
  mcpServer: 'telemetry',
  category: 'memory',
  risk: 'low',
  description: 'Lee notas o preferencias persistentes guardadas localmente por BATNET.',
  requiresApproval: false,
  build: (ctx) =>
    tool({
      name: 'memory_read',
      description: 'Consulta notas guardadas localmente por clave o por término de búsqueda.',
      inputSchema: z.object({
        key: z.string().optional().describe('Clave exacta a consultar.'),
        query: z.string().optional().describe('Texto para filtrar notas si no se indica clave.'),
      }),
      callback: async ({ key, query }) => {
        const store = await readMemoryStore(ctx.dataDir)
        if (key) {
          const item = store[key]
          return item ? { found: true, note: item } : { found: false, key }
        }
        const q = query?.toLowerCase().trim()
        const notes = Object.values(store).filter(
          (n) =>
            !q ||
            n.key.toLowerCase().includes(q) ||
            n.value.toLowerCase().includes(q) ||
            n.tags.some((t) => t.toLowerCase().includes(q))
        )
        return { count: notes.length, notes }
      },
    }),
}

export const memorySaveTool: BatnetTool = {
  name: 'memory_save',
  mcpServer: 'telemetry',
  category: 'memory',
  risk: 'low',
  description: 'Guarda o actualiza una nota persistente en almacenamiento local JSON.',
  requiresApproval: false,
  build: (ctx) =>
    tool({
      name: 'memory_save',
      description: 'Almacena localmente una nota, contexto o preferencia para futuras sesiones.',
      inputSchema: z.object({
        key: z.string().min(1).max(80).describe('Identificador único de la nota.'),
        value: z.string().min(1).max(8000).describe('Contenido de la nota.'),
        tags: z.array(z.string()).default([]),
      }),
      callback: async ({ key, value, tags }) => {
        const store = await readMemoryStore(ctx.dataDir)
        const record: MemoryRecord = {
          key,
          value,
          tags,
          updatedAt: new Date().toISOString(),
        }
        store[key] = record
        await writeMemoryStore(ctx.dataDir, store)
        ctx.emitLog('OK', `Nota guardada en memoria local: ${key}`)
        return { ok: true, note: record }
      },
    }),
}
