import fs from 'node:fs/promises'
import path from 'node:path'
import { tool } from '@strands-agents/sdk'
import { z } from 'zod'
import type { BatnetTool } from '../types.js'
import { isExcludedSegment, isSensitivePath, resolveReadPath, toWorkspaceRelative } from './path-guard.js'

async function walkFiles(
  rootReal: string,
  dirAbs: string,
  maxFiles: number,
  acc: string[]
): Promise<void> {
  if (acc.length >= maxFiles) return
  let entries
  try {
    entries = await fs.readdir(dirAbs, { withFileTypes: true })
  } catch {
    return
  }

  for (const entry of entries) {
    if (acc.length >= maxFiles) break
    if (isExcludedSegment(entry.name) || isSensitivePath(entry.name)) continue
    const full = path.join(dirAbs, entry.name)
    if (entry.isDirectory()) {
      await walkFiles(rootReal, full, maxFiles, acc)
    } else if (entry.isFile()) {
      acc.push(full)
    }
  }
}

export const findFilesTool: BatnetTool = {
  name: 'find_files',
  mcpServer: 'fs-kernel',
  category: 'read_file',
  risk: 'low',
  description: 'Busca archivos por nombre o subcadena dentro del workspace.',
  requiresApproval: false,
  build: (ctx) =>
    tool({
      name: 'find_files',
      description: 'Busca archivos cuyo nombre o ruta contenga el patrón indicado (insensible a mayúsculas).',
      inputSchema: z.object({
        query: z.string().min(1).describe('Subcadena a buscar en el nombre o ruta.'),
        dirPath: z.string().default('.').describe('Directorio base relativo al workspace.'),
        limit: z.number().int().min(1).max(100).default(40),
      }),
      callback: async ({ query, dirPath, limit }) => {
        const { absPath, relPath } = await resolveReadPath(ctx.getWorkspaceRoot(), dirPath)
        const files: string[] = []
        await walkFiles(ctx.getWorkspaceRoot(), absPath, 1500, files)
        const q = query.toLowerCase()
        const matches = files
          .map((f) => toWorkspaceRelative(ctx.getWorkspaceRoot(), f))
          .filter((rel) => rel.toLowerCase().includes(q))
          .slice(0, limit)

        ctx.emitFileActivity({ action: 'LEER', path: relPath })
        return { query, base: relPath, count: matches.length, matches }
      },
    }),
}

export const grepTextTool: BatnetTool = {
  name: 'grep_text',
  mcpServer: 'fs-kernel',
  category: 'read_file',
  risk: 'low',
  description: 'Busca texto literal o regex dentro de archivos del workspace.',
  requiresApproval: false,
  build: (ctx) =>
    tool({
      name: 'grep_text',
      description: 'Busca coincidencias de texto en archivos de código dentro del workspace.',
      inputSchema: z.object({
        pattern: z.string().min(1).describe('Texto o expresión regular a buscar.'),
        dirPath: z.string().default('.').describe('Directorio base relativo al workspace.'),
        isRegex: z.boolean().default(false),
        limit: z.number().int().min(1).max(100).default(40),
      }),
      callback: async ({ pattern, dirPath, isRegex, limit }) => {
        const { absPath, relPath } = await resolveReadPath(ctx.getWorkspaceRoot(), dirPath)
        const files: string[] = []
        await walkFiles(ctx.getWorkspaceRoot(), absPath, 800, files)
        const matcher = isRegex ? new RegExp(pattern, 'i') : null
        const needle = pattern.toLowerCase()
        const hits: Array<{ path: string; line: number; text: string }> = []

        for (const file of files) {
          if (hits.length >= limit) break
          let stat
          try {
            stat = await fs.stat(file)
          } catch {
            continue
          }
          if (stat.size > 512 * 1024) continue

          let content = ''
          try {
            content = await fs.readFile(file, 'utf8')
          } catch {
            continue
          }
          if (content.includes('\0')) continue

          const lines = content.split('\n')
          for (let i = 0; i < lines.length; i += 1) {
            const line = lines[i]
            const matched = matcher ? matcher.test(line) : line.toLowerCase().includes(needle)
            if (matched) {
              hits.push({
                path: toWorkspaceRelative(ctx.getWorkspaceRoot(), file),
                line: i + 1,
                text: line.trim().slice(0, 180),
              })
              if (hits.length >= limit) break
            }
          }
        }

        ctx.emitFileActivity({ action: 'LEER', path: relPath })
        return { pattern, count: hits.length, matches: hits }
      },
    }),
}
