import fs from 'node:fs/promises'
import path from 'node:path'
import type { ToolLogRecord, ToolLogRepository } from '../db/repositories/tool-log.repository.js'

/**
 * Servicio de auditoría de herramientas:
 * Persiste cada invocación (`start` / `end`) en:
 *  1. SQLite (`tool_logs`) vía `ToolLogRepository`.
 *  2. Archivo JSONL diario en `backend/logs/tools-YYYY-MM-DD.jsonl`.
 */
export class ToolLoggerService {
  constructor(
    private readonly repo: ToolLogRepository,
    private readonly logsDir: string
  ) {}

  async logStart(params: {
    chatId: string | null
    commandId?: string | null
    toolCallId: string
    mcpServer: string
    toolName: string
    category: string
    argsSummary?: string
  }): Promise<void> {
    const record: ToolLogRecord = {
      id: `tlog-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      chatId: params.chatId,
      commandId: params.commandId ?? null,
      toolCallId: params.toolCallId,
      mcpServer: params.mcpServer,
      toolName: params.toolName,
      category: params.category,
      phase: 'start',
      argsSummary: params.argsSummary ?? null,
      createdAt: new Date().toISOString(),
    }
    await this.persist(record)
  }

  async logEnd(params: {
    chatId: string | null
    commandId?: string | null
    toolCallId: string
    mcpServer: string
    toolName: string
    category: string
    status: 'ok' | 'error'
    durationMs: number
    resultSummary?: string
    diff?: { path: string; added: number; removed: number }
  }): Promise<void> {
    const record: ToolLogRecord = {
      id: `tlog-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      chatId: params.chatId,
      commandId: params.commandId ?? null,
      toolCallId: params.toolCallId,
      mcpServer: params.mcpServer,
      toolName: params.toolName,
      category: params.category,
      phase: 'end',
      status: params.status,
      durationMs: params.durationMs,
      resultSummary: params.resultSummary ?? null,
      diff: params.diff ?? null,
      createdAt: new Date().toISOString(),
    }
    await this.persist(record)
  }

  listRecent(limit = 50): ToolLogRecord[] {
    return this.repo.listRecent(limit)
  }

  private async persist(record: ToolLogRecord): Promise<void> {
    try {
      this.repo.append(record)
    } catch (err) {
      console.error('[BATNET] Error guardando tool_log en SQLite:', err)
    }

    try {
      await fs.mkdir(this.logsDir, { recursive: true })
      const day = record.createdAt.slice(0, 10)
      const filePath = path.join(this.logsDir, `tools-${day}.jsonl`)
      await fs.appendFile(filePath, `${JSON.stringify(record)}\n`, 'utf8')
    } catch (err) {
      console.error('[BATNET] Error escribiendo log de herramienta en disco:', err)
    }
  }
}
