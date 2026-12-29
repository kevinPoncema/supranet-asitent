import type { DatabaseSync } from 'node:sqlite'

export interface ToolLogRecord {
  id: string
  chatId: string | null
  commandId: string | null
  toolCallId: string
  mcpServer: string
  toolName: string
  category: string
  phase: 'start' | 'end'
  status?: 'ok' | 'error' | null
  durationMs?: number | null
  argsSummary?: string | null
  resultSummary?: string | null
  diff?: { path: string; added: number; removed: number } | null
  createdAt: string
}

export class ToolLogRepository {
  private readonly db: DatabaseSync

  constructor(db: DatabaseSync) {
    this.db = db
  }

  append(record: ToolLogRecord): void {
    this.db
      .prepare(
        `INSERT INTO tool_logs
           (id, chat_id, command_id, tool_call_id, mcp_server, tool_name, category, phase,
            status, duration_ms, args_summary, result_summary, diff_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        record.id,
        record.chatId,
        record.commandId,
        record.toolCallId,
        record.mcpServer,
        record.toolName,
        record.category,
        record.phase,
        record.status ?? null,
        record.durationMs ?? null,
        record.argsSummary ?? null,
        record.resultSummary ?? null,
        record.diff ? JSON.stringify(record.diff) : null,
        record.createdAt
      )
  }

  listRecent(limit = 50): ToolLogRecord[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM tool_logs ORDER BY created_at DESC LIMIT ?`
      )
      .all(limit) as unknown as Array<Record<string, unknown>>

    return rows.map((r) => ({
      id: String(r.id),
      chatId: r.chat_id ? String(r.chat_id) : null,
      commandId: r.command_id ? String(r.command_id) : null,
      toolCallId: String(r.tool_call_id),
      mcpServer: String(r.mcp_server),
      toolName: String(r.tool_name),
      category: String(r.category),
      phase: r.phase === 'end' ? 'end' : 'start',
      status: r.status === 'ok' || r.status === 'error' ? r.status : null,
      durationMs: typeof r.duration_ms === 'number' ? r.duration_ms : null,
      argsSummary: r.args_summary ? String(r.args_summary) : null,
      resultSummary: r.result_summary ? String(r.result_summary) : null,
      diff: r.diff_json ? JSON.parse(String(r.diff_json)) : null,
      createdAt: String(r.created_at),
    }))
  }
}
