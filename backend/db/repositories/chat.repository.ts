import type { DatabaseSync } from 'node:sqlite'
import type { ChatSummary } from '../../contracts/batnet-ws.js'

interface ChatRow {
  id: string
  title: string
  model_id: string | null
  message_count: number
  created_at: string
  updated_at: string
}

export class ChatRepository {
  private readonly db: DatabaseSync

  constructor(db: DatabaseSync) {
    this.db = db
  }

  list(): ChatSummary[] {
    const rows = this.db
      .prepare(
        `SELECT c.id, c.title, c.model_id, c.created_at, c.updated_at,
                COUNT(m.id) AS message_count
         FROM chats c
         LEFT JOIN messages m ON m.chat_id = c.id
         GROUP BY c.id
         ORDER BY c.updated_at DESC`
      )
      .all() as unknown as ChatRow[]

    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      modelId: r.model_id,
      messageCount: Number(r.message_count ?? 0),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }))
  }

  getById(id: string): ChatSummary | null {
    const row = this.db
      .prepare(
        `SELECT c.id, c.title, c.model_id, c.created_at, c.updated_at,
                COUNT(m.id) AS message_count
         FROM chats c
         LEFT JOIN messages m ON m.chat_id = c.id
         WHERE c.id = ?
         GROUP BY c.id`
      )
      .get(id) as unknown as ChatRow | undefined

    if (!row) return null
    return {
      id: row.id,
      title: row.title,
      modelId: row.model_id,
      messageCount: Number(row.message_count ?? 0),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }
  }

  create(params: { id: string; title: string; modelId?: string | null }): ChatSummary {
    const now = new Date().toISOString()
    this.db
      .prepare(
        `INSERT INTO chats (id, title, model_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(params.id, params.title, params.modelId ?? null, now, now)

    return {
      id: params.id,
      title: params.title,
      modelId: params.modelId ?? null,
      messageCount: 0,
      createdAt: now,
      updatedAt: now,
    }
  }

  rename(id: string, title: string): boolean {
    const now = new Date().toISOString()
    const res = this.db
      .prepare(`UPDATE chats SET title = ?, updated_at = ? WHERE id = ?`)
      .run(title, now, id)
    return Number(res.changes) > 0
  }

  updateModel(id: string, modelId: string): void {
    const now = new Date().toISOString()
    this.db
      .prepare(`UPDATE chats SET model_id = ?, updated_at = ? WHERE id = ?`)
      .run(modelId, now, id)
  }

  touch(id: string): void {
    const now = new Date().toISOString()
    this.db.prepare(`UPDATE chats SET updated_at = ? WHERE id = ?`).run(now, id)
  }

  delete(id: string): boolean {
    const res = this.db.prepare(`DELETE FROM chats WHERE id = ?`).run(id)
    return Number(res.changes) > 0
  }
}
