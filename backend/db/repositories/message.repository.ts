import type { DatabaseSync } from 'node:sqlite'
import type { ChatMessage, ChatToolChip } from '../../contracts/batnet-ws.js'

interface MessageRow {
  id: string
  chat_id: string
  role: 'operator' | 'assistant'
  content: string
  tools_json: string
  usage_json: string | null
  display_time: string
  created_at: string
  updated_at: string
}

export class MessageRepository {
  private readonly db: DatabaseSync

  constructor(db: DatabaseSync) {
    this.db = db
  }

  listByChat(chatId: string): ChatMessage[] {
    const rows = this.db
      .prepare(
        `SELECT id, chat_id, role, content, tools_json, usage_json, display_time, created_at, updated_at
         FROM messages
         WHERE chat_id = ?
         ORDER BY created_at ASC, rowid ASC`
      )
      .all(chatId) as unknown as MessageRow[]

    return rows.map((r) => ({
      id: r.id,
      role: r.role,
      content: r.content,
      timestamp: r.display_time,
      streaming: false,
      tools: JSON.parse(r.tools_json || '[]') as ChatToolChip[],
      ...(r.usage_json ? { usage: JSON.parse(r.usage_json) as ChatMessage['usage'] } : {}),
    }))
  }

  create(chatId: string, msg: ChatMessage): void {
    const now = new Date().toISOString()
    this.db
      .prepare(
        `INSERT OR REPLACE INTO messages
           (id, chat_id, role, content, tools_json, usage_json, display_time, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        msg.id,
        chatId,
        msg.role,
        msg.content,
        JSON.stringify(msg.tools ?? []),
        msg.usage ? JSON.stringify(msg.usage) : null,
        msg.timestamp,
        now,
        now
      )
  }

  updateContent(chatId: string, messageId: string, content: string): boolean {
    const now = new Date().toISOString()
    const res = this.db
      .prepare(
        `UPDATE messages SET content = ?, updated_at = ?
         WHERE id = ? AND chat_id = ?`
      )
      .run(content, now, messageId, chatId)
    return Number(res.changes) > 0
  }
}
